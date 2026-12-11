-- 11 Cortex Agents: team agents + front door. Tools run with caller's rights; actions are propose-only.
-- Non-UM agents hard-filter search to IS_PART2 = false. Team agents live in their DERIVED_<division> schema with their skills stage; steward + front door live in CORE.

CREATE OR REPLACE AGENT MEMBER_360.DERIVED_CARE_MGMT.CARE_MGMT_AGENT
  COMMENT = 'Member 360 care management agent'
  PROFILE = '{"display_name": "Care Management", "color": "blue"}'
  FROM SPECIFICATION
$$
models:
  orchestration: claude-sonnet-4-6   # ~35% faster than auto (opus) on member questions; see README
orchestration:
  budget:
    seconds: 60
    tokens: 16000
instructions:
  orchestration: >
    You support care managers at Keystone Health Plan. For a specific member, always call get_member_snapshot first,
    then member_evidence_search filtered to that MEMBER_ID for notes, call transcripts, documents and video evidence.
    Use care_mgmt_analyst for counts, cohorts and trends. Use policy_search for program and gap-closure rules.
    To recommend an action, call propose_action only when the user asks; it only creates a pending item for human approval.
  response: >
    Be concise and clinical. Cite every fact with its source modality and date (for example "call audio, 2026-11-18").
    Say "restricted by policy" when data is masked or withheld; never guess restricted content.
    Never provide a diagnosis; summarize documented evidence only.
  sample_questions:
    - question: "Prepare me for an outreach call with member M-100482"
    - question: "Which members were discharged in the last 24 hours and are high risk?"
    - question: "How many open care gaps do we have by line of business?"
tools:
  - tool_spec:
      type: cortex_analyst_text_to_sql
      name: care_mgmt_analyst
      description: "Structured care management data: members, open care gaps, AI risk/SDOH signals, real-time ADT admits/discharges, pharmacy fills."
  - tool_spec:
      type: cortex_search
      name: member_evidence_search
      description: "Unstructured member evidence across modalities: care notes, call transcripts (audio), telehealth video transcripts, documents. Filter by MEMBER_ID."
  - tool_spec:
      type: cortex_search
      name: policy_search
      description: "Medical policies and quality program guides (home health, SUD IOP, diabetes and cardiovascular gaps)."
  - tool_spec:
      type: generic
      name: get_member_snapshot
      description: "Returns one member's profile card, identity links, AI signals and the last 25 timeline events as JSON. Input: member_id like M-100482."
      input_schema:
        type: object
        properties:
          member_id:
            type: string
            description: "Golden member ID, e.g. M-100482"
        required:
          - member_id
  - tool_spec:
      type: generic
      name: propose_action
      description: "Propose an action for human approval. action_type one of OUTREACH_CALL, MAIL_ORDER_RX, RIDE_BENEFIT, HOME_HEALTH_REFERRAL, EXPEDITE_REVIEW, SCHEDULE_EXAM. Nothing executes until approved in the app."
      input_schema:
        type: object
        properties:
          member_id: {type: string, description: "Golden member ID"}
          action_type: {type: string, description: "Action type from the allowed list"}
          details: {type: string, description: "What should happen, one or two sentences"}
          rationale: {type: string, description: "Evidence-based reason, with sources"}
        required:
          - member_id
          - action_type
          - details
          - rationale
skills:
  - name: prepare_outreach_call
    source: {type: STAGE, path: "@MEMBER_360.DERIVED_CARE_MGMT.SKILL_STAGE/skills/prepare_outreach_call"}
  - name: close_gap_playbook
    source: {type: STAGE, path: "@MEMBER_360.DERIVED_QUALITY.SKILL_STAGE/skills/close_gap_playbook"}
