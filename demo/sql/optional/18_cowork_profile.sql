-- 18 CoWork profile for Member 360. This account runs CoWork in profiles mode (routers attached to
-- SNOWFLAKE_INTELLIGENCE_OBJECT_DEFAULT), so individually attached agents do not show; they are reached
-- through a profile. Owned by ACCOUNTADMIN and not granted to PUBLIC, so only its owner (and roles you grant)
-- see it, next to the existing profiles via the profile switcher.

CREATE OR REPLACE AGENT MEMBER_360.CORE.MEMBER_360_PROFILE
  COMMENT = 'CoWork profile for Member 360: routes to the care, Salesforce, UM, Stars and front-door agents'
  PROFILE = '{"display_name": "Member 360", "color": "blue"}'
  FROM SPECIFICATION
$$
models:
  orchestration: claude-sonnet-4-6
instructions:
  orchestration: >
    Route each question to the best Member 360 agent. Care management questions about a member (outreach,
    discharges, gaps, social barriers) go to the Care Management agent. Creating or logging a task, case or
    follow-up in Salesforce goes to Care Mgmt to Salesforce. Prior authorization, appeals and medical policy go
    to Utilization Management. HEDIS and Stars measure questions go to Stars Quality. Anything else, or
    questions spanning teams, go to the Member 360 front door. Do not answer data questions yourself.
  response: Keep the routed agent's answer as it is, including its citations.
tools:
  - tool_spec:
      type: agent_router
      name: router
tool_resources:
  router:
    subagents:
      - name: MEMBER_360.DERIVED_CARE_MGMT.CARE_MGMT_AGENT
        description: "Care management for a member: outreach prep, recent changes, discharges, open gaps, SDOH barriers, evidence from notes, calls, documents and video."
      - name: MEMBER_360.DERIVED_CARE_MGMT.CARE_MGMT_SF_AGENT
        description: "Create a Salesforce Task or Case for a care action (outreach call, home health referral, ride, exam) through the Salesforce MCP connector."
      - name: MEMBER_360.DERIVED_UM.UM_AGENT
        description: "Utilization management: prior authorizations, appeals, admissions, medical necessity against policy (includes 42 CFR Part 2 where entitled)."
      - name: MEMBER_360.DERIVED_QUALITY.STARS_AGENT
        description: "Stars and HEDIS quality: measure gaps, A1c control, adherence, by line of business."
      - name: MEMBER_360.CORE.MEMBER_360_FRONT_DOOR
        description: "General Member 360 questions across teams: who a member is, coverage, identity, population counts."
$$;

ALTER SNOWFLAKE INTELLIGENCE SNOWFLAKE_INTELLIGENCE_OBJECT_DEFAULT ADD AGENT MEMBER_360.CORE.MEMBER_360_PROFILE;
