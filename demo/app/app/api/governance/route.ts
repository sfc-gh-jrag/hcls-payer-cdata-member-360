import { errorResponse, runAs, WH } from '@/lib/m360';
import { PERSONAS } from '@/lib/personas';

export const dynamic = 'force-dynamic';

const MEMBER_ID = /^M-\d{6}$/;

/**
 * Govern & Transform: the live governance metadata of the data product (policies attached, tagged
 * columns, entitlements, lineage) plus the same member seen through every persona role at once.
 * Metadata reads run as the product owner; each persona column runs under that persona's own role.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const member = url.searchParams.get('member') ?? 'M-415502';
  if (!MEMBER_ID.test(member)) return Response.json({ error: 'Member IDs look like M-100482.' }, { status: 400 });

  try {
    const meta = runAs('admin', WH.app, async (raw) => {
      // Each metadata read degrades to empty on its own, so one missing privilege never blanks the tab.
      const query = (sql: string, binds?: unknown[]) => raw(sql, binds).catch(() => [] as Awaited<ReturnType<typeof raw>>);
      // Snapshot of POLICY_REFERENCES taken at deploy (sql/14_app_grants.sql); the app role cannot call it live.
      const policies = await query(
        `SELECT POLICY_NAME, POLICY_KIND, 'MEMBER_360.' || GOVERNED_TABLE REF_ENTITY_NAME, REF_COLUMN_NAME, TAG_NAME, CAPTURED_TS FROM MEMBER_360.ADMIN.POLICY_BINDING`);
      const [tags, entitlements, lineage, quality, audit] = await Promise.all([
        query(`SELECT OBJECT_NAME, COLUMN_NAME, TAG_VALUE FROM TABLE(MEMBER_360.INFORMATION_SCHEMA.TAG_REFERENCES_ALL_COLUMNS('MEMBER_360.APP.MEMBER_CARD', 'table'))
                WHERE TAG_NAME = 'PHI_CLASS' ORDER BY TAG_VALUE, COLUMN_NAME`),
        query('SELECT * FROM MEMBER_360.ADMIN.PERSONA_ENTITLEMENT ORDER BY ROLE_NAME'),
        query(`SELECT SCHEMA_NAME, COUNT(*) N, SUM(IFF(TARGET_LAG_SEC <= 60, 1, 0)) ONE_MIN, SUM(IFF(IS_ICEBERG = 'true', 1, 0)) ICEBERG,
                      SUM(IFF(LAST_COMPLETED_REFRESH_STATE = 'SUCCEEDED', 1, 0)) HEALTHY, MAX(LATEST_DATA_TIMESTAMP)::TIMESTAMP_NTZ FRESHEST
                 FROM TABLE(MEMBER_360.INFORMATION_SCHEMA.DYNAMIC_TABLES()) WHERE DATABASE_NAME = 'MEMBER_360' GROUP BY 1 ORDER BY 1`),
        query(`SELECT COUNT(*) CHECKS, SUM(IFF(STATUS = 'PASS', 1, 0)) PASSING FROM MEMBER_360.PRODUCT.QUALITY_SCORECARD`),
        query(`SELECT (SELECT COUNT(*) FROM MEMBER_360.CORE.ACTION_LOG) ACTIONS_LOGGED,
                      (SELECT COUNT(*) FROM MEMBER_360.IDENTITY.STEWARD_DECISION) STEWARD_DECISIONS,
                      (SELECT COUNT(*) FROM MEMBER_360.IDENTITY.MATCH_DECISION WHERE DECISION = 'STEWARD_REVIEW') REVIEW_QUEUE`),
      ]);
      return { policies, tags, entitlements, lineage, quality: quality[0] ?? null, audit: audit[0] ?? null };
    });

    // Same member, every persona, in parallel. Each runs under its own role on the pooled interactive session.
    const lenses = Promise.all(PERSONAS.map((p) =>
      runAs(p.id, WH.hot, async (query) => {
        const [card, tl] = await Promise.all([
          query(`SELECT FIRST_NAME, LAST_NAME, DOB, ZIP, LOB, LATEST_CLINICAL_RISK FROM MEMBER_360.APP.MEMBER_CARD WHERE MEMBER_ID = ?`, [member]),
          // Roles without a grant on the timeline (data steward) see no clinical events: that is the control, not an error.
          query(`SELECT COUNT(*) EVENTS, COUNT(DISTINCT LANE) LANES FROM MEMBER_360.APP.MEMBER_TIMELINE WHERE MEMBER_ID = ?`, [member])
            .catch(() => [{ EVENTS: 0, LANES: 0, NO_GRANT: true }]),
        ]);
        return { persona: p.id, label: p.label, role: p.role, card: card[0] ?? null, events: Number(tl[0]?.EVENTS ?? 0), lanes: Number(tl[0]?.LANES ?? 0), noTimeline: Boolean(tl[0]?.NO_GRANT) };
      }).then((s) => s.data).catch((e: unknown) => ({ persona: p.id, label: p.label, role: p.role, card: null, events: 0, lanes: 0, error: e instanceof Error ? e.message.slice(0, 120) : 'error' })),
    ));

    const [m, l] = await Promise.all([meta, lenses]);
    return Response.json({ data: { ...m.data, lenses: l, member }, servedBy: m.servedBy });
  } catch (e) {
    return errorResponse('governance', e);
  }
}
