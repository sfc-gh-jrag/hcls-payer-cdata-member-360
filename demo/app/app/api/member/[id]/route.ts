import { errorResponse, modeFrom, runAs, WH } from '@/lib/m360';

export const dynamic = 'force-dynamic';

const MEMBER_ID = /^M-\d{6}$/;

/**
 * One member's 360 in a single round trip: card, identity crosswalk, AI signals and the bitemporal
 * timeline (36 months, every lane). The client filters the time window locally, so moving the
 * window is instant. `asOf` (ISO timestamp) replays what the plan knew then (KNOWN_FROM_TS <= asOf).
 * Reads run in parallel on the persona's pooled session against the clustered APP tables.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const url = new URL(request.url);
  if (!MEMBER_ID.test(id)) return Response.json({ error: 'Member IDs look like M-100482.' }, { status: 400 });
  const asOfParam = url.searchParams.get('asOf');
  const asOf = asOfParam && !Number.isNaN(Date.parse(asOfParam)) ? asOfParam : null;

  try {
    const served = await runAs(url.searchParams.get('persona'), WH.hot, async (query) => {
      const [cards, identity, signals, timeline, hidden] = await Promise.all([
        query('SELECT * FROM MEMBER_360.APP.MEMBER_CARD WHERE MEMBER_ID = ?', [id]),
        query(
          `SELECT SOURCE_SYSTEM, SOURCE_RECORD_ID, LINK_TYPE, MATCH_SCORE FROM MEMBER_360.APP.MEMBER_IDENTITY
            WHERE GOLDEN_ID = ? ORDER BY DECODE(LINK_TYPE, 'SYSTEM_OF_RECORD', 0, 1), SOURCE_SYSTEM`, [id]),
        query(
          `SELECT SOURCE_MODALITY, SOURCE_REF, EVIDENCE_DT, RISK_LEVEL, CLINICAL_RISK, SDOH_BARRIERS, NEXT_BEST_ACTION, AS_OF_TS, MODEL_VERSION
             FROM MEMBER_360.APP.MEMBER_SIGNAL WHERE MEMBER_ID = ?
            ORDER BY DECODE(RISK_LEVEL, 'HIGH', 0, 'MEDIUM', 1, 2), EVIDENCE_DT DESC`, [id]),
        query(
          `SELECT EVENT_TS, KNOWN_FROM_TS, EVENT_TYPE, LANE, MODALITY, SUMMARY, SOURCE_REF
             FROM MEMBER_360.APP.MEMBER_TIMELINE
            WHERE MEMBER_ID = ? AND (EVENT_TS >= DATEADD(month, -36, CURRENT_DATE()) OR LANE IN ('COVERAGE', 'PCP', 'ADDRESS'))
              AND (? IS NULL OR KNOWN_FROM_TS <= TO_TIMESTAMP_NTZ(?))
            ORDER BY EVENT_TS DESC LIMIT 400`, [id, asOf, asOf]),
        asOf
          ? query(
              `SELECT COUNT(*) N FROM MEMBER_360.APP.MEMBER_TIMELINE
                WHERE MEMBER_ID = ? AND KNOWN_FROM_TS > TO_TIMESTAMP_NTZ(?) AND EVENT_TS >= DATEADD(month, -36, CURRENT_DATE())`, [id, asOf])
          : Promise.resolve([{ N: 0 }]),
      ]);
      const card = cards[0] ?? null;
      if (!card) return { card: null, identity: [], signals: [], timeline: [], hiddenByAsOf: 0 };
      return { card, identity, signals, timeline, hiddenByAsOf: Number(hidden[0]?.N ?? 0) };
    }, modeFrom(url));
    return Response.json(served);
  } catch (e) {
    return errorResponse('member', e);
  }
}
