-- 09 Semantic views: shared core contract + team domain views (all join on the golden MEMBER_ID)
-- Core = member, identity, coverage, current address/PCP. Domain views reuse the same member table + keys.

CREATE OR REPLACE SEMANTIC VIEW MEMBER_360.CORE.SV_MEMBER_360_CORE
  TABLES (
    member AS MEMBER_360.CORE.MEMBER PRIMARY KEY (MEMBER_ID)
      WITH SYNONYMS = ('members','enrollee','patient') COMMENT = 'Golden member hub (mastered; one row per golden MEMBER_ID)',
    address AS MEMBER_360.CORE.MEMBER_ADDRESS_SCD2 PRIMARY KEY (MEMBER_ID, VALID_FROM)
      COMMENT = 'Member address history (SCD2). Use IS_CURRENT = TRUE for current address; VALID_FROM/VALID_TO for as-of.',
    pcp AS MEMBER_360.CORE.MEMBER_PCP_SCD2 PRIMARY KEY (MEMBER_ID, VALID_FROM)
      COMMENT = 'Primary care provider attribution history (SCD2)',
    identity AS MEMBER_360.IDENTITY.GOLDEN_ID_LINK PRIMARY KEY (SOURCE_KEY)
      COMMENT = 'Crosswalk of source-system records linked to each golden member'
  )
  RELATIONSHIPS (
    address_member AS address (MEMBER_ID) REFERENCES member,
    pcp_member AS pcp (MEMBER_ID) REFERENCES member,
    identity_member AS identity (GOLDEN_ID) REFERENCES member
  )
  FACTS (
    member.linked_source_records AS LINKED_SOURCE_RECORDS COMMENT = 'Source records linked to this golden member',
    identity.match_score AS MATCH_SCORE COMMENT = 'Identity match score (1.0 = system of record)'
  )
  DIMENSIONS (
    member.member_id AS MEMBER_ID WITH SYNONYMS = ('member number','golden id') COMMENT = 'Golden member ID (e.g. M-100482)',
    member.first_name AS FIRST_NAME,
    member.last_name AS LAST_NAME,
    member.lob AS LOB WITH SYNONYMS = ('line of business','product','plan type') COMMENT = 'MA, COMMERCIAL, MEDICAID, ACA',
    member.gender AS GENDER,
    member.dob AS DOB WITH SYNONYMS = ('date of birth','birth date'),
    member.age AS DATEDIFF(year, DOB, CURRENT_DATE()) COMMENT = 'Age in years today',
    member.coverage_eff_dt AS COVERAGE_EFF_DT WITH SYNONYMS = ('enrollment date','coverage start'),
    address.city AS CITY,
    address.zip AS ZIP,
    address.is_current_address AS IS_CURRENT COMMENT = 'TRUE for the current address row',
    address.address_valid_from AS VALID_FROM,
    address.address_valid_to AS VALID_TO,
    pcp.pcp_npi AS PCP_NPI WITH SYNONYMS = ('primary care provider','attributed provider'),
    pcp.is_current_pcp AS IS_CURRENT,
    identity.source_system AS SOURCE_SYSTEM COMMENT = 'FACETS, SALESFORCE, PBM, PORTAL',
    identity.link_type AS LINK_TYPE COMMENT = 'SYSTEM_OF_RECORD, AUTO_MATCH, STEWARD_APPROVED'
  )
  METRICS (
    member.member_count AS COUNT(DISTINCT member.MEMBER_ID) WITH SYNONYMS = ('number of members','membership'),
    member.avg_linked_sources AS AVG(member.LINKED_SOURCE_RECORDS) COMMENT = 'Average linked source records per member',
    identity.steward_approved_links AS COUNT_IF(identity.LINK_TYPE = 'STEWARD_APPROVED')
  )
  COMMENT = 'Member 360 core contract: golden member, identity, coverage, current address and PCP. Shared by all domain views.';

