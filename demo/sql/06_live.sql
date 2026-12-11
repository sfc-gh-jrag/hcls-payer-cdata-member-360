-- 06 Live scenarios S1-S9: streaming + batch events that refine Member 360 in front of the audience
-- CALL MEMBER_360.ADMIN.RESET_DEMO();          -- before each rehearsal / show
-- CALL MEMBER_360.ADMIN.RUN_SCENARIO('S1');     -- fire a scenario
-- SELECT * FROM MEMBER_360.ADMIN.SCENARIO_LATENCY;  -- event -> visible-in-timeline latency
-- Stream scenarios insert into RAW_STREAM landing tables (same tables a Snowpipe Streaming channel writes to).

USE WAREHOUSE M360_LIVE_WH;

CREATE OR REPLACE TABLE MEMBER_360.ADMIN.SCENARIO (SCENARIO_ID STRING, TITLE STRING, MEMBER_ID STRING, INGEST_MODE STRING, MODALITY STRING, WHAT_CHANGES STRING) AS
SELECT * FROM VALUES
 ('S1','ADT discharge arrives','M-221940','STREAM','EVENT','Admit + discharge events land; timeline and readmission risk update'),
 ('S2','PBM adherence batch shows refill miss','M-100482','BATCH','FILE','Nightly PBM file lands on stage, COPY loads it; refill gap surfaces'),
 ('S3','Outreach call recording processed','M-100482','BATCH','AUDIO','Call audio transcribed; SDOH barriers and next action extracted'),
 ('S4','Late claim adjustment','M-221940','BATCH','STRUCTURED','Claim v2 supersedes v1; as-known-at view changes, history preserved'),
 ('S5','Portal identity: Maria Lopez-Diaz','M-100482','STREAM','EVENT','New portal identity scores into steward review; steward approves link'),
 ('S6','Lab result: urine protein','M-310075','STREAM','STRUCTURED','Elevated urine protein joins video BP signal; preeclampsia risk'),
 ('S7','Appeal letter (Part 2)','M-415502','BATCH','DOCUMENT','Appeal parsed and extracted; Part 2 protection applies downstream'),
 ('S8','Faxed auth packet','M-221940','BATCH','DOCUMENT','Fax parsed; urgent home health request matched to policy'),
 ('S9','Telehealth video check-in','M-310075','BATCH','VIDEO','Video transcribed + embedded; risk signal raised');

CREATE TABLE IF NOT EXISTS MEMBER_360.ADMIN.SCENARIO_RUN (RUN_ID STRING DEFAULT UUID_STRING(), SCENARIO_ID STRING, MEMBER_ID STRING, SOURCE_REF STRING, STARTED_TS TIMESTAMP_NTZ, FINISHED_TS TIMESTAMP_NTZ, NOTE STRING);

-- Batch landing table for PBM adherence files: created in 01_raw_synthetic.sql (the timeline in 05 reads it)
CREATE FILE FORMAT IF NOT EXISTS MEMBER_360.LANDING.CSV_HDR TYPE=CSV SKIP_HEADER=1 FIELD_OPTIONALLY_ENCLOSED_BY='"';

-- The member timeline is defined once, in 05_context.sql (lane per payer view, incl. adherence files).