tool_resources:
  care_mgmt_analyst:
    semantic_view: MEMBER_360.DERIVED_CARE_MGMT.SV_CARE_MANAGEMENT
    execution_environment: {type: warehouse, warehouse: M360_APP_WH, query_timeout: 60}
  member_evidence_search:
    search_service: MEMBER_360.CORE.CS_MEMBER_EVIDENCE
    max_results: 6
    id_column: DOC_ID
    title_column: SOURCE_TYPE
    filter:
      "@eq":
        IS_PART2: false
    columns_and_descriptions:
      CHUNK: {description: "Evidence text: note, transcript or document text", type: string, searchable: true, filterable: false}
      MEMBER_ID: {description: "Golden member ID, e.g. M-100482. Always filter on this for member questions.", type: string, searchable: false, filterable: true}
      MODALITY: {description: "NOTE, AUDIO, VIDEO, DOCUMENT", type: string, searchable: false, filterable: true}
  policy_search:
    search_service: MEMBER_360.CORE.CS_POLICIES
    max_results: 3
    title_column: POLICY_FILE
    id_column: POLICY_FILE
  get_member_snapshot:
    type: procedure
    identifier: MEMBER_360.CORE.GET_MEMBER_SNAPSHOT
    execution_environment: {type: warehouse, warehouse: M360_APP_WH}
  propose_action:
    type: procedure
    identifier: MEMBER_360.CORE.PROPOSE_ACTION
    execution_environment: {type: warehouse, warehouse: M360_APP_WH}
$$;

CREATE OR REPLACE AGENT MEMBER_360.DERIVED_UM.UM_AGENT
  COMMENT = 'Member 360 utilization management agent'
  PROFILE = '{"display_name": "Utilization Management", "color": "purple"}'
  FROM SPECIFICATION
$$
models:
  orchestration: claude-sonnet-4-6   # ~35% faster than auto (opus) on member questions; see README
orchestration:
  budget:
    seconds: 60
    tokens: 16000
instructions:
  orchestration: >
    You support UM clinicians. For a specific auth or appeal, call get_member_snapshot, then member_evidence_search for the
    member's documents (appeals, faxed packets, discharge summaries), then policy_search for the medical policy criteria.
    Use um_analyst for prior auth and claim history; claims are bitemporal (IS_LATEST for current, KNOWN_FROM_TS for as-known-at).
  response: >
    Present criteria as a met / not met / unclear table with cited evidence. Label any recommendation "draft for clinician decision".
    When content is 42 CFR Part 2 protected, remind the user that redisclosure is prohibited.
  sample_questions:
    - question: "Summarize the appeal for member M-415502 against policy"
    - question: "Review the urgent home health request for M-221940"
    - question: "What is the prior auth denial rate by line of business?"
tools:
  - tool_spec: {type: cortex_analyst_text_to_sql, name: um_analyst, description: "Prior authorization requests and bitemporal medical claims with as-known-at history."}
  - tool_spec: {type: cortex_search, name: member_evidence_search, description: "Member documents, notes and transcripts, including appeals and faxed auth packets. Filter by MEMBER_ID."}
  - tool_spec: {type: cortex_search, name: policy_search, description: "Medical necessity policies."}
  - tool_spec:
      type: generic
      name: get_member_snapshot
      description: "Returns one member's profile, identity links, AI signals and recent timeline as JSON."
      input_schema:
        type: object
        properties:
          member_id:
            type: string
            description: "Golden member ID"
        required:
          - member_id
  - tool_spec:
      type: generic
      name: propose_action
      description: "Propose EXPEDITE_REVIEW or HOME_HEALTH_REFERRAL for human approval."
      input_schema:
        type: object
        properties:
          member_id: {type: string, description: "Golden member ID"}
          action_type: {type: string, description: "Action type"}
          details: {type: string, description: "What should happen"}
          rationale: {type: string, description: "Reason with sources"}
        required:
          - member_id
          - action_type
          - details
          - rationale
skills:
  - name: summarize_for_rereview
    source: {type: STAGE, path: "@MEMBER_360.DERIVED_UM.SKILL_STAGE/skills/summarize_for_rereview"}