CREATE OR REPLACE SEMANTIC VIEW MEMBER_360.DERIVED_CARE_MGMT.SV_CARE_MANAGEMENT
  TABLES (
    member AS MEMBER_360.CORE.MEMBER PRIMARY KEY (MEMBER_ID) COMMENT = 'Golden member hub',
    gap AS MEMBER_360.CORE.CARE_GAP PRIMARY KEY (MEMBER_ID, MEASURE) WITH SYNONYMS = ('care gaps','open gaps') COMMENT = 'Open quality/care gaps',
    signal AS MEMBER_360.CORE.MEMBER_SIGNAL COMMENT = 'AI-derived risk and SDOH signals from calls, documents and video (as-of stamped)',
    encounter AS MEMBER_360.CORE.ENCOUNTER_EVENT PRIMARY KEY (EVENT_ID) COMMENT = 'Real-time ADT admit, discharge and ED events',
    rx AS MEMBER_360.CORE.RX_FILL PRIMARY KEY (RX_CLAIM_ID) COMMENT = 'Pharmacy fills',
    claim AS MEMBER_360.CORE.CLAIM_VERSIONED PRIMARY KEY (CLAIM_ID, RECORD_VERSION) WITH SYNONYMS = ('claims','medical claims')
      COMMENT = 'Medical claims, every version kept. Filter IS_LATEST = TRUE for the current version of each claim.',
    auth AS MEMBER_360.CORE.PRIOR_AUTH PRIMARY KEY (AUTH_ID) WITH SYNONYMS = ('prior authorization','PA') COMMENT = 'Prior authorization requests',
    timeline AS MEMBER_360.CORE.MEMBER_TIMELINE WITH SYNONYMS = ('events','member timeline','history')
      COMMENT = 'Every event for a member in one table (claims, ADT, prior auths, fills, labs, gaps, notes, AI signals, coverage). event_ref (SOURCE_REF) is the source record ID (claim CLM-..., ADT event, auth PA-..., Rx fill, lab, note, or the file behind an AI signal), so any ID resolves here. To find events connected to one event, take its member and EVENT_TS and list that member''s events within a few days before and after, across lanes.'
  )
  RELATIONSHIPS (
    gap_member AS gap (MEMBER_ID) REFERENCES member,
    signal_member AS signal (MEMBER_ID) REFERENCES member,
    encounter_member AS encounter (MEMBER_ID) REFERENCES member,
    rx_member AS rx (MEMBER_ID) REFERENCES member,
    claim_member AS claim (MEMBER_ID) REFERENCES member,
    auth_member AS auth (MEMBER_ID) REFERENCES member,
    timeline_member AS timeline (MEMBER_ID) REFERENCES member
  )
  FACTS (
    rx.days_supply AS DAYS_SUPPLY,
    claim.billed_amt AS BILLED_AMT COMMENT = 'Billed amount for this claim version'
  )
  DIMENSIONS (
    member.member_id AS MEMBER_ID COMMENT = 'Golden member ID',
    member.member_name AS FIRST_NAME || ' ' || LAST_NAME,
    member.lob AS LOB WITH SYNONYMS = ('line of business'),
    gap.measure AS MEASURE WITH SYNONYMS = ('gap type','HEDIS measure') COMMENT = 'CDC_EYE, CBP, SPD, BCS, COL',
    gap.gap_status AS STATUS,
    signal.risk_level AS RISK_LEVEL COMMENT = 'HIGH, MEDIUM, LOW',
    signal.clinical_risk AS CLINICAL_RISK,
    signal.sdoh_barriers AS SDOH_BARRIERS WITH SYNONYMS = ('social barriers','social determinants'),
    signal.next_best_action AS NEXT_BEST_ACTION,
    signal.source_modality AS SOURCE_MODALITY COMMENT = 'AUDIO, VIDEO, DOCUMENT',
    signal.evidence_dt AS EVIDENCE_DT,
    signal.source_ref AS SOURCE_REF WITH SYNONYMS = ('source file') COMMENT = 'File the signal was derived from (call, document or video)',
    encounter.adt_event_id AS EVENT_ID WITH SYNONYMS = ('ADT event id','encounter id'),
    encounter.event_type AS EVENT_TYPE COMMENT = 'ADMIT, DISCHARGE, ED_VISIT',
    encounter.facility AS FACILITY,
    encounter.event_ts AS EVENT_TS,
    encounter.encounter_dx AS DX_DESC,
    rx.rx_claim_id AS RX_CLAIM_ID WITH SYNONYMS = ('pharmacy claim id','fill id'),
    rx.drug_name AS DRUG_NAME,
    rx.drug_class AS DRUG_CLASS,
    rx.fill_dt AS FILL_DT,
    rx.runout_dt AS RUNOUT_DT COMMENT = 'Date supply runs out',
    claim.claim_id AS CLAIM_ID WITH SYNONYMS = ('claim number') COMMENT = 'Medical claim ID, e.g. CLM-S117',
    claim.record_version AS RECORD_VERSION,
    claim.is_latest AS IS_LATEST COMMENT = 'TRUE for the current version of each claim',
    claim.service_dt AS SERVICE_DT WITH SYNONYMS = ('date of service'),
    claim.claim_dx_code AS DX_CODE WITH SYNONYMS = ('diagnosis code','ICD-10'),
    claim.claim_dx AS DX_DESC WITH SYNONYMS = ('claim diagnosis'),
    claim.place_of_service AS PLACE_OF_SERVICE COMMENT = 'OFFICE, OUTPATIENT, ER, INPATIENT, TELEHEALTH',
    claim.claim_status AS CLAIM_STATUS,
    auth.auth_id AS AUTH_ID WITH SYNONYMS = ('prior auth id','PA number'),
    auth.auth_service AS SERVICE_DESC WITH SYNONYMS = ('requested service'),
    auth.auth_status AS STATUS COMMENT = 'APPROVED, DENIED, PENDED',
    auth.request_dt AS REQUEST_DT,
    timeline.event_ref AS SOURCE_REF WITH SYNONYMS = ('event id','record id','source id') COMMENT = 'Source record ID of the event: claim, ADT event, auth, fill, lab, note ID, or the file behind an AI signal',
    timeline.timeline_event_type AS EVENT_TYPE COMMENT = 'CLAIM, ADT_ADMIT, ADT_DISCHARGE, ADT_ED_VISIT, PRIOR_AUTH, RX_FILL, LAB, NOTE, AI_SIGNAL, GAP_OPENED, GAP_CLOSED, ...',
    timeline.lane AS LANE COMMENT = 'MEDICAL_CLAIMS, HOSPITAL, PRIOR_AUTH, PHARMACY, LABS, CARE_GAPS, NOTES, CALLS, VIDEO, DOCUMENTS, COVERAGE, PCP, ADDRESS',
    timeline.modality AS MODALITY COMMENT = 'STRUCTURED, STREAM, FILE, TEXT, AUDIO, VIDEO, DOCUMENT',
    timeline.event_time AS EVENT_TS WITH SYNONYMS = ('when it happened'),
    timeline.known_from AS KNOWN_FROM_TS COMMENT = 'When the plan first knew about the event (bitemporal)',
    timeline.summary AS SUMMARY COMMENT = 'One-line description of the event'
  )
  METRICS (
    member.member_count AS COUNT(DISTINCT member.MEMBER_ID),
    gap.open_gaps AS COUNT_IF(gap.STATUS = 'OPEN') WITH SYNONYMS = ('open care gaps'),
    signal.high_risk_members AS COUNT(DISTINCT IFF(signal.RISK_LEVEL = 'HIGH', signal.MEMBER_ID, NULL)),
    encounter.discharges AS COUNT_IF(encounter.EVENT_TYPE = 'DISCHARGE'),
    rx.fills AS COUNT(rx.RX_CLAIM_ID),
    claim.inpatient_admits AS COUNT_IF(claim.IS_LATEST AND claim.PLACE_OF_SERVICE = 'INPATIENT'),
    claim.er_visits AS COUNT_IF(claim.IS_LATEST AND claim.PLACE_OF_SERVICE = 'ER'),
    auth.pended_auths AS COUNT_IF(auth.STATUS = 'PENDED'),
    timeline.event_count AS COUNT(timeline.SOURCE_REF) WITH SYNONYMS = ('number of events')
  )
  COMMENT = 'Care management domain: gaps, AI risk and SDOH signals, real-time ADT, claims, prior auths, pharmacy, and the full member timeline with source IDs for drilling from any event to its connected events. Built on the Member 360 core keys.';