-- Process one staged member file end to end (text, extraction, signal, search corpus); idempotent per file
CREATE OR REPLACE PROCEDURE MEMBER_360.ADMIN.PROCESS_MEMBER_FILE(P_PATH STRING)
RETURNS STRING LANGUAGE SQL EXECUTE AS CALLER AS
$$
DECLARE modality STRING;
BEGIN
  SELECT MODALITY INTO :modality FROM MEMBER_360.CORE.MEMBER_FILE WHERE RELATIVE_PATH = :P_PATH;
  DELETE FROM MEMBER_360.CORE.MEDIA_TRANSCRIPT WHERE RELATIVE_PATH = :P_PATH;
  DELETE FROM MEMBER_360.CORE.DOC_TEXT WHERE RELATIVE_PATH = :P_PATH;
  DELETE FROM MEMBER_360.CORE.DOC_EXTRACT WHERE RELATIVE_PATH = :P_PATH;
  DELETE FROM MEMBER_360.CORE.MEMBER_SIGNAL WHERE SOURCE_REF = :P_PATH;
  DELETE FROM MEMBER_360.CORE.SEARCH_CORPUS WHERE DOC_ID = :P_PATH;
  IF (modality IN ('AUDIO','VIDEO')) THEN
    INSERT INTO MEMBER_360.CORE.MEDIA_TRANSCRIPT
      SELECT MEMBER_ID, MODALITY, RELATIVE_PATH, DOC_DT, AI_TRANSCRIBE(F) T,
        MEMBER_360.ADMIN.SHIFT_TEXT_DATES(T:text::STRING, MEMBER_360.ADMIN.CLOCK_SHIFT(), MEMBER_360.ADMIN.CLOCK_FILE_CUTOFF()),
        T:audio_duration::FLOAT, CURRENT_TIMESTAMP(), 'AI_TRANSCRIBE', IS_PART2
      FROM MEMBER_360.CORE.MEMBER_FILE WHERE RELATIVE_PATH = :P_PATH;
    INSERT INTO MEMBER_360.CORE.SEARCH_CORPUS
      SELECT RELATIVE_PATH, MEMBER_ID, MODALITY, 'TRANSCRIPT', DOC_DT, TRANSCRIPT_TEXT, IS_PART2 FROM MEMBER_360.CORE.MEDIA_TRANSCRIPT WHERE RELATIVE_PATH = :P_PATH;
  ELSE
    INSERT INTO MEMBER_360.CORE.DOC_TEXT
      SELECT MEMBER_ID, DOC_TYPE, RELATIVE_PATH, DOC_DT, IS_PART2,
        MEMBER_360.ADMIN.SHIFT_TEXT_DATES(AI_PARSE_DOCUMENT(F, {'mode':'LAYOUT'}):content::STRING, MEMBER_360.ADMIN.CLOCK_SHIFT(), MEMBER_360.ADMIN.CLOCK_FILE_CUTOFF()),
        CURRENT_TIMESTAMP()
      FROM MEMBER_360.CORE.MEMBER_FILE WHERE RELATIVE_PATH = :P_PATH;
    INSERT INTO MEMBER_360.CORE.DOC_EXTRACT
      SELECT MEMBER_ID, DOC_TYPE, RELATIVE_PATH, IS_PART2,
        AI_EXTRACT(text => DOC_TEXT, responseFormat => {'request_type':'What service or decision is being requested or documented?','diagnosis':'Primary diagnosis or condition','urgency':'Is the request urgent? Answer URGENT or ROUTINE','key_facts':'Up to three key clinical or social facts, comma separated','requested_by':'Who submitted or authored the document?'}):response
      FROM MEMBER_360.CORE.DOC_TEXT WHERE RELATIVE_PATH = :P_PATH;
    INSERT INTO MEMBER_360.CORE.SEARCH_CORPUS
      SELECT RELATIVE_PATH, MEMBER_ID, 'DOCUMENT', DOC_TYPE, DOC_DT, DOC_TEXT, IS_PART2 FROM MEMBER_360.CORE.DOC_TEXT WHERE RELATIVE_PATH = :P_PATH;
  END IF;
  INSERT INTO MEMBER_360.CORE.MEMBER_SIGNAL
  WITH src AS (
    SELECT MEMBER_ID, MODALITY SOURCE_MODALITY, RELATIVE_PATH SOURCE_REF, DOC_DT EVIDENCE_DT, TRANSCRIPT_TEXT TXT, IS_PART2 FROM MEMBER_360.CORE.MEDIA_TRANSCRIPT WHERE RELATIVE_PATH = :P_PATH
    UNION ALL SELECT MEMBER_ID, 'DOCUMENT', RELATIVE_PATH, DOC_DT, DOC_TEXT, IS_PART2 FROM MEMBER_360.CORE.DOC_TEXT WHERE RELATIVE_PATH = :P_PATH)
  SELECT MEMBER_ID, SOURCE_MODALITY, SOURCE_REF, EVIDENCE_DT, IS_PART2,
    -- Same assessment as 05_context.sql (AI_COMPLETE with a JSON schema)
    AI_COMPLETE(model => 'claude-sonnet-4-5',
      prompt => 'You read health plan member evidence (a call transcript, visit video transcript or document) and assess it for a care team. Evidence:\n' || TXT,
      response_format => {'type':'json','schema':{'type':'object','properties':{
        'sdoh_barriers':{'type':'string','description':'Social barriers mentioned (transportation, pharmacy access, cost, living alone, employment, caregiver), comma separated, or NONE'},
        'clinical_risk':{'type':'string','description':'Most important clinical risk signal in one short phrase'},
        'risk_level':{'type':'string','enum':['HIGH','MEDIUM','LOW']},
        'next_best_action':{'type':'string','description':'Single most useful next action for a health plan care team, one sentence'}},
        'required':['sdoh_barriers','clinical_risk','risk_level','next_best_action']}}) R,
    R:sdoh_barriers::STRING, R:clinical_risk::STRING, R:risk_level::STRING, R:next_best_action::STRING, CURRENT_TIMESTAMP(), 'AI_COMPLETE claude-sonnet-4-5'
  FROM src;
  IF (modality = 'VIDEO') THEN
    DELETE FROM MEMBER_360.CORE.VIDEO_SEGMENT WHERE RELATIVE_PATH = :P_PATH;
    INSERT INTO MEMBER_360.CORE.VIDEO_SEGMENT
      WITH v AS (SELECT MEMBER_ID, RELATIVE_PATH, AI_MULTI_EMBED('twelvelabs-marengo-embed-3-0', F) E FROM MEMBER_360.CORE.MEMBER_FILE WHERE RELATIVE_PATH = :P_PATH)
      SELECT v.MEMBER_ID, v.RELATIVE_PATH, s.INDEX, s.VALUE:start_sec::FLOAT, s.VALUE:end_sec::FLOAT, s.VALUE:embedding_option::STRING, s.VALUE:embedding_scope::STRING,
        s.VALUE:embedding::VECTOR(FLOAT,512), CURRENT_TIMESTAMP(), 'twelvelabs-marengo-embed-3-0'
      FROM v, LATERAL FLATTEN(v.E:value) s;
  END IF;
  RETURN 'processed ' || :P_PATH || ' (' || :modality || ')';
