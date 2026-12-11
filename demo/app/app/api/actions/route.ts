import { errorResponse, modeFrom, runAs, WH } from '@/lib/m360';
import { personaById } from '@/lib/personas';
import { sendToSalesforce, type SfAction } from '@/lib/salesforce';
import { createThread, runAgentToEnd } from '@/lib/agent-rest';

/** Refinement threads per persona + action, kept for the server process (demo scale). */
const gThreads = globalThis as typeof globalThis & { m360RefineThreads?: Map<string, { id: number; parent: number }> };
const refineThreads = (gThreads.m360RefineThreads ??= new Map());

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f-]{36}$/i;
const MEMBER_ID = /^M-\d{6}$/;

/** Actions for one member (`?member=`), newest first: pending ones first, then recent decisions. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const member = url.searchParams.get('member');
  if (member && !MEMBER_ID.test(member)) return Response.json({ error: 'Member IDs look like M-100482.' }, { status: 400 });
  try {
    const served = await runAs(url.searchParams.get('persona'), WH.app, async (query) => {
      const actions = await query(
        `SELECT l.ACTION_ID, l.MEMBER_ID, l.ACTION_TYPE, l.DETAILS, l.RATIONALE, l.EVIDENCE, l.URGENCY, l.STATUS, l.SOURCE, l.REVISION,
                l.PROPOSED_BY_ROLE, l.PROPOSED_TS, l.REFINED_BY, l.DECIDED_BY, l.DECIDED_TS,
                COALESCE(c.CHANNEL, 'SNOWFLAKE') CHANNEL, c.SF_OBJECT, l.EXTERNAL_SYSTEM, l.EXTERNAL_ID, l.EXTERNAL_STATUS, l.EXTERNAL_NOTE, l.EXTERNAL_TS
           FROM MEMBER_360.CORE.ACTION_LOG l LEFT JOIN MEMBER_360.CORE.ACTION_CHANNEL c ON c.ACTION_TYPE = l.ACTION_TYPE
          WHERE (? IS NULL OR l.MEMBER_ID = ?)
          ORDER BY IFF(l.STATUS = 'PENDING_APPROVAL', 0, 1), DECODE(l.URGENCY, 'NOW', 0, 'THIS_WEEK', 1, 2), l.PROPOSED_TS DESC
          LIMIT 30`, [member, member]);
      return { actions };
    }, modeFrom(url));
    return Response.json(served);
  } catch (e) {
    return errorResponse('actions', e);
  }
}

interface Body {
  actionId?: string;
  decision?: 'approve' | 'reject';
  retrySalesforce?: boolean;
  note?: string;
  refine?: { details?: string; rationale?: string; comment?: string; via?: 'manual' | 'agent' };
}

/**
 * One human step on a proposed action: approve, reject, or refine. Refine either saves a manual edit,
 * or sends the action plus the reviewer's comment to the persona's Cortex Agent and saves its rewrite.
 * Every refinement keeps the previous text in CORE.ACTION_REVISION.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const persona = personaById(url.searchParams.get('persona'));
  const body = (await request.json().catch(() => ({}))) as Body;
  if (!body.actionId || !UUID.test(body.actionId)) return Response.json({ error: 'Choose an action.' }, { status: 400 });

  try {
    if (body.decision || body.retrySalesforce) {
      const decision = body.decision === 'reject' ? 'REJECTED' : 'APPROVED';
      // 1. Human decision, as the persona role
      const decided = await runAs(persona.id, WH.app, async (query) => {
        if (body.decision) await query('CALL MEMBER_360.CORE.DECIDE_ACTION(?, ?, ?)', [body.actionId, decision, (body.note ?? '').slice(0, 300)]);
        const [a] = await query(
          `SELECT l.ACTION_ID, l.MEMBER_ID, l.ACTION_TYPE, l.DETAILS, l.RATIONALE, l.EVIDENCE, l.URGENCY, l.STATUS, c.CHANNEL, c.SF_OBJECT, c.SF_HINT
             FROM MEMBER_360.CORE.ACTION_LOG l LEFT JOIN MEMBER_360.CORE.ACTION_CHANNEL c ON c.ACTION_TYPE = l.ACTION_TYPE
            WHERE l.ACTION_ID = ?`, [body.actionId]);
        return a ?? null;
      }, modeFrom(url), { write: true });
      const a = decided.data;
      if (!a || decision === 'REJECTED' || a.STATUS !== 'APPROVED' || a.CHANNEL !== 'SALESFORCE_MCP') {
        return Response.json({ data: { result: `${decision === 'REJECTED' ? 'Rejected' : 'Approved'}; recorded in ACTION_LOG.` }, servedBy: decided.servedBy });
      }
      // 2. Approved + Salesforce-connected: create the record via the Salesforce MCP connector, as the signed-in user
      let sf;
      try {
        sf = await sendToSalesforce(a as unknown as SfAction);
      } catch (e) {
        sf = { status: 'FAILED' as const, object: String(a.SF_OBJECT), id: '', note: e instanceof Error ? e.message.slice(0, 300) : 'Salesforce call failed' };
      }
      // 3. Record the outcome on the action
      await runAs(persona.id, WH.app, async (query) => {
        await query(
          `UPDATE MEMBER_360.CORE.ACTION_LOG SET EXTERNAL_SYSTEM = 'SALESFORCE', EXTERNAL_ID = NULLIF(?, ''), EXTERNAL_STATUS = ?, EXTERNAL_NOTE = ?, EXTERNAL_TS = CURRENT_TIMESTAMP()
            WHERE ACTION_ID = ?`, [sf.id, sf.status, sf.note, body.actionId]);
        return null;
      }, modeFrom(url), { write: true });
      const result = sf.status === 'SENT' ? `Approved and created Salesforce ${sf.object} ${sf.id}.`
        : sf.status === 'NOT_CONNECTED' ? 'Approved. Salesforce is not connected for your user yet; connect it, then retry.'
        : `Approved. Salesforce step failed: ${sf.note}`;
      return Response.json({ data: { result, salesforce: sf }, servedBy: decided.servedBy });
    }

    const refine = body.refine;
    if (!refine) return Response.json({ error: 'Approve, reject or refine.' }, { status: 400 });

    if (refine.via !== 'agent') {
      const details = (refine.details ?? '').trim().slice(0, 500);
      if (!details) return Response.json({ error: 'The action needs a description.' }, { status: 400 });
      const served = await runAs(persona.id, WH.app, async (query) => {
        await query('CALL MEMBER_360.CORE.REFINE_ACTION(?, ?, ?, ?, ?)', [body.actionId, details, (refine.rationale ?? '').slice(0, 800), 'MANUAL', '']);
        return { result: 'Saved your edit.' };
      }, modeFrom(url), { write: true });
      return Response.json(served);
    }

    if (!persona.agent) return Response.json({ error: `${persona.label} has no agent to refine with.` }, { status: 403 });
    const comment = (refine.comment ?? '').trim().slice(0, 800);
    if (!comment) return Response.json({ error: 'Tell the agent what to change.' }, { status: 400 });

    // 1. Read the pending action as the persona
    const read = await runAs(persona.id, WH.app, async (query) => {
      const [a] = await query(
        `SELECT MEMBER_ID, ACTION_TYPE, DETAILS, RATIONALE, EVIDENCE FROM MEMBER_360.CORE.ACTION_LOG WHERE ACTION_ID = ? AND STATUS = 'PENDING_APPROVAL'`,
        [body.actionId]);
      return a ?? null;
    }, modeFrom(url));
    const a = read.data;
    if (!a) return Response.json({ data: { result: 'This action is no longer pending.', details: null, rationale: null }, servedBy: read.servedBy });

    // 2. Agent rewrite over REST (as the signed-in user), one thread per action so repeated refinements build on each other
    const key = `${persona.id}|${body.actionId}`;
    const prior = refineThreads.get(key);
    const thread = prior ?? { id: await createThread(), parent: 0 };
    const prompt = prior
      ? `Refine it again. Reviewer comment: ${comment}\nReply with ONLY the same JSON object format.`
      : [
          `Refine this proposed ${String(a.ACTION_TYPE).replaceAll('_', ' ').toLowerCase()} for member ${String(a.MEMBER_ID)}.`,
          `Current action: ${String(a.DETAILS)}`,
          `Current rationale: ${String(a.RATIONALE ?? '')}`,
          `Reviewer comment: ${comment}`,
          'Use the member snapshot and evidence tools if you need facts. Do not propose a new action; only rewrite this one.',
          'Reply with ONLY a JSON object: {"details": "<the refined action, one sentence>", "rationale": "<why, citing evidence with dates, 1-2 sentences>"}',
        ].join('\n');
    const out = await runAgentToEnd(persona.agent, prompt, thread);
    if (out.assistantMessageId) refineThreads.set(key, { id: thread.id, parent: out.assistantMessageId });
    let details = '';
    let rationale = '';
    try {
      const r = JSON.parse(out.text.match(/\{[\s\S]*\}/)?.[0] ?? '{}') as { details?: string; rationale?: string };
      details = (r.details ?? '').trim();
      rationale = (r.rationale ?? '').trim();
    } catch {
      // agent did not return JSON
    }
    if (!details) {
      return Response.json({ data: { result: `The agent did not return a rewrite: ${(out.error ?? out.text).slice(0, 300) || 'no text'}`, details: null, rationale: null }, servedBy: read.servedBy });
    }

    // 3. Save the revision as the persona (keeps prior text in ACTION_REVISION)
    const served = await runAs(persona.id, WH.app, async (query) => {
      await query('CALL MEMBER_360.CORE.REFINE_ACTION(?, ?, ?, ?, ?)', [body.actionId, details.slice(0, 500), rationale.slice(0, 800), 'AGENT', comment]);
      return { result: 'Refined by the agent.', details, rationale };
    }, modeFrom(url), { write: true });
    return Response.json(served);
  } catch (e) {
    return errorResponse('action', e);
  }
}