CREATE OR REPLACE SEMANTIC VIEW MEMBER_360.DERIVED_UM.SV_UTILIZATION_MGMT
  TABLES (
    member AS MEMBER_360.CORE.MEMBER PRIMARY KEY (MEMBER_ID) COMMENT = 'Golden member hub',
    auth AS MEMBER_360.CORE.PRIOR_AUTH PRIMARY KEY (AUTH_ID) WITH SYNONYMS = ('prior authorization','PA','auth requests') COMMENT = 'Prior authorization requests',
    claim AS MEMBER_360.CORE.CLAIM_VERSIONED PRIMARY KEY (CLAIM_ID, RECORD_VERSION) WITH SYNONYMS = ('claims','medical claims')
      COMMENT = 'Bitemporal claim versions. Use IS_LATEST = TRUE for current view; KNOWN_FROM_TS/KNOWN_TO_TS for as-known-at.',
    encounter AS MEMBER_360.CORE.ENCOUNTER_EVENT PRIMARY KEY (EVENT_ID) COMMENT = 'Real-time ADT admit, discharge and ED events',
    timeline AS MEMBER_360.CORE.MEMBER_TIMELINE WITH SYNONYMS = ('events','member timeline','history')
      COMMENT = 'Every event for a member in one table (claims, ADT, prior auths, fills, labs, gaps, notes, AI signals, coverage). event_ref (SOURCE_REF) is the source record ID (claim, ADT event, auth, fill, lab, note, or the file behind an AI signal). To find events connected to one event, take its member and EVENT_TS and list that member''s events within a few days before and after, across lanes.'
  )
  RELATIONSHIPS (
    auth_member AS auth (MEMBER_ID) REFERENCES member,
    claim_member AS claim (MEMBER_ID) REFERENCES member,
    encounter_member AS encounter (MEMBER_ID) REFERENCES member,
    timeline_member AS timeline (MEMBER_ID) REFERENCES member
  )
  FACTS (
    claim.billed_amt AS BILLED_AMT COMMENT = 'Billed amount for this claim version'
  )
  DIMENSIONS (
    member.member_id AS MEMBER_ID,
    member.lob AS LOB WITH SYNONYMS = ('line of business'),
    auth.auth_id AS AUTH_ID WITH SYNONYMS = ('prior auth id','PA number'),
    auth.auth_service AS SERVICE_DESC WITH SYNONYMS = ('requested service'),
    auth.auth_status AS STATUS COMMENT = 'APPROVED, DENIED, PENDED',
    auth.request_dt AS REQUEST_DT,
    claim.claim_id AS CLAIM_ID,
    claim.record_version AS RECORD_VERSION,
    claim.is_latest AS IS_LATEST COMMENT = 'TRUE for the current version of each claim',
    claim.known_from_ts AS KNOWN_FROM_TS COMMENT = 'When this version became known to the plan',
    claim.known_to_ts AS KNOWN_TO_TS,
    claim.service_dt AS SERVICE_DT WITH SYNONYMS = ('date of service'),
    claim.dx_code AS DX_CODE WITH SYNONYMS = ('diagnosis code','ICD-10'),
    claim.dx_desc AS DX_DESC WITH SYNONYMS = ('diagnosis'),
    claim.place_of_service AS PLACE_OF_SERVICE COMMENT = 'OFFICE, OUTPATIENT, ER, INPATIENT, TELEHEALTH',
    claim.claim_status AS CLAIM_STATUS,
    encounter.adt_event_id AS EVENT_ID WITH SYNONYMS = ('ADT event id','encounter id'),
    encounter.event_type AS EVENT_TYPE COMMENT = 'ADMIT, DISCHARGE, ED_VISIT',
    encounter.facility AS FACILITY,
    encounter.event_ts AS EVENT_TS,
    timeline.event_ref AS SOURCE_REF WITH SYNONYMS = ('event id','record id','source id') COMMENT = 'Source record ID of the event',
    timeline.timeline_event_type AS EVENT_TYPE COMMENT = 'CLAIM, ADT_ADMIT, ADT_DISCHARGE, ADT_ED_VISIT, PRIOR_AUTH, RX_FILL, LAB, NOTE, AI_SIGNAL, ...',
    timeline.lane AS LANE,
    timeline.event_time AS EVENT_TS WITH SYNONYMS = ('when it happened'),
    timeline.known_from AS KNOWN_FROM_TS COMMENT = 'When the plan first knew about the event (bitemporal)',
    timeline.summary AS SUMMARY COMMENT = 'One-line description of the event'
  )
  METRICS (
    auth.auth_requests AS COUNT(auth.AUTH_ID),
    auth.denial_rate AS COUNT_IF(auth.STATUS = 'DENIED') / NULLIF(COUNT(auth.AUTH_ID), 0) WITH SYNONYMS = ('denial rate'),
    auth.pended_auths AS COUNT_IF(auth.STATUS = 'PENDED'),
    claim.total_billed_current AS SUM(IFF(claim.IS_LATEST, claim.BILLED_AMT, 0)) COMMENT = 'Billed $ on current claim versions only',
    claim.inpatient_admits AS COUNT_IF(claim.IS_LATEST AND claim.PLACE_OF_SERVICE = 'INPATIENT'),
    claim.er_visits AS COUNT_IF(claim.IS_LATEST AND claim.PLACE_OF_SERVICE = 'ER'),
    timeline.event_count AS COUNT(timeline.SOURCE_REF) WITH SYNONYMS = ('number of events')
  )
  COMMENT = 'Utilization management domain: prior auth, bitemporal claims (as-known-at), ADT encounters and the full member timeline with source IDs. Built on the Member 360 core keys.';