END;
$$;

-- Recompute a member's state embedding as of now (appends a new AS_OF_TS row; prior snapshots are kept)
CREATE OR REPLACE PROCEDURE MEMBER_360.ADMIN.REFRESH_MEMBER_STATE(P_MEMBER STRING)
RETURNS STRING LANGUAGE SQL EXECUTE AS CALLER AS
$$
BEGIN
  INSERT INTO MEMBER_360.CORE.MEMBER_STATE_EMBEDDING
  WITH ev AS (SELECT MEMBER_ID, EVENT_TYPE, SUMMARY, EVENT_TS FROM MEMBER_360.CORE.MEMBER_TIMELINE
              WHERE MEMBER_ID = :P_MEMBER AND NOT IS_PART2 AND EVENT_TS >= DATEADD(month,-12,CURRENT_TIMESTAMP())
              QUALIFY ROW_NUMBER() OVER (ORDER BY EVENT_TS DESC) <= 15),
  st AS (SELECT :P_MEMBER MEMBER_ID, CURRENT_TIMESTAMP()::TIMESTAMP_NTZ AS_OF_TS,
           'LOB '||ANY_VALUE(m.LOB)||', age '||DATEDIFF(year,ANY_VALUE(m.DOB),CURRENT_DATE())||'. Recent: '||LISTAGG(ev.EVENT_TYPE||': '||ev.SUMMARY,'; ') WITHIN GROUP (ORDER BY ev.EVENT_TS DESC) STATE_TEXT
         FROM ev JOIN MEMBER_360.CORE.MEMBER m ON m.MEMBER_ID = ev.MEMBER_ID)
  SELECT MEMBER_ID, AS_OF_TS, STATE_TEXT, AI_EMBED('snowflake-arctic-embed-m-v1.5', STATE_TEXT), 'snowflake-arctic-embed-m-v1.5', CURRENT_TIMESTAMP() FROM st;
  RETURN 'state refreshed for ' || :P_MEMBER;
END;
$$;

