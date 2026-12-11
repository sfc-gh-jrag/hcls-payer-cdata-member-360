-- Optional: Salesforce (care management system of engagement) via an external MCP connector in this account.
-- Run by install.sh only when SF_MCP_SERVER is set. Template variables (snow sql -D, STANDARD templating):
--   sf_mcp_server   fully qualified external MCP server, e.g. CONFIG_DB.MCP_SERVERS.SALESFORCE_MCP_SERVER
--   sf_mcp_db       its database, sf_mcp_schema its schema (install.sh splits sf_mcp_server)
--   sf_integration  the OAuth security integration behind it, e.g. SALESFORCE_MCP_INTEGRATION
--   sf_org_url      Salesforce org base URL for record links, e.g. https://<org>.my.salesforce.com
-- The OAuth token is per Snowflake user: each presenter connects Salesforce once (Snowflake CoWork > Connectors,
-- or CALL SYSTEM$START_USER_OAUTH_FLOW('<integration>')). Until then the app shows "not connected" with a retry.

-- Executor agent: only Salesforce tools, no Member 360 data tools (the app passes the approved action text in)
CREATE OR REPLACE AGENT MEMBER_360.DERIVED_CARE_MGMT.CARE_MGMT_SF_AGENT
  COMMENT = 'Executes human-approved Member 360 care actions in Salesforce (care management system) via the Salesforce MCP connector'
  PROFILE = '{"display_name": "Care Mgmt to Salesforce", "color": "blue"}'
  FROM SPECIFICATION
$$
models:
  orchestration: claude-haiku-4-5   # record creation only: fastest model is enough
orchestration:
  budget:
    seconds: 90
    tokens: 12000
instructions:
  orchestration: >
    You receive one care action that a human has already approved in Member 360. Create exactly one Salesforce record
    for it using the Salesforce tools, following the object and field guidance in the request. Do not create anything
    else, do not update other records, and do not ask follow-up questions. If a field is not available, leave it out.
  response: >
    Reply with ONLY a JSON object: {"status": "SENT" or "FAILED", "object": "<Salesforce object>", "id": "<record Id or empty>", "note": "<one short sentence>"}.
mcp_servers:
  - server_spec:
      name: "<% sf_mcp_server %>"
$$;

-- Turn on the Salesforce channel for the action types that map to a Task or Case
UPDATE MEMBER_360.CORE.ACTION_CHANNEL SET CHANNEL = 'SALESFORCE_MCP' WHERE SF_OBJECT IS NOT NULL;
DELETE FROM MEMBER_360.CORE.APP_SETTING WHERE KEY IN ('SALESFORCE_ORG_URL', 'SALESFORCE_MCP_SERVER');
INSERT INTO MEMBER_360.CORE.APP_SETTING (KEY, VALUE) VALUES ('SALESFORCE_ORG_URL', '<% sf_org_url %>'), ('SALESFORCE_MCP_SERVER', '<% sf_mcp_server %>');

-- Access: care manager + UM execute approved actions
GRANT USAGE ON AGENT MEMBER_360.DERIVED_CARE_MGMT.CARE_MGMT_SF_AGENT TO ROLE M360_CARE_MANAGER;
GRANT USAGE ON AGENT MEMBER_360.DERIVED_CARE_MGMT.CARE_MGMT_SF_AGENT TO ROLE M360_UM_CLINICIAN;
GRANT USAGE ON DATABASE <% sf_mcp_db %> TO ROLE M360_CARE_MANAGER;
GRANT USAGE ON DATABASE <% sf_mcp_db %> TO ROLE M360_UM_CLINICIAN;
GRANT USAGE ON SCHEMA <% sf_mcp_db %>.<% sf_mcp_schema %> TO ROLE M360_CARE_MANAGER;
GRANT USAGE ON SCHEMA <% sf_mcp_db %>.<% sf_mcp_schema %> TO ROLE M360_UM_CLINICIAN;
GRANT USAGE ON EXTERNAL MCP SERVER <% sf_mcp_server %> TO ROLE M360_CARE_MANAGER;
GRANT USAGE ON EXTERNAL MCP SERVER <% sf_mcp_server %> TO ROLE M360_UM_CLINICIAN;
GRANT USAGE ON INTEGRATION <% sf_integration %> TO ROLE M360_CARE_MANAGER;
GRANT USAGE ON INTEGRATION <% sf_integration %> TO ROLE M360_UM_CLINICIAN;

-- SAR caller's rights: the app owner must hold CALLER grants for what the signed-in user's session uses
GRANT CALLER USAGE ON AGENT MEMBER_360.DERIVED_CARE_MGMT.CARE_MGMT_SF_AGENT TO ROLE M360_ADMIN;
GRANT CALLER USAGE ON DATABASE <% sf_mcp_db %> TO ROLE M360_ADMIN;
GRANT CALLER USAGE ON SCHEMA <% sf_mcp_db %>.<% sf_mcp_schema %> TO ROLE M360_ADMIN;
GRANT CALLER USAGE ON EXTERNAL MCP SERVER <% sf_mcp_server %> TO ROLE M360_ADMIN;
GRANT CALLER USAGE ON INTEGRATION <% sf_integration %> TO ROLE M360_ADMIN;