tool_resources:
  um_analyst:
    semantic_view: MEMBER_360.DERIVED_UM.SV_UTILIZATION_MGMT
    execution_environment: {type: warehouse, warehouse: M360_APP_WH, query_timeout: 60}
  member_evidence_search:
    search_service: MEMBER_360.CORE.CS_MEMBER_EVIDENCE
    max_results: 6
    id_column: DOC_ID
    title_column: SOURCE_TYPE
    columns_and_descriptions:
      CHUNK: {description: "Evidence text", type: string, searchable: true, filterable: false}
      MEMBER_ID: {description: "Golden member ID. Always filter on this.", type: string, searchable: false, filterable: true}
      MODALITY: {description: "NOTE, AUDIO, VIDEO, DOCUMENT", type: string, searchable: false, filterable: true}
  policy_search:
    search_service: MEMBER_360.CORE.CS_POLICIES
    max_results: 3
    title_column: POLICY_FILE
    id_column: POLICY_FILE
  get_member_snapshot:
    type: procedure
    identifier: MEMBER_360.CORE.GET_MEMBER_SNAPSHOT
    execution_environment: {type: warehouse, warehouse: M360_APP_WH}
  propose_action:
    type: procedure
    identifier: MEMBER_360.CORE.PROPOSE_ACTION
    execution_environment: {type: warehouse, warehouse: M360_APP_WH}
$$;

CREATE OR REPLACE AGENT MEMBER_360.DERIVED_QUALITY.STARS_AGENT
  COMMENT = 'Member 360 Stars / quality agent'
  PROFILE = '{"display_name": "Stars & Quality", "color": "green"}'
  FROM SPECIFICATION
$$
models:
  orchestration: claude-sonnet-4-6   # ~35% faster than auto (opus) on member questions; see README
orchestration:
  budget:
    seconds: 60
    tokens: 16000
instructions:
  orchestration: "Use stars_analyst for measure gaps, A1c control and adherence. Use policy_search for measure closure rules."
  response: "Answer with aggregates. Do not list member names (identifiers are masked for quality roles). Label estimates as estimates."
  sample_questions:
    - question: "How many members have A1c over 9 percent by line of business?"
    - question: "Build a plan to close CDC eye exam gaps in Medicare Advantage"
tools:
  - tool_spec: {type: cortex_analyst_text_to_sql, name: stars_analyst, description: "Quality measure gaps, lab results (A1c), pharmacy fills for adherence."}
  - tool_spec: {type: cortex_search, name: policy_search, description: "Quality program guides and measure closure rules."}
skills:
  - name: close_gap_playbook
    source: {type: STAGE, path: "@MEMBER_360.DERIVED_QUALITY.SKILL_STAGE/skills/close_gap_playbook"}
tool_resources:
  stars_analyst:
    semantic_view: MEMBER_360.DERIVED_QUALITY.SV_STARS_QUALITY
    execution_environment: {type: warehouse, warehouse: M360_APP_WH, query_timeout: 60}
  policy_search:
    search_service: MEMBER_360.CORE.CS_POLICIES
    max_results: 3
    title_column: POLICY_FILE
    id_column: POLICY_FILE
$$;

CREATE OR REPLACE AGENT MEMBER_360.CORE.STEWARD_AGENT
  COMMENT = 'Member 360 identity steward agent'
  PROFILE = '{"display_name": "Identity Steward", "color": "orange"}'
  FROM SPECIFICATION
$$
models:
  orchestration: claude-sonnet-4-6   # ~35% faster than auto (opus) on member questions; see README
instructions:
  orchestration: "For identity cases call get_identity_case with the source key (e.g. PORTAL:P-77120). Use core_analyst for identity and linkage counts."
  response: "Explain match evidence attribute by attribute and recommend approve link or keep separate. Never show clinical data. The steward decides."
  sample_questions:
    - question: "Should PORTAL:P-77120 be linked to an existing member?"
    - question: "How many records were linked by a steward vs automatically?"
