import { errorResponse, runAs, WH } from '@/lib/m360';

export const dynamic = 'force-dynamic';

/**
 * Demo clock. GET: how far the synthetic history runs (ADMIN.DEMO_CLOCK). POST `{ date: "YYYY-MM-DD" }`: move it
 * forward so the latest day is that date (ADMIN.REFRESH_DEMO_DATA). Refresh is separate from Reset: it clears nothing.
 * Operated by the product owner role (M360_ADMIN), like the live scenarios.
 */
export async function GET() {
  try {
    const served = await runAs('admin', WH.app, async (query) => {
      const [c] = await query(
        `SELECT TO_VARCHAR(DATA_THROUGH, 'YYYY-MM-DD') DATA_THROUGH, TO_VARCHAR(BASE_DATE, 'YYYY-MM-DD') BASE_DATE,
                SHIFTED_DAYS, TO_VARCHAR(REFRESHED_AT, 'YYYY-MM-DD"T"HH24:MI:SS') REFRESHED_AT
           FROM MEMBER_360.ADMIN.DEMO_CLOCK`);
      return { clock: c ?? null };
    });
    return Response.json(served);
  } catch (e) {
    return errorResponse('demo clock', e);
  }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { date?: string };
  const date = body.date ?? '';
  if (!ISO.test(date) || Number.isNaN(Date.parse(`${date}T12:00:00Z`))) {
    return Response.json({ error: 'Pick a date as YYYY-MM-DD.' }, { status: 400 });
  }
  try {
    const served = await runAs('admin', WH.app, async (query) => {
      const [r] = await query('CALL MEMBER_360.ADMIN.REFRESH_DEMO_DATA(?)', [date]);
      const result = JSON.parse(String(Object.values(r ?? {})[0] ?? '{}')) as { status?: string; stage?: string; message?: string };
      if (result.status === 'error') throw new Error(`Refresh failed at ${result.stage}: ${result.message}`);
      return { result };
    }, 'persona', { write: true });
    return Response.json(served);
  } catch (e) {
    return errorResponse('refresh data', e);
  }
}
