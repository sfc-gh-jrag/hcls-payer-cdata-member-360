import { errorResponse, modeFrom, runAs, WH } from '@/lib/m360';

export const dynamic = 'force-dynamic';

/** Executive tiles by line of business (pre-aggregated APP.COHORT_TILE on the hot warehouse). */
export async function GET(request: Request) {
  const url = new URL(request.url);
  try {
    const served = await runAs(url.searchParams.get('persona'), WH.hot, (query) =>
      query(`SELECT LOB, MEMBERS, OPEN_GAPS, HIGH_RISK_MEMBERS, AVG_LINKED_SOURCES FROM MEMBER_360.APP.COHORT_TILE ORDER BY MEMBERS DESC`),
      modeFrom(url));
    return Response.json(served);
  } catch (e) {
    return errorResponse('tiles', e);
  }
}