-- Member state drift: how far the member's state moved between snapshots (1 - cosine similarity)
CREATE OR REPLACE VIEW MEMBER_360.CORE.MEMBER_STATE_DRIFT AS
SELECT MEMBER_ID, AS_OF_TS, LAG(AS_OF_TS) OVER (PARTITION BY MEMBER_ID ORDER BY AS_OF_TS) PREV_AS_OF_TS,
  ROUND(1 - VECTOR_COSINE_SIMILARITY(EMBEDDING, LAG(EMBEDDING) OVER (PARTITION BY MEMBER_ID ORDER BY AS_OF_TS)), 4) DRIFT, STATE_TEXT
FROM MEMBER_360.CORE.MEMBER_STATE_EMBEDDING;

CREATE OR REPLACE PROCEDURE MEMBER_360.ADMIN.RUN_SCENARIO(P_ID STRING)
RETURNS STRING LANGUAGE SQL EXECUTE AS CALLER AS
$$
DECLARE started TIMESTAMP_NTZ DEFAULT CURRENT_TIMESTAMP(); ref STRING; msg STRING; mid STRING;
BEGIN
  SELECT MEMBER_ID INTO :mid FROM MEMBER_360.ADMIN.SCENARIO WHERE SCENARIO_ID = :P_ID;
  CASE (P_ID)
    WHEN 'S1' THEN
      ref := 'ADT-' || TO_VARCHAR(CURRENT_TIMESTAMP(), 'YYYYMMDDHH24MISS');
      INSERT INTO MEMBER_360.LANDING.ADT_EVENT (EVENT_ID, MEMBER_ID, EVENT_TYPE, FACILITY, DX_CODE, DX_DESC, EVENT_TS) VALUES
        (:ref || '-A', 'M-221940', 'ADMIT', 'Pinnacle Harrisburg Hospital ED', 'I50.23', 'Acute on chronic systolic heart failure', DATEADD(hour,-30,CURRENT_TIMESTAMP())),
        (:ref || '-D', 'M-221940', 'DISCHARGE', 'Pinnacle Harrisburg Hospital', 'I50.23', 'Acute on chronic systolic heart failure - discharged home, no caregiver', CURRENT_TIMESTAMP());
      msg := 'ADT admit + discharge streamed for James Carter';
    WHEN 'S2' THEN
      ref := 'pbm_adherence_' || TO_VARCHAR(CURRENT_TIMESTAMP(), 'YYYYMMDDHH24MISS') || '.csv';
      EXECUTE IMMEDIATE 'COPY INTO @MEMBER_360.LANDING.BATCH_DROP/pbm/' || :ref || ' FROM (SELECT ''M-100482'',''DIABETES'',0.62,DATEADD(day, MEMBER_360.ADMIN.CLOCK_SHIFT(), ''2026-09-18''::DATE),44,CURRENT_DATE() UNION ALL SELECT MEMBER_ID, DRUG_CLASS, 0.9, MAX(FILL_DT), 0, CURRENT_DATE() FROM MEMBER_360.CORE.RX_FILL WHERE MEMBER_ID<>''M-100482'' GROUP BY 1,2 LIMIT 200) FILE_FORMAT=(TYPE=CSV COMPRESSION=NONE) HEADER=TRUE SINGLE=TRUE OVERWRITE=TRUE';
      EXECUTE IMMEDIATE 'COPY INTO MEMBER_360.LANDING.PBM_ADHERENCE (FILE_NAME, MEMBER_ID, DRUG_CLASS, PDC, LAST_FILL_DT, DAYS_OVERDUE, REPORT_DT) FROM (SELECT METADATA$FILENAME, $1, $2, $3, $4, $5, $6 FROM @MEMBER_360.LANDING.BATCH_DROP/pbm/' || :ref || ') FILE_FORMAT=(FORMAT_NAME=MEMBER_360.LANDING.CSV_HDR)';
      msg := 'PBM batch file dropped and loaded: ' || :ref;
    WHEN 'S3' THEN ref := 'CALL_M-100482_2026-11-18.mp3'; CALL MEMBER_360.ADMIN.PROCESS_MEMBER_FILE(:ref); msg := 'Call audio processed';
    WHEN 'S4' THEN
      ref := 'CLM-S0000003';
      INSERT INTO MEMBER_360.LANDING.MED_CLAIM
        SELECT CLAIM_ID, 2, SOURCE_MEMBER_ID, SERVICE_DT, DX_CODE, DX_DESC, PLACE_OF_SERVICE, BILLING_NPI, 21650, 'ADJUSTED', LOB, CURRENT_TIMESTAMP()
        FROM MEMBER_360.LANDING.MED_CLAIM WHERE CLAIM_ID = 'CLM-S0000003' AND CLAIM_VERSION = 1;
      msg := 'Claim CLM-S0000003 adjusted to v2 ($18,400 -> $21,650)';
    WHEN 'S5' THEN
      ref := 'PRT-' || TO_VARCHAR(CURRENT_TIMESTAMP(), 'YYYYMMDDHH24MISS');
      INSERT INTO MEMBER_360.LANDING.PORTAL_IDENTITY_EVENT (EVENT_ID, SOURCE_RECORD_ID, FIRST_NAME, LAST_NAME, DOB, ZIP, PHONE, EMAIL, EVENT_TS)
        VALUES (:ref, 'P-77120', 'Maria', 'Lopez-Diaz', '1958-03-14', '17104', '7175559921', 'maria.lopezdiaz@example.com', CURRENT_TIMESTAMP());
      msg := 'Portal registration streamed: Maria Lopez-Diaz (expect steward review)';
    WHEN 'S6' THEN
      ref := 'LAB-L' || TO_VARCHAR(CURRENT_TIMESTAMP(), 'YYYYMMDDHH24MISS');
      INSERT INTO MEMBER_360.LANDING.LAB_RESULT VALUES (:ref, 'M-310075', CURRENT_DATE(), '2889-4', 'Urine protein 24h', 410, 'mg/24h');
      msg := 'Urine protein 410 mg/24h for Aisha Khan';
    WHEN 'S7' THEN ref := 'APPEAL_M-415502_2026-10-20.pdf'; CALL MEMBER_360.ADMIN.PROCESS_MEMBER_FILE(:ref); msg := 'Appeal letter processed (Part 2)';
    WHEN 'S8' THEN ref := 'AUTH_PACKET_M-221940_2026-12-01.pdf'; CALL MEMBER_360.ADMIN.PROCESS_MEMBER_FILE(:ref); msg := 'Faxed auth packet processed';
    WHEN 'S9' THEN ref := 'CHECKIN_M-310075_2026-11-25.mp4'; CALL MEMBER_360.ADMIN.PROCESS_MEMBER_FILE(:ref); msg := 'Telehealth video processed';
    ELSE RETURN 'Unknown scenario ' || :P_ID;
  END CASE;
  INSERT INTO MEMBER_360.ADMIN.SCENARIO_RUN (SCENARIO_ID, MEMBER_ID, SOURCE_REF, STARTED_TS, FINISHED_TS, NOTE) VALUES (:P_ID, :mid, :ref, :started, CURRENT_TIMESTAMP(), :msg);
  RETURN :P_ID || ': ' || :msg;