CREATE OR REPLACE SEMANTIC VIEW MEMBER_360.DERIVED_QUALITY.SV_STARS_QUALITY
  TABLES (
    member AS MEMBER_360.CORE.MEMBER PRIMARY KEY (MEMBER_ID) COMMENT = 'Golden member hub',
    gap AS MEMBER_360.CORE.CARE_GAP PRIMARY KEY (MEMBER_ID, MEASURE) COMMENT = 'Quality measure gaps (HEDIS/Stars)',
    lab AS MEMBER_360.CORE.LAB_RESULT PRIMARY KEY (LAB_ID) COMMENT = 'Lab results (A1c etc.)',
    rx AS MEMBER_360.CORE.RX_FILL PRIMARY KEY (RX_CLAIM_ID) COMMENT = 'Pharmacy fills for adherence measures'
  )
  RELATIONSHIPS (
    gap_member AS gap (MEMBER_ID) REFERENCES member,
    lab_member AS lab (MEMBER_ID) REFERENCES member,
    rx_member AS rx (MEMBER_ID) REFERENCES member
  )
  FACTS (
    lab.result_value AS RESULT_VALUE,
    rx.days_supply AS DAYS_SUPPLY
  )
  DIMENSIONS (
    member.member_id AS MEMBER_ID,
    member.lob AS LOB WITH SYNONYMS = ('line of business'),
    gap.measure AS MEASURE WITH SYNONYMS = ('Stars measure','HEDIS measure'),
    gap.gap_status AS STATUS,
    lab.test_name AS TEST_NAME,
    lab.loinc AS LOINC,
    lab.result_dt AS RESULT_DT,
    rx.drug_class AS DRUG_CLASS WITH SYNONYMS = ('therapeutic class'),
    rx.fill_dt AS FILL_DT
  )
  METRICS (
    member.member_count AS COUNT(DISTINCT member.MEMBER_ID),
    gap.open_gaps AS COUNT_IF(gap.STATUS = 'OPEN'),
    lab.avg_a1c AS AVG(IFF(lab.LOINC = '4548-4', lab.RESULT_VALUE, NULL)) WITH SYNONYMS = ('average A1c','HbA1c'),
    lab.a1c_poor_control AS COUNT(DISTINCT IFF(lab.LOINC = '4548-4' AND lab.RESULT_VALUE > 9, lab.MEMBER_ID, NULL)) COMMENT = 'Members with A1c > 9% (poor control)'
  )
  COMMENT = 'Stars / quality domain: measure gaps, labs, adherence fills. Built on the Member 360 core keys.';