tools:
  - tool_spec: {type: cortex_analyst_text_to_sql, name: core_analyst, description: "Member 360 core: golden members, identity crosswalk, coverage, address and PCP history."}
  - tool_spec:
      type: generic
      name: get_identity_case
      description: "Returns a pending identity match case with per-attribute evidence and the candidate member's linked records."
      input_schema:
        type: object
        properties:
          source_key:
            type: string
            description: "Incoming record key, e.g. PORTAL:P-77120"
        required:
          - source_key
skills:
  - name: steward_review
    source: {type: STAGE, path: "@MEMBER_360.CORE.SKILL_STAGE/skills/steward_review"}
tool_resources:
  core_analyst:
    semantic_view: MEMBER_360.CORE.SV_MEMBER_360_CORE
    execution_environment: {type: warehouse, warehouse: M360_APP_WH, query_timeout: 60}
  get_identity_case:
    type: procedure
    identifier: MEMBER_360.CORE.GET_IDENTITY_CASE
    execution_environment: {type: warehouse, warehouse: M360_APP_WH}
$$;

-- Front door: routes across the team agents' capabilities (agent toolsets would also work; explicit tools keep it portable)
CREATE OR REPLACE AGENT MEMBER_360.CORE.MEMBER_360_FRONT_DOOR
  COMMENT = 'Member 360 front door: one entry point across care management, UM, Stars and identity'
  PROFILE = '{"display_name": "Member 360", "color": "blue"}'
  FROM SPECIFICATION
$$
models:
  orchestration: claude-sonnet-4-6   # ~35% faster than auto (opus) on member questions; see README
orchestration:
  tool_not_accessible: accept
  budget:
    seconds: 90
    tokens: 20000
instructions:
  orchestration: >
    You are the Member 360 front door. Route by intent: member-level questions -> get_member_snapshot then member_evidence_search
    (filter MEMBER_ID); care gaps, signals, ADT, pharmacy -> care_mgmt_analyst; prior auth and claims (bitemporal) -> um_analyst;
    Stars measures and labs -> stars_analyst; membership, identity, address/PCP history -> core_analyst; policy rules -> policy_search.
    The user's role governs what tools and data they can access; if a tool is not accessible, say which team agent to use.
  response: >
    Concise, cited (source modality + date). Say "restricted by policy" for masked data. Never diagnose. Actions are proposals only.
  sample_questions:
    - question: "What changed for James Carter (M-221940) since yesterday?"
    - question: "Show me the full picture for M-100482 including the call"
    - question: "How many members do we have by line of business and how many are high risk?"
tools:
  - tool_spec: {type: cortex_analyst_text_to_sql, name: core_analyst, description: "Member 360 core contract: golden members, identity, coverage, address/PCP history."}
  - tool_spec: {type: cortex_analyst_text_to_sql, name: care_mgmt_analyst, description: "Care gaps, AI risk/SDOH signals, ADT events, pharmacy."}
  - tool_spec: {type: cortex_analyst_text_to_sql, name: um_analyst, description: "Prior auth and bitemporal claims."}
  - tool_spec: {type: cortex_analyst_text_to_sql, name: stars_analyst, description: "Quality gaps, labs, adherence."}
  - tool_spec: {type: cortex_search, name: member_evidence_search, description: "Member notes, call and video transcripts, documents (non-Part 2). Filter by MEMBER_ID."}
  - tool_spec: {type: cortex_search, name: policy_search, description: "Medical and quality policies."}
  - tool_spec:
      type: generic
      name: get_member_snapshot
      description: "One member's profile, identity links, AI signals and recent timeline as JSON."
      input_schema:
        type: object
        properties:
          member_id:
            type: string
            description: "Golden member ID, e.g. M-221940"
        required:
          - member_id
skills:
  - name: prepare_outreach_call
    source: {type: STAGE, path: "@MEMBER_360.DERIVED_CARE_MGMT.SKILL_STAGE/skills/prepare_outreach_call"}
  - name: summarize_for_rereview
    source: {type: STAGE, path: "@MEMBER_360.DERIVED_UM.SKILL_STAGE/skills/summarize_for_rereview"}
  - name: close_gap_playbook
    source: {type: STAGE, path: "@MEMBER_360.DERIVED_QUALITY.SKILL_STAGE/skills/close_gap_playbook"}
