import { errorResponse, runAs, WH } from '@/lib/m360';

export const dynamic = 'force-dynamic';

/**
 * Live scenarios S1-S9. Operated by the product owner role (M360_ADMIN): they write to landing
 * tables and stages, which personas cannot. Reads come from LIVE.SCENARIO and LIVE.SCENARIO_LATENCY.
 */
export async function GET() {
  try {
    const served = await runAs('admin', WH.live, async (query) => {
      const scenarios = await query(
        `SELECT s.SCENARIO_ID, s.TITLE, s.MEMBER_ID, s.INGEST_MODE, s.MODALITY, s.WHAT_CHANGES,
                r.STARTED_TS LAST_RUN_TS, r.PROCESSING_SEC, r.FIRST_NEW_EVIDENCE_TS, r.NOTE
           FROM MEMBER_360.ADMIN.SCENARIO s
           LEFT JOIN (SELECT * FROM MEMBER_360.ADMIN.SCENARIO_LATENCY
                      QUALIFY ROW_NUMBER() OVER (PARTITION BY SCENARIO_ID ORDER BY STARTED_TS DESC) = 1) r
             ON r.SCENARIO_ID = s.SCENARIO_ID
            AND r.STARTED_TS > COALESCE((SELECT MAX(STARTED_TS) FROM MEMBER_360.ADMIN.SCENARIO_RUN WHERE SCENARIO_ID = 'RESET'), '1970-01-01')
          ORDER BY s.SCENARIO_ID`);
      const [reset] = await query(`SELECT MAX(STARTED_TS) TS FROM MEMBER_360.ADMIN.SCENARIO_RUN WHERE SCENARIO_ID = 'RESET'`);
      const feed = await query(
        `SELECT STARTED_TS, MEMBER_ID, NOTE FROM MEMBER_360.ADMIN.SCENARIO_RUN WHERE SCENARIO_ID = 'LIVE' ORDER BY STARTED_TS DESC LIMIT 8`);
      return { scenarios, lastReset: reset?.TS ?? null, feed };
    });
    return Response.json(served);
  } catch (e) {
    return errorResponse('live scenarios', e);
  }
}

const SCENARIO = /^S[1-9]$/;
const AI_SCENARIOS = new Set(['S3', 'S7', 'S8', 'S9']);

/** Fire one scenario (`{ id: "S1" }`), push one live-mode burst (`{ id: "TICK" }`), or reset (`{ id: "RESET" }`). */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { id?: string };
  const id = body.id ?? '';
  if (id !== 'RESET' && id !== 'TICK' && !SCENARIO.test(id)) return Response.json({ error: 'Unknown scenario.' }, { status: 400 });
  try {
    const served = await runAs('admin', AI_SCENARIOS.has(id) ? WH.ai : WH.live, async (query) => {
      const [r] = id === 'RESET'
        ? await query('CALL MEMBER_360.ADMIN.RESET_DEMO()')
        : id === 'TICK'
          ? await query('CALL MEMBER_360.ADMIN.LIVE_TICK()')
          : await query('CALL MEMBER_360.ADMIN.RUN_SCENARIO(?)', [id]);
      return { result: String(Object.values(r ?? {})[0] ?? '') };
    }, 'persona', { write: true });
    return Response.json(served);
  } catch (e) {
    return errorResponse(`scenario ${id}`, e);
  }
}
