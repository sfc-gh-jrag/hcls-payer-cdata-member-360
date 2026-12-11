import { errorResponse, runAs, WH } from '@/lib/m360';
import { personaById, type PersonaId } from '@/lib/personas';

export const dynamic = 'force-dynamic';

const MEMBER_ID = /^M-\d{6}$/;

/** What each role cares about. The brief is generated only from data this role's policies return. */
const FOCUS: Record<PersonaId, string> = {
  care: 'a care manager planning outreach: clinical risk, recent utilization, medication adherence, social barriers, open gaps, and transitions of care',
  um: 'a utilization management clinician: open or recent prior authorizations, appeals, admissions, medical necessity context and decision deadlines',
  quality: 'a Stars / quality analyst: open HEDIS and Stars measure gaps, what closes each one, and barriers to closure (do not use names; identifiers are masked)',
  services: 'a member services representative: plan and coverage, enrollment history, PCP, preferred language and contact preference, and service needs (clinical detail is restricted; do not infer it)',
  steward: 'an identity data steward: how many source records are linked, enrollment and address changes, and any identity quality concerns',
  admin: 'a data product owner: completeness of this member record across sources and modalities, freshness, and anything notable',
};

const ACTIONS = ['OUTREACH_CALL', 'MAIL_ORDER_RX', 'RIDE_BENEFIT', 'HOME_HEALTH_REFERRAL', 'EXPEDITE_REVIEW', 'SCHEDULE_EXAM',
  'CLOSE_GAP_OUTREACH', 'UPDATE_CONTACT', 'BENEFIT_EXPLANATION', 'REVIEW_IDENTITY'];
const PROPOSERS = new Set<PersonaId>(['care', 'um']);

const SCHEMA = {
  type: 'json',
  schema: {
    type: 'object',
    properties: {
      headline: { type: 'string' },
      summary: { type: 'string' },
      actions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            action_type: { type: 'string', enum: ACTIONS },
            title: { type: 'string' },
            why: { type: 'string' },
            evidence: { type: 'string' },
            urgency: { type: 'string', enum: ['NOW', 'THIS_WEEK', 'ROUTINE'] },
          },
          required: ['action_type', 'title', 'why', 'evidence', 'urgency'],
        },
      },
    },
    required: ['headline', 'summary', 'actions'],
  },
};

type Brief = { headline: string; summary: string; actions: Array<{ action_type: string; title: string; why: string; evidence: string; urgency: string }> };
const g = globalThis as typeof globalThis & { m360Briefs?: Map<string, { at: number; brief: Brief; fingerprint: string }> };
const cache = (g.m360Briefs ??= new Map());
const TTL_MS = 10 * 60 * 1000;

/**
 * Role-contextual brief for one member: a short summary (Activate Data) and next best actions
 * (Enable Insights & Actions). Reads run as the persona's role, so masked or Part 2 data never reaches the model.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(request.url);
  if (!MEMBER_ID.test(id)) return Response.json({ error: 'Member IDs look like M-100482.' }, { status: 400 });
  const persona = personaById(url.searchParams.get('persona'));

  try {
    const served = await runAs(persona.id, WH.app, async (query) => {
      const [card] = await query('SELECT * FROM MEMBER_360.APP.MEMBER_CARD WHERE MEMBER_ID = ?', [id]);
      if (!card) return { brief: null as Brief | null, cached: false };
      const events = await query(
        `SELECT TO_VARCHAR(EVENT_TS::DATE) D, LANE, EVENT_TYPE, SUMMARY FROM MEMBER_360.APP.MEMBER_TIMELINE
          WHERE MEMBER_ID = ? AND EVENT_TS >= DATEADD(month, -24, CURRENT_DATE()) ORDER BY EVENT_TS DESC LIMIT 60`, [id]);
      const signals = await query(
        `SELECT SOURCE_MODALITY, TO_VARCHAR(EVIDENCE_DT) D, RISK_LEVEL, CLINICAL_RISK, SDOH_BARRIERS, NEXT_BEST_ACTION FROM MEMBER_360.APP.MEMBER_SIGNAL WHERE MEMBER_ID = ?`, [id]);
      const fingerprint = `${events.length}|${String(events[0]?.D ?? '')}|${signals.length}|${String(card.LATEST_RISK_LEVEL ?? '')}`;
      const key = `${persona.id}|${id}`;
      const hit = cache.get(key);
      if (hit && hit.fingerprint === fingerprint && Date.now() - hit.at < TTL_MS) return { brief: hit.brief, cached: true };

      const context = JSON.stringify({ member: card, ai_signals: signals, timeline_newest_first: events });
      const prompt = [
        `You are briefing ${FOCUS[persona.id]} at Keystone Health Plan.`,
        'Use ONLY the facts in the JSON below. Values such as "***" or "[clinical detail restricted]" are masked by policy: say they are restricted, never guess.',
        'headline: one sentence, under 20 words. summary: 3-4 sentences, specific (dates, numbers), written for this role.',
        'actions: 2-4 next best actions for this role, most urgent first; evidence must cite the source lane and date.',
        `Member data: ${context}`,
      ].join('\n');
      const [r] = await query(`SELECT AI_COMPLETE(model => 'claude-sonnet-4-5', prompt => ?, response_format => PARSE_JSON(?))::VARCHAR R`, [prompt, JSON.stringify(SCHEMA)]);
      const raw = String(r?.R ?? '{}');
      const parsed = JSON.parse(raw.startsWith('"') ? JSON.parse(raw) : raw) as Brief;
      cache.set(key, { at: Date.now(), brief: parsed, fingerprint });
      return { brief: parsed, cached: false };
    });
    // Care and UM own actions: their next best actions are written already proposed (once per member +
    // action type), so the reviewer only approves, refines or rejects. Other roles see recommendations only.
    const brief = served.data.brief;
    if (brief && PROPOSERS.has(persona.id)) {
      await runAs(persona.id, WH.app, async (query) => {
        for (const a of brief.actions) {
          if (!ACTIONS.includes(a.action_type)) continue;
          await query(
            `INSERT INTO MEMBER_360.CORE.ACTION_LOG (MEMBER_ID, ACTION_TYPE, DETAILS, RATIONALE, EVIDENCE, URGENCY, STATUS, SOURCE, REVISION, PROPOSED_BY_ROLE, PROPOSED_BY_USER)
             SELECT ?, ?, ?, ?, ?, ?, 'PENDING_APPROVAL', 'RECOMMENDED', 1, CURRENT_ROLE(), CURRENT_USER()
              WHERE NOT EXISTS (SELECT 1 FROM MEMBER_360.CORE.ACTION_LOG WHERE MEMBER_ID = ? AND ACTION_TYPE = ? AND SOURCE = 'RECOMMENDED')`,
            [id, a.action_type, a.title.slice(0, 500), a.why.slice(0, 800), a.evidence.slice(0, 800), a.urgency, id, a.action_type]);
        }
        return null;
      }, 'persona', { write: true }).catch((e: unknown) => console.error('[brief] auto-propose failed', e));
    }
    return Response.json(served);
  } catch (e) {
    return errorResponse('member brief', e);
  }
}
