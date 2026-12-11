import { errorResponse, runAs, WH } from '@/lib/m360';

export const dynamic = 'force-dynamic';

/**
 * Cost attribution for the data product. Separate route because ACCOUNT_USAGE views are slow
 * (seconds) and lag up to ~3 hours; the page renders without waiting on this.
 */
export async function GET() {
  try {
    const served = await runAs('admin', WH.app, async (query) => {
      const summary = await query(`SELECT CATEGORY, WORKLOAD, CREDITS FROM MEMBER_360.ADMIN.COST_SUMMARY`);
      const daily = await query(
        `SELECT USAGE_DATE, CATEGORY, ROUND(SUM(CREDITS), 4) CREDITS FROM MEMBER_360.ADMIN.COST_ATTRIBUTION
          WHERE USAGE_DATE >= DATEADD(day, -14, CURRENT_DATE()) GROUP BY 1, 2 ORDER BY 1`);
      return { summary, daily };
    });
    return Response.json(served);
  } catch (e) {
    return errorResponse('cost', e);
  }
}
