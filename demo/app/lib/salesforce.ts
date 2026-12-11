import { runAgentToEnd } from '@/lib/agent-rest';

export const SF_AGENT = 'MEMBER_360.DERIVED_CARE_MGMT.CARE_MGMT_SF_AGENT';

export interface SfAction { ACTION_ID: unknown; MEMBER_ID: unknown; ACTION_TYPE: unknown; DETAILS: unknown; RATIONALE: unknown; EVIDENCE: unknown; URGENCY: unknown; SF_OBJECT: unknown; SF_HINT: unknown }
export interface SfResult { status: 'SENT' | 'FAILED' | 'NOT_CONNECTED'; object: string; id: string; note: string }

/**
 * Execute one approved action in Salesforce through the account's Salesforce MCP connector
 * (CARE_MGMT_SF_AGENT holds the account's Salesforce MCP server; sql/optional/17_salesforce_mcp.sql). Salesforce OAuth tokens belong to
 * a Snowflake user, so this runs with caller's rights as the signed-in user, never as the app's service user.
 */
export async function sendToSalesforce(a: SfAction): Promise<SfResult> {
  const text = [
    `Create one Salesforce ${String(a.SF_OBJECT)} for this approved Member 360 care action.`,
    `Guidance: ${String(a.SF_HINT)}`,
    `Member: ${String(a.MEMBER_ID)} (Member 360 golden ID; put it in the Subject prefix like "[${String(a.MEMBER_ID)}]").`,
    `Action type: ${String(a.ACTION_TYPE)}. Urgency: ${String(a.URGENCY ?? 'ROUTINE')}.`,
    `Action: ${String(a.DETAILS)}`,
    `Rationale: ${String(a.RATIONALE ?? '')}`,
    `Evidence: ${String(a.EVIDENCE ?? '')}`,
    `Member 360 action ID: ${String(a.ACTION_ID)} (include it in the Description).`,
  ].join('\n');
  // REST agent:run as the signed-in user: their Salesforce OAuth token is used by the MCP connector
  const out = await runAgentToEnd(SF_AGENT, text);
  if (out.error) return { status: /authenticat|oauth|sign in/i.test(out.error) ? 'NOT_CONNECTED' : 'FAILED', object: String(a.SF_OBJECT), id: '', note: out.error.slice(0, 400) };
  const answer = out.text;
  let r: Partial<SfResult> = {};
  try {
    r = JSON.parse(answer.match(/\{[\s\S]*\}/)?.[0] ?? '{}') as Partial<SfResult>;
  } catch {
    // agent did not return JSON; handled below
  }
  const note = String(r.note ?? answer).slice(0, 400);
  if (r.status === 'SENT' && r.id) return { status: 'SENT', object: String(r.object ?? a.SF_OBJECT), id: String(r.id), note };
  const needsAuth = /authenticat|sign in|connect(ed)? .*(first|ui)|oauth/i.test(note);
  return { status: needsAuth ? 'NOT_CONNECTED' : 'FAILED', object: String(a.SF_OBJECT), id: '', note: note || 'No response from the Salesforce agent.' };
}
