import { errorResponse, runAs, WH } from '@/lib/m360';

export const dynamic = 'force-dynamic';

/** The data product itself: contract, version history, quality scorecard and cost attribution. */
export async function GET() {
  try {
    const served = await runAs('admin', WH.app, async (query) => {
      const contract = await query(
        `SELECT VERSION, OBJECT_NAME, OBJECT_TYPE, INTERFACE, FRESHNESS_SLA_MIN, TEMPORAL_PATTERN, CLASSIFICATION, OWNER, DESCRIPTION
           FROM MEMBER_360.PRODUCT.CONTRACT ORDER BY VERSION DESC, OBJECT_TYPE, OBJECT_NAME`);
      const changelog = await query(`SELECT VERSION, RELEASED_TS, CHANGE_TYPE, SUMMARY, BREAKING FROM MEMBER_360.PRODUCT.CHANGELOG ORDER BY RELEASED_TS DESC`);
      const scorecard = await query(`SELECT DIMENSION, CHECK_NAME, VALUE, UNIT, TARGET, STATUS, CHECKED_TS FROM MEMBER_360.PRODUCT.QUALITY_SCORECARD`);
      return { contract, changelog, scorecard };
    });
    return Response.json(served);
  } catch (e) {
    return errorResponse('data product', e);
  }
}
