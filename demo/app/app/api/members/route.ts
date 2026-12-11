import { errorResponse, modeFrom, runAs, WH } from '@/lib/m360';

export const dynamic = 'force-dynamic';

/** Golden member search (by name or member ID) over the interactive-served member card. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 60);
  try {
    const served = await runAs(url.searchParams.get('persona'), WH.hot, async (query) => {
      if (!q) return [];
      return query(
        `SELECT MEMBER_ID, FIRST_NAME, LAST_NAME, LOB, AGE, LATEST_RISK_LEVEL, OPEN_GAPS
           FROM MEMBER_360.APP.MEMBER_CARD
          WHERE MEMBER_ID = UPPER(?) OR LAST_NAME ILIKE ? OR (FIRST_NAME || ' ' || LAST_NAME) ILIKE ?
          ORDER BY IFF(MEMBER_ID = UPPER(?), 0, 1), LAST_NAME, FIRST_NAME
          LIMIT 12`,
        [q, `${q}%`, `%${q}%`, q],
      );
    }, modeFrom(url));
    return Response.json(served);
  } catch (e) {
    return errorResponse('members', e);
  }
}
