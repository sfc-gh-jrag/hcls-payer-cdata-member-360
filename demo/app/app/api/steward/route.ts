import { errorResponse, modeFrom, runAs, WH } from '@/lib/m360';

export const dynamic = 'force-dynamic';

/** Identity steward queue: pending reviews plus recent steward decisions. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  try {
    const served = await runAs(url.searchParams.get('persona'), WH.hot, async (query) => {
      const pending = await query(
        `SELECT SOURCE_KEY, SOURCE_SYSTEM, CANDIDATE_GOLDEN_ID, MATCH_SCORE, EVIDENCE_JSON, FIRST_NAME, LAST_NAME, DOB, ZIP, PHONE, EMAIL
           FROM MEMBER_360.APP.STEWARD_QUEUE WHERE DECISION = 'STEWARD_REVIEW'
          ORDER BY IFF(SOURCE_SYSTEM = 'PORTAL', 0, 1), MATCH_SCORE DESC LIMIT 25`);
      const [count] = await query(`SELECT COUNT(*) N FROM MEMBER_360.APP.STEWARD_QUEUE WHERE DECISION = 'STEWARD_REVIEW'`);
      // DECIDED_TS is TIMESTAMP_NTZ written in the session time zone; send it with its offset so "3 min ago" is right
      const decided = await query(
        `SELECT SOURCE_KEY, CANDIDATE_GOLDEN_ID, DECISION, STEWARD, REASON,
                TO_VARCHAR(DECIDED_TS::TIMESTAMP_LTZ, 'YYYY-MM-DD"T"HH24:MI:SS.FF3TZH:TZM') DECIDED_TS
           FROM MEMBER_360.APP.STEWARD_QUEUE WHERE DECISION <> 'STEWARD_REVIEW' ORDER BY DECIDED_TS DESC LIMIT 10`);
      return { pending, total: Number(count?.N ?? 0), decided };
    }, modeFrom(url));
    return Response.json(served);
  } catch (e) {
    return errorResponse('steward queue', e);
  }
}

const KEY = /^[A-Z]+:[A-Za-z0-9-]{2,40}$/;

/** Record a steward decision (standard warehouse: procedure call + insert). */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const body = (await request.json().catch(() => ({}))) as { sourceKey?: string; decision?: string; reason?: string };
  const decision = body.decision === 'approve' ? 'STEWARD_APPROVED' : body.decision === 'reject' ? 'STEWARD_REJECTED' : null;
  if (!body.sourceKey || !KEY.test(body.sourceKey) || !decision) {
    return Response.json({ error: 'Pick a record and approve or keep separate.' }, { status: 400 });
  }
  const reason = (body.reason ?? '').slice(0, 300) || (decision === 'STEWARD_APPROVED' ? 'Confirmed same person' : 'Not the same person');
  try {
    const served = await runAs(url.searchParams.get('persona'), WH.app, async (query) => {
      const [r] = await query('CALL MEMBER_360.ADMIN.STEWARD_DECIDE(?, ?, ?)', [body.sourceKey, decision, reason]);
      return { result: Object.values(r ?? {})[0] ?? null };
    }, modeFrom(url), { write: true });
    return Response.json(served);
  } catch (e) {
    return errorResponse('steward decision', e);
  }
}
