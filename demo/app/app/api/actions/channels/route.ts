import { errorResponse, modeFrom, runAs, WH } from '@/lib/m360';

export const dynamic = 'force-dynamic';

/**
 * Action type -> channel (SALESFORCE_MCP or SNOWFLAKE) and Salesforce object, from CORE.ACTION_CHANNEL,
 * plus the Salesforce org URL for record links from CORE.APP_SETTING (set by sql/optional/17_salesforce_mcp.sql).
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  try {
    const served = await runAs(url.searchParams.get('persona'), WH.app, async (query) => {
      const [channels, settings] = await Promise.all([
        query('SELECT ACTION_TYPE, CHANNEL, SF_OBJECT FROM MEMBER_360.CORE.ACTION_CHANNEL ORDER BY CHANNEL, SF_OBJECT, ACTION_TYPE'),
        query("SELECT KEY, VALUE FROM MEMBER_360.CORE.APP_SETTING WHERE KEY = 'SALESFORCE_ORG_URL'"),
      ]);
      const orgUrl = String(settings[0]?.VALUE ?? '').replace(/\/+$/, '');
      return { channels, sfOrgUrl: /^https:\/\/[\w.-]+$/.test(orgUrl) ? orgUrl : '' };
    }, modeFrom(url));
    return Response.json(served);
  } catch (e) {
    return errorResponse('action channels', e);
  }
}