END;
$$;

-- Steward action used in S5 (approve / reject a pending link). In persona mode the app's service user acts under the
-- steward role, so record the role (the app shows it as the persona); in caller mode, the signed-in user
CREATE OR REPLACE PROCEDURE MEMBER_360.ADMIN.STEWARD_DECIDE(P_SOURCE_KEY STRING, P_DECISION STRING, P_REASON STRING)
RETURNS STRING LANGUAGE SQL EXECUTE AS CALLER AS
$$
BEGIN
  INSERT INTO MEMBER_360.IDENTITY.STEWARD_DECISION (SOURCE_KEY, CANDIDATE_GOLDEN_ID, DECISION, STEWARD, REASON)
    SELECT SOURCE_KEY, CANDIDATE_GOLDEN_ID, :P_DECISION, IFF(CURRENT_USER() ILIKE 'MANAGED_SERVICE%', CURRENT_ROLE(), CURRENT_USER()), :P_REASON
      FROM MEMBER_360.IDENTITY.MATCH_DECISION WHERE SOURCE_KEY = :P_SOURCE_KEY;
  RETURN :P_SOURCE_KEY || ' -> ' || :P_DECISION;
END;
$$;

-- Live mode: one tick pushes one new, never-repeated event for one of the four storyline members.
-- Each member has a scripted feed (LIVE_FEED); a tick takes the next unused item for a random member, so the
-- same event is never pushed twice. RESET_DEMO removes everything it added (*-LV* IDs) and rewinds the feed.
CREATE OR REPLACE TABLE MEMBER_360.ADMIN.LIVE_FEED (MEMBER_ID STRING, SEQ INT, KIND STRING, CODE STRING, LABEL STRING, VALUE FLOAT, UNIT STRING, TEXT STRING);
INSERT INTO MEMBER_360.ADMIN.LIVE_FEED VALUES
 ('M-100482',1,'RX','DIABETES','Metformin 500mg (mail order)',NULL,NULL,NULL),
 ('M-100482',2,'NOTE',NULL,NULL,NULL,NULL,'Called member in Spanish: mail-order metformin shipped; eye exam ride booked for Tuesday.'),
 ('M-100482',3,'LAB','4548-4','Hemoglobin A1c',9.1,'%',NULL),
 ('M-100482',4,'CLAIM','E11.65','Type 2 diabetes with hyperglycemia, PCP visit',190,NULL,NULL),
 ('M-100482',5,'RX','STATIN','Atorvastatin 20mg',NULL,NULL,NULL),
 ('M-100482',6,'CLAIM','E11.3599','Diabetic retinal exam completed',165,NULL,NULL),
 ('M-100482',7,'NOTE',NULL,NULL,NULL,NULL,'Eye exam done: mild nonproliferative retinopathy. CDC_EYE gap closes on claim. Member pleased with ride benefit.'),
 ('M-221940',1,'ADT','I50.9','Heart failure, shortness of breath',NULL,NULL,'Pinnacle Harrisburg Hospital ED'),
 ('M-221940',2,'LAB','30934-4','BNP',1780,'pg/mL',NULL),
 ('M-221940',3,'NOTE',NULL,NULL,NULL,NULL,'Home health nurse visit: weight up 2 lb since yesterday; reinforced low-sodium diet and morning furosemide.'),
 ('M-221940',4,'RX','DIURETIC','Furosemide 40mg',NULL,NULL,NULL),
 ('M-221940',5,'CLAIM','Z09','Cardiology follow-up after ED visit',320,NULL,NULL),
 ('M-221940',6,'NOTE',NULL,NULL,NULL,NULL,'Scale delivered. Daughter now calls daily to check weights; member enrolled in remote monitoring.'),
 ('M-310075',1,'LAB','2888-6','Urine protein (dipstick)',100,'mg/dL',NULL),
 ('M-310075',2,'NOTE',NULL,NULL,NULL,NULL,'Telehealth check-in: home BP 138/88, no headache today. Continue twice-daily readings.'),
 ('M-310075',3,'ADT','O13.2','Gestational hypertension, triage',NULL,NULL,'Harrisburg Women''s Health labor and delivery triage'),
 ('M-310075',4,'CLAIM','O13.2','Gestational hypertension, MFM visit',410,NULL,NULL),
 ('M-310075',5,'RX','ANTIHYPERTENSIVE','Labetalol 100mg',NULL,NULL,NULL),
 ('M-310075',6,'LAB','2889-4','Urine protein 24h',290,'mg/24h',NULL),
 ('M-415502',1,'NOTE',NULL,NULL,NULL,NULL,'Member confirmed IOP intake appointment; transportation arranged with sister.'),
 ('M-415502',2,'CLAIM','F11.20','Opioid use disorder, IOP intake',480,NULL,NULL),
 ('M-415502',3,'RX','MAT','Buprenorphine-naloxone 8-2mg',NULL,NULL,NULL),
 ('M-415502',4,'LAB','19295-5','Urine drug screen (opiates)',0,'negative',NULL),
 ('M-415502',5,'RX','SSRI','Sertraline 50mg',NULL,NULL,NULL),
 ('M-415502',6,'NOTE',NULL,NULL,NULL,NULL,'Attended 3 of 3 IOP sessions this week; cravings reduced. Job-placement referral made.');