GRANT USAGE ON SCHEMA MEMBER_360.CORE TO ROLE M360_CARE_MANAGER;
GRANT USAGE ON SCHEMA MEMBER_360.CORE TO ROLE M360_UM_CLINICIAN;
GRANT USAGE ON SCHEMA MEMBER_360.CORE TO ROLE M360_QUALITY_ANALYST;
GRANT USAGE ON SCHEMA MEMBER_360.CORE TO ROLE M360_ACTUARY;
-- Division schemas: each persona sees its own division (plus CORE); actuary reads UM for cost
GRANT USAGE ON SCHEMA MEMBER_360.DERIVED_CARE_MGMT TO ROLE M360_CARE_MANAGER;
GRANT USAGE ON SCHEMA MEMBER_360.DERIVED_UM TO ROLE M360_UM_CLINICIAN;
GRANT USAGE ON SCHEMA MEMBER_360.DERIVED_UM TO ROLE M360_ACTUARY;
GRANT USAGE ON SCHEMA MEMBER_360.DERIVED_QUALITY TO ROLE M360_QUALITY_ANALYST;
GRANT SELECT ON SEMANTIC VIEW MEMBER_360.CORE.SV_MEMBER_360_CORE TO ROLE M360_CARE_MANAGER;
GRANT SELECT ON SEMANTIC VIEW MEMBER_360.CORE.SV_MEMBER_360_CORE TO ROLE M360_UM_CLINICIAN;
GRANT SELECT ON SEMANTIC VIEW MEMBER_360.CORE.SV_MEMBER_360_CORE TO ROLE M360_QUALITY_ANALYST;
GRANT SELECT ON SEMANTIC VIEW MEMBER_360.CORE.SV_MEMBER_360_CORE TO ROLE M360_ACTUARY;
GRANT SELECT ON SEMANTIC VIEW MEMBER_360.DERIVED_CARE_MGMT.SV_CARE_MANAGEMENT TO ROLE M360_CARE_MANAGER;
GRANT SELECT ON SEMANTIC VIEW MEMBER_360.DERIVED_UM.SV_UTILIZATION_MGMT TO ROLE M360_UM_CLINICIAN;
GRANT SELECT ON SEMANTIC VIEW MEMBER_360.DERIVED_UM.SV_UTILIZATION_MGMT TO ROLE M360_ACTUARY;
GRANT SELECT ON SEMANTIC VIEW MEMBER_360.DERIVED_QUALITY.SV_STARS_QUALITY TO ROLE M360_QUALITY_ANALYST;