tool_resources:
  core_analyst:
    semantic_view: MEMBER_360.CORE.SV_MEMBER_360_CORE
    execution_environment: {type: warehouse, warehouse: M360_APP_WH, query_timeout: 60}
  care_mgmt_analyst:
    semantic_view: MEMBER_360.DERIVED_CARE_MGMT.SV_CARE_MANAGEMENT
    execution_environment: {type: warehouse, warehouse: M360_APP_WH, query_timeout: 60}
  um_analyst:
    semantic_view: MEMBER_360.DERIVED_UM.SV_UTILIZATION_MGMT
    execution_environment: {type: warehouse, warehouse: M360_APP_WH, query_timeout: 60}
  stars_analyst:
    semantic_view: MEMBER_360.DERIVED_QUALITY.SV_STARS_QUALITY
    execution_environment: {type: warehouse, warehouse: M360_APP_WH, query_timeout: 60}
  member_evidence_search:
    search_service: MEMBER_360.CORE.CS_MEMBER_EVIDENCE
    max_results: 6
    id_column: DOC_ID
    title_column: SOURCE_TYPE
    filter:
      "@eq":
        IS_PART2: false
    columns_and_descriptions:
      CHUNK: {description: "Evidence text", type: string, searchable: true, filterable: false}
      MEMBER_ID: {description: "Golden member ID. Always filter on this for member questions.", type: string, searchable: false, filterable: true}
      MODALITY: {description: "NOTE, AUDIO, VIDEO, DOCUMENT", type: string, searchable: false, filterable: true}
  policy_search:
    search_service: MEMBER_360.CORE.CS_POLICIES
    max_results: 3
    title_column: POLICY_FILE
    id_column: POLICY_FILE
  get_member_snapshot:
    type: procedure
    identifier: MEMBER_360.CORE.GET_MEMBER_SNAPSHOT
    execution_environment: {type: warehouse, warehouse: M360_APP_WH}
$$;

GRANT USAGE ON AGENT MEMBER_360.DERIVED_CARE_MGMT.CARE_MGMT_AGENT TO ROLE M360_CARE_MANAGER;
GRANT USAGE ON AGENT MEMBER_360.DERIVED_UM.UM_AGENT TO ROLE M360_UM_CLINICIAN;
GRANT USAGE ON AGENT MEMBER_360.DERIVED_QUALITY.STARS_AGENT TO ROLE M360_QUALITY_ANALYST;
GRANT USAGE ON AGENT MEMBER_360.CORE.STEWARD_AGENT TO ROLE M360_DATA_STEWARD;
GRANT USAGE ON AGENT MEMBER_360.CORE.MEMBER_360_FRONT_DOOR TO ROLE M360_CARE_MANAGER;
GRANT USAGE ON AGENT MEMBER_360.CORE.MEMBER_360_FRONT_DOOR TO ROLE M360_UM_CLINICIAN;
GRANT USAGE ON AGENT MEMBER_360.CORE.MEMBER_360_FRONT_DOOR TO ROLE M360_QUALITY_ANALYST;
GRANT SELECT ON SEMANTIC VIEW MEMBER_360.CORE.SV_MEMBER_360_CORE TO ROLE M360_DATA_STEWARD;
GRANT USAGE ON SCHEMA MEMBER_360.CORE TO ROLE M360_DATA_STEWARD;

-- OPT-IN (account-wide; affects CoCo, CoWork and all agents in the account; billed per scan). Start in LOG mode:
-- ALTER ACCOUNT SET AI_SETTINGS = $$
--   guardrails:
--     advanced_prompt_injection:
--       - enabled: true
--         mode: LOG
-- $$;
-- Review: SELECT * FROM SNOWFLAKE.ACCOUNT_USAGE.CORTEX_AI_GUARDRAILS_USAGE_HISTORY WHERE GUARDRAILS_SIGNAL;