CREATE OR REPLACE PROCEDURE MEMBER_360.ADMIN.LIVE_TICK()
RETURNS STRING LANGUAGE SQL EXECUTE AS CALLER AS
$$
DECLARE
  tag STRING DEFAULT TO_VARCHAR(CURRENT_TIMESTAMP(), 'YYMMDDHH24MISSFF3');
  mid STRING; seq INT; kind STRING; code STRING; label STRING; val FLOAT; unit STRING; txt STRING; lob STRING; note STRING;
BEGIN
  -- Next unused feed item for a random storyline member that still has items left
  LET pick RESULTSET := (
    SELECT f.MEMBER_ID, f.SEQ, f.KIND, f.CODE, f.LABEL, f.VALUE, f.UNIT, f.TEXT
      FROM MEMBER_360.ADMIN.LIVE_FEED f
     WHERE NOT EXISTS (SELECT 1 FROM MEMBER_360.ADMIN.SCENARIO_RUN r WHERE r.SCENARIO_ID = 'LIVE' AND r.MEMBER_ID = f.MEMBER_ID AND r.NOTE LIKE '#' || f.SEQ || ' %')
     QUALIFY ROW_NUMBER() OVER (PARTITION BY f.MEMBER_ID ORDER BY f.SEQ) = 1
     ORDER BY RANDOM() LIMIT 1);
  LET c CURSOR FOR pick;
  OPEN c;
  FETCH c INTO mid, seq, kind, code, label, val, unit, txt;
  CLOSE c;
  IF (mid IS NULL) THEN RETURN 'Live feed exhausted for all storyline members; press Reset to replay.'; END IF;
  lob := DECODE(mid, 'M-310075', 'COMMERCIAL', 'M-415502', 'MEDICAID', 'MA');
  CASE (kind)
    WHEN 'RX' THEN
      INSERT INTO MEMBER_360.LANDING.RX_CLAIM SELECT 'RXC-LV' || :tag, :mid, CURRENT_DATE(), :label, :code, 30, 'PAID';
    WHEN 'LAB' THEN
      INSERT INTO MEMBER_360.LANDING.LAB_RESULT SELECT 'LAB-LV' || :tag, :mid, CURRENT_DATE(), :code, :label, :val, :unit;
    WHEN 'ADT' THEN
      INSERT INTO MEMBER_360.LANDING.ADT_EVENT (EVENT_ID, MEMBER_ID, EVENT_TYPE, FACILITY, DX_CODE, DX_DESC, EVENT_TS)
        SELECT 'ADT-LV' || :tag, :mid, 'ED_VISIT', :txt, :code, :label, CURRENT_TIMESTAMP();
    WHEN 'NOTE' THEN
      INSERT INTO MEMBER_360.LANDING.CARE_NOTE SELECT 'N-LV' || :tag, :mid, CURRENT_TIMESTAMP(), IFF(:mid = 'M-415502', 'BH', 'CARE_MGMT'), :txt, 'live.feed';
    ELSE
      INSERT INTO MEMBER_360.LANDING.MED_CLAIM (CLAIM_ID, CLAIM_VERSION, SOURCE_MEMBER_ID, SERVICE_DT, DX_CODE, DX_DESC, PLACE_OF_SERVICE, BILLING_NPI, BILLED_AMT, CLAIM_STATUS, LOB, LOADED_TS)
        SELECT 'CLM-LV' || :tag, 1, :mid, CURRENT_DATE(), :code, :label, 'OFFICE', 'NPI1000000101', :val, 'PAID', :lob, CURRENT_TIMESTAMP();
  END CASE;
  note := '#' || seq || ' ' || LOWER(kind) || ': ' || COALESCE(label, LEFT(txt, 60));
  INSERT INTO MEMBER_360.ADMIN.SCENARIO_RUN (SCENARIO_ID, MEMBER_ID, SOURCE_REF, STARTED_TS, FINISHED_TS, NOTE)
    SELECT 'LIVE', :mid, :tag, CURRENT_TIMESTAMP(), CURRENT_TIMESTAMP(), :note;
  RETURN 'Live feed: ' || LOWER(:kind) || ' for ' || :mid;
END;
$$;

-- Reset storylines to pre-show state
CREATE OR REPLACE PROCEDURE MEMBER_360.ADMIN.RESET_DEMO()
RETURNS STRING LANGUAGE SQL EXECUTE AS CALLER AS
$$
BEGIN
  DELETE FROM MEMBER_360.LANDING.ADT_EVENT WHERE EVENT_ID NOT LIKE 'ADTB-%';   -- keep baseline storyline ADT history
  DELETE FROM MEMBER_360.LANDING.MED_CLAIM WHERE CLAIM_ID LIKE 'CLM-LV%';      -- live-mode events
  DELETE FROM MEMBER_360.LANDING.RX_CLAIM WHERE RX_CLAIM_ID LIKE 'RXC-LV%';
  DELETE FROM MEMBER_360.LANDING.LAB_RESULT WHERE LAB_ID LIKE 'LAB-LV%';
  DELETE FROM MEMBER_360.LANDING.CARE_NOTE WHERE NOTE_ID LIKE 'N-LV%';
  DELETE FROM MEMBER_360.CORE.ACTION_LOG;
  DELETE FROM MEMBER_360.CORE.ACTION_REVISION;
  DELETE FROM MEMBER_360.ADMIN.SCENARIO_RUN WHERE SCENARIO_ID = 'LIVE';
  DELETE FROM MEMBER_360.LANDING.PORTAL_IDENTITY_EVENT;
  DELETE FROM MEMBER_360.IDENTITY.STEWARD_DECISION WHERE SOURCE_KEY LIKE 'PORTAL:%';
  DELETE FROM MEMBER_360.LANDING.PBM_ADHERENCE;
  REMOVE @MEMBER_360.LANDING.BATCH_DROP/pbm/;
  DELETE FROM MEMBER_360.LANDING.MED_CLAIM WHERE CLAIM_ID = 'CLM-S0000003' AND CLAIM_VERSION > 1;
  DELETE FROM MEMBER_360.LANDING.LAB_RESULT WHERE LAB_ID LIKE 'LAB-L%';
  -- Member files (call audio, check-in video, appeal letter, faxed auth packet) are part of the baseline and are
  -- not removed: the app shows them in every member's timeline and file viewer. RUN_SCENARIO S3/S7/S8/S9
  -- simply reprocesses them (PROCESS_MEMBER_FILE is idempotent per file).
  DELETE FROM MEMBER_360.CORE.MEMBER_STATE_EMBEDDING
    WHERE AS_OF_TS > (SELECT COALESCE(MAX(DATA_THROUGH), '2026-12-01'::DATE) FROM MEMBER_360.ADMIN.DEMO_CLOCK);
  INSERT INTO MEMBER_360.ADMIN.SCENARIO_RUN (SCENARIO_ID, STARTED_TS, FINISHED_TS, NOTE) VALUES ('RESET', CURRENT_TIMESTAMP(), CURRENT_TIMESTAMP(), 'Storylines reset');
  RETURN 'Reset complete; allow ~1-2 minutes for dynamic tables to settle';
END;
$$;

-- Latency: scenario fired -> evidence visible in the member timeline (dynamic table refresh)
CREATE OR REPLACE VIEW MEMBER_360.ADMIN.SCENARIO_LATENCY AS
SELECT r.SCENARIO_ID, s.TITLE, s.INGEST_MODE, r.MEMBER_ID, r.STARTED_TS, r.FINISHED_TS,
  DATEDIFF(second, r.STARTED_TS, r.FINISHED_TS) PROCESSING_SEC,
  (SELECT MIN(t.KNOWN_FROM_TS) FROM MEMBER_360.CORE.MEMBER_TIMELINE t WHERE t.MEMBER_ID = r.MEMBER_ID AND t.KNOWN_FROM_TS >= DATEADD(second,-5,r.STARTED_TS)) FIRST_NEW_EVIDENCE_TS,
  (SELECT MAX(h.REFRESH_END_TIME) FROM TABLE(MEMBER_360.INFORMATION_SCHEMA.DYNAMIC_TABLE_REFRESH_HISTORY(NAME=>'MEMBER_360.CORE.MEMBER_TIMELINE')) h WHERE h.STATE='SUCCEEDED') LAST_TIMELINE_REFRESH,
  r.NOTE
FROM MEMBER_360.ADMIN.SCENARIO_RUN r LEFT JOIN MEMBER_360.ADMIN.SCENARIO s USING (SCENARIO_ID) WHERE r.SCENARIO_ID <> 'RESET';
