-- 01b Payer dimensions for every member + richer 24-month storylines for the four sample members.
-- Re-runnable: storyline rows use fixed IDs (*-S1xx / *-SH*) and are deleted before insert.
-- Adds LANDING.PROVIDER, LANDING.ENROLLMENT_SPAN, LANDING.MEMBER_DEMOGRAPHIC and baseline storyline ADT (ADTB-*).

USE WAREHOUSE M360_ELT_WH;

-- Provider directory (all NPIs used by claims / PCP attribution)
CREATE OR REPLACE TABLE MEMBER_360.LANDING.PROVIDER AS
WITH fn AS (SELECT ARRAY_CONSTRUCT('A.','B.','C.','D.','E.','F.','G.','H.','J.','K.','L.','M.','N.','P.','R.','S.','T.','V.','W.','Y.') a),
     ln AS (SELECT ARRAY_CONSTRUCT('Okafor','Mehta','Reyes','Sullivan','Chen','Hoffman','Brennan','Kowalski','Diaz','Fischer','Novak','Patel','Rossi','Yoder','Zimmerman','Greene','Ibrahim','Larson','Moreau','Stein') a),
     sp AS (SELECT ARRAY_CONSTRUCT('Family Medicine|PCP','Internal Medicine|PCP','Cardiology|SPECIALIST','Endocrinology|SPECIALIST','OB/GYN|SPECIALIST','Behavioral Health|SPECIALIST','Ophthalmology|SPECIALIST','Emergency Medicine|FACILITY','Hospital|FACILITY','Home Health|ANCILLARY') a),
     g AS (SELECT SEQ4() n FROM TABLE(GENERATOR(ROWCOUNT => 401)))
SELECT 'NPI' || (1000000000 + n) NPI,
       'Dr. ' || fn.a[MOD(n, 20)]::STRING || ' ' || ln.a[MOD(n * 7, 20)]::STRING PROVIDER_NAME,
       SPLIT_PART(sp.a[MOD(n, 10)]::STRING, '|', 1) SPECIALTY, SPLIT_PART(sp.a[MOD(n, 10)]::STRING, '|', 2) PROVIDER_ROLE,
       ARRAY_CONSTRUCT('Capital Family Medicine','Pinnacle Heart & Vascular','Keystone Primary Care','Harrisburg Women''s Health','Riverside Recovery','Susquehanna Eye Associates','Pinnacle Harrisburg Hospital','Lancaster General')[MOD(n, 8)]::STRING PROVIDER_GROUP,
       IFF(MOD(n, 9) = 0, FALSE, TRUE) IN_NETWORK
FROM g, fn, ln, sp;
UPDATE MEMBER_360.LANDING.PROVIDER SET PROVIDER_NAME = v.NAME, SPECIALTY = v.SPEC, PROVIDER_ROLE = v.ROLE_, PROVIDER_GROUP = v.GRP, IN_NETWORK = TRUE
FROM (SELECT * FROM VALUES
  ('NPI1000000101','Dr. L. Okafor','Family Medicine','PCP','Capital Family Medicine'),
  ('NPI1000000166','Dr. R. Sullivan','Internal Medicine','PCP','Keystone Primary Care'),
  ('NPI1000000300','Dr. A. Mehta','Cardiology','SPECIALIST','Pinnacle Heart & Vascular'),
  ('NPI1000000222','Dr. S. Reyes','OB/GYN','SPECIALIST','Harrisburg Women''s Health'),
  ('NPI1000000333','Dr. K. Brennan','Behavioral Health','SPECIALIST','Riverside Recovery'),
  ('NPI1000000334','Riverside Recovery IOP','Behavioral Health','FACILITY','Riverside Recovery'),
  ('NPI1000000350','Susquehanna Eye Associates','Ophthalmology','SPECIALIST','Susquehanna Eye Associates'),
  ('NPI1000000390','Pinnacle Harrisburg Hospital','Hospital','FACILITY','Pinnacle Harrisburg Hospital'),
  ('NPI1000000395','Keystone Home Health','Home Health','ANCILLARY','Keystone Home Health')
  v(NPI, NAME, SPEC, ROLE_, GRP)) v
WHERE PROVIDER.NPI = v.NPI;

-- Enrollment spans (coverage history): one span per member, storylines get realistic history
CREATE OR REPLACE TABLE MEMBER_360.LANDING.ENROLLMENT_SPAN AS
SELECT SOURCE_MEMBER_ID MEMBER_ID, 'SPN-' || SOURCE_MEMBER_ID || '-1' SPAN_ID, LOB,
       DECODE(LOB, 'MA', 'Keystone Medicare Advantage HMO', 'COMMERCIAL', 'Keystone PPO Gold', 'MEDICAID', 'Keystone Community HealthChoices', 'ACA', 'Keystone Silver Exchange') PLAN_NAME,
       DECODE(LOB, 'MA', 'H3952-004', 'COMMERCIAL', 'KPG-2026', 'MEDICAID', 'PA-HC-SC', 'ACA', 'KSX-87') PLAN_ID,
       COVERAGE_EFF_DT EFF_DT, NULL::DATE TERM_DT, 'ACTIVE' STATUS
FROM MEMBER_360.LANDING.ELIG_MEMBER WHERE SOURCE_MEMBER_ID NOT IN ('M-100482','M-221940','M-310075','M-415502');
ALTER TABLE MEMBER_360.LANDING.ENROLLMENT_SPAN ALTER COLUMN STATUS SET DATA TYPE STRING, COLUMN LOB SET DATA TYPE STRING, COLUMN PLAN_NAME SET DATA TYPE STRING, COLUMN PLAN_ID SET DATA TYPE STRING;
INSERT INTO MEMBER_360.LANDING.ENROLLMENT_SPAN VALUES
 ('M-100482','SPN-M-100482-1','MA','Keystone Medicare Advantage PPO','H3952-011','2021-01-01','2023-12-31','TERMED'),
 ('M-100482','SPN-M-100482-2','MA','Keystone Medicare Advantage HMO','H3952-004','2024-01-01',NULL,'ACTIVE'),
 ('M-221940','SPN-M-221940-1','MA','Keystone Medicare Advantage HMO','H3952-004','2019-01-01','2024-12-31','TERMED'),
 ('M-221940','SPN-M-221940-2','MA','Keystone Medicare Advantage D-SNP','H3952-020','2025-01-01',NULL,'ACTIVE'),
 ('M-310075','SPN-M-310075-1','COMMERCIAL','Keystone PPO Gold (employer: Hershey Health)','KPG-2026','2024-02-01',NULL,'ACTIVE'),
 ('M-415502','SPN-M-415502-1','MEDICAID','Keystone Community HealthChoices','PA-HC-SC','2023-07-01','2025-01-31','TERMED'),
 ('M-415502','SPN-M-415502-2','MEDICAID','Keystone Community HealthChoices','PA-HC-SC','2025-04-01',NULL,'ACTIVE');

-- Demographics and payer attributes
CREATE OR REPLACE TABLE MEMBER_360.LANDING.MEMBER_DEMOGRAPHIC AS
SELECT SOURCE_MEMBER_ID MEMBER_ID,
  ARRAY_CONSTRUCT('English','English','English','Spanish','English','Vietnamese','English','Arabic')[UNIFORM(0,7,RANDOM())]::STRING PREFERRED_LANGUAGE,
  ARRAY_CONSTRUCT('Phone','Text','Email','Mail')[UNIFORM(0,3,RANDOM())]::STRING CONTACT_PREFERENCE,
  IFF(LOB = 'MA' AND UNIFORM(0,9,RANDOM()) < 2, TRUE, FALSE) DUAL_ELIGIBLE,
  IFF(LOB = 'MA' AND UNIFORM(0,9,RANDOM()) < 3, TRUE, FALSE) LOW_INCOME_SUBSIDY,
  ROUND(UNIFORM(0.4::FLOAT, 2.6::FLOAT, RANDOM()), 3) RISK_SCORE,
  IFF(LOB = 'MA', 'HCC V28', IFF(LOB = 'MEDICAID', 'CDPS', 'HHS-HCC')) RISK_MODEL,
  ARRAY_CONSTRUCT('Low','Low','Medium','Medium','High')[UNIFORM(0,4,RANDOM())]::STRING SDOH_INDEX,
  ARRAY_CONSTRUCT('Lives with family','Lives alone','Lives with spouse','Assisted living')[UNIFORM(0,3,RANDOM())]::STRING LIVING_SITUATION,
  NULL::STRING CARE_PROGRAM
FROM MEMBER_360.LANDING.ELIG_MEMBER WHERE SOURCE_MEMBER_ID NOT IN ('M-100482','M-221940','M-310075','M-415502');
ALTER TABLE MEMBER_360.LANDING.MEMBER_DEMOGRAPHIC ALTER COLUMN RISK_MODEL SET DATA TYPE STRING;
INSERT INTO MEMBER_360.LANDING.MEMBER_DEMOGRAPHIC VALUES
 ('M-100482','Spanish','Phone',FALSE,TRUE,1.412,'HCC V28','High','Lives alone','Diabetes care management'),
 ('M-221940','English','Phone',TRUE,TRUE,2.384,'HCC V28','High','Lives alone','Heart failure transitions of care'),
 ('M-310075','English','Text',FALSE,FALSE,0.912,'HHS-HCC','Low','Lives with spouse','Maternity program'),
 ('M-415502','Vietnamese','Text',FALSE,FALSE,1.687,'CDPS','High','Lives with family','Behavioral health + SUD (Part 2)');

-- Storyline PCP attribution history (SCD2 source) and addresses
DELETE FROM MEMBER_360.LANDING.PCP_ASSIGNMENT WHERE SOURCE_MEMBER_ID IN ('M-100482','M-221940','M-310075','M-415502');
INSERT INTO MEMBER_360.LANDING.PCP_ASSIGNMENT VALUES
 ('M-100482','NPI1000000166','2021-01-01'), ('M-100482','NPI1000000101','2025-06-01'),
 ('M-221940','NPI1000000166','2019-01-01'),
 ('M-310075','NPI1000000202','2024-02-01'), ('M-310075','NPI1000000101','2026-03-01'),
 ('M-415502','NPI1000000213','2023-07-01'), ('M-415502','NPI1000000101','2025-04-01');
DELETE FROM MEMBER_360.LANDING.ADDRESS_HISTORY WHERE SOURCE_MEMBER_ID IN ('M-221940','M-415502');
INSERT INTO MEMBER_360.LANDING.ADDRESS_HISTORY VALUES
 ('M-221940','88 Queen St','Lancaster','PA','17603','2019-01-01'),
 ('M-415502','14 Market St','York','PA','17401','2023-07-01'), ('M-415502','230 Duke St','York','PA','17401','2025-04-01');

-- 24-month storyline claims (CLM-S1xx); existing CLM-S00000xx rows stay
DELETE FROM MEMBER_360.LANDING.MED_CLAIM WHERE CLAIM_ID LIKE 'CLM-S1%';
INSERT INTO MEMBER_360.LANDING.MED_CLAIM (CLAIM_ID, CLAIM_VERSION, SOURCE_MEMBER_ID, SERVICE_DT, DX_CODE, DX_DESC, PLACE_OF_SERVICE, BILLING_NPI, BILLED_AMT, CLAIM_STATUS, LOB, LOADED_TS)
SELECT c.$1, 1, c.$2, c.$3::DATE, c.$4, c.$5, c.$6, c.$7, c.$8, c.$9, c.$10, DATEADD(day, 9, c.$3::DATE)::TIMESTAMP_NTZ FROM VALUES
 -- Maria: T2D slowly losing control, vision, no eye exam, one ER visit
 ('CLM-S101','M-100482','2025-01-14','Z00.00','Annual wellness visit','OFFICE','NPI1000000166',240,'PAID','MA'),
 ('CLM-S102','M-100482','2025-03-20','E11.9','Type 2 diabetes','OFFICE','NPI1000000166',165,'PAID','MA'),
 ('CLM-S103','M-100482','2025-09-18','E11.9','Type 2 diabetes','OFFICE','NPI1000000101',170,'PAID','MA'),
 ('CLM-S104','M-100482','2026-01-09','Z00.00','Annual wellness visit','OFFICE','NPI1000000101',250,'PAID','MA'),
 ('CLM-S105','M-100482','2026-03-11','E11.65','Type 2 diabetes with hyperglycemia','OFFICE','NPI1000000101',190,'PAID','MA'),
 ('CLM-S106','M-100482','2026-07-22','E11.65','Hyperglycemia, ED visit','ER','NPI1000000390',2140,'PAID','MA'),
 ('CLM-S107','M-100482','2026-09-30','H53.8','Blurred vision, ophthalmology referral (no-show)','OFFICE','NPI1000000350',0,'DENIED','MA'),
 -- James: CHF with repeat ED/admissions
 ('CLM-S111','M-221940','2025-02-06','I50.9','Heart failure','OFFICE','NPI1000000300',310,'PAID','MA'),
 ('CLM-S112','M-221940','2025-05-17','I50.9','Heart failure exacerbation, ED','ER','NPI1000000390',2650,'PAID','MA'),
 ('CLM-S113','M-221940','2025-08-03','I50.23','Acute on chronic systolic HF, admission (4 days)','INPATIENT','NPI1000000390',22400,'PAID','MA'),
 ('CLM-S114','M-221940','2025-08-20','Z09','Post-discharge follow-up','OFFICE','NPI1000000300',280,'PAID','MA'),
 ('CLM-S115','M-221940','2025-11-12','I10','Hypertension','OFFICE','NPI1000000166',160,'PAID','MA'),
 ('CLM-S116','M-221940','2026-02-25','I50.9','Heart failure','OFFICE','NPI1000000300',320,'PAID','MA'),
 ('CLM-S117','M-221940','2026-05-30','N18.3','CKD stage 3','OFFICE','NPI1000000166',175,'PAID','MA'),
 -- Aisha: healthy commercial member, pregnancy from spring 2026
 ('CLM-S121','M-310075','2025-02-18','Z00.00','Annual exam','OFFICE','NPI1000000202',220,'PAID','COMMERCIAL'),
 ('CLM-S122','M-310075','2025-10-07','J06.9','Upper respiratory infection','TELEHEALTH','NPI1000000202',95,'PAID','COMMERCIAL'),
 ('CLM-S123','M-310075','2026-05-19','Z32.01','Pregnancy confirmed','OFFICE','NPI1000000222',180,'PAID','COMMERCIAL'),
 ('CLM-S124','M-310075','2026-06-16','Z34.01','First prenatal visit','OFFICE','NPI1000000222',420,'PAID','COMMERCIAL'),
 ('CLM-S125','M-310075','2026-07-21','Z36.89','Anatomy ultrasound','OUTPATIENT','NPI1000000222',610,'PAID','COMMERCIAL'),
 ('CLM-S126','M-310075','2026-08-25','O09.891','High-risk pregnancy supervision (family hx preeclampsia)','OFFICE','NPI1000000222',260,'PAID','COMMERCIAL'),
 ('CLM-S127','M-310075','2026-11-10','Z34.02','Prenatal visit, 24 weeks','OFFICE','NPI1000000222',240,'PAID','COMMERCIAL'),
 -- Robert: depression + OUD (Part 2), coverage gap, ED visit
 ('CLM-S131','M-415502','2025-01-08','F11.20','Opioid use disorder, MAT induction','OUTPATIENT','NPI1000000334',540,'PAID','MEDICAID'),
 ('CLM-S132','M-415502','2025-04-15','F33.1','Major depressive disorder, recurrent','OFFICE','NPI1000000333',185,'PAID','MEDICAID'),
 ('CLM-S133','M-415502','2025-06-28','T40.2X1A','Opioid poisoning, ED','ER','NPI1000000390',3120,'PAID','MEDICAID'),
 ('CLM-S134','M-415502','2025-07-02','F11.20','Opioid use disorder, outpatient','OUTPATIENT','NPI1000000334',480,'PAID','MEDICAID'),
 ('CLM-S135','M-415502','2025-11-19','F33.1','Major depressive disorder, recurrent','TELEHEALTH','NPI1000000333',150,'PAID','MEDICAID'),
 ('CLM-S136','M-415502','2026-03-05','Z00.00','Annual exam','OFFICE','NPI1000000101',230,'PAID','MEDICAID'),
 ('CLM-S137','M-415502','2026-08-14','F11.20','Opioid use disorder, outpatient','OUTPATIENT','NPI1000000334',480,'PAID','MEDICAID') c;
-- Overdose claim is SUD-related: mark it Part 2 by diagnosis family (domain rule flags F1x; T40 is added there too)

-- Storyline pharmacy: monthly fills with realistic gaps
DELETE FROM MEMBER_360.LANDING.RX_CLAIM WHERE RX_CLAIM_ID LIKE 'RXC-SH%';
INSERT INTO MEMBER_360.LANDING.RX_CLAIM
SELECT 'RXC-SH' || m.TAG || '-' || LPAD(g.n::STRING, 2, '0'), m.MEMBER_ID, DATEADD(day, g.n * 30, m.START_DT)::DATE, m.DRUG, m.CLASS, 30, 'PAID'
FROM (SELECT * FROM VALUES
   ('MA1','M-100482','Metformin 500mg','DIABETES','2025-01-05'::DATE, 18, 0),
   ('JC1','M-221940','Furosemide 40mg','DIURETIC','2025-01-10'::DATE, 22, 5),
   ('JC2','M-221940','Lisinopril 10mg','RAS','2025-01-10'::DATE, 22, 0),
   ('JC3','M-221940','Metoprolol succinate 25mg','BETA_BLOCKER','2025-08-10'::DATE, 15, 3),
   ('AK1','M-310075','Prenatal vitamin','VITAMIN','2026-05-20'::DATE, 7, 0),
   ('AK2','M-310075','Aspirin 81mg','ANTIPLATELET','2026-07-01'::DATE, 5, 0),
   ('RN1','M-415502','Sertraline 50mg','SSRI','2025-01-10'::DATE, 22, 4),
   ('RN2','M-415502','Buprenorphine-naloxone 8-2mg','MAT','2025-01-10'::DATE, 22, 6)
   m(TAG, MEMBER_ID, DRUG, CLASS, START_DT, N_FILLS, SKIP_FROM)) m,
   (SELECT SEQ4() n FROM TABLE(GENERATOR(ROWCOUNT => 24))) g
WHERE g.n < m.N_FILLS
  AND NOT (m.SKIP_FROM > 0 AND g.n BETWEEN m.SKIP_FROM AND m.SKIP_FROM + 1)      -- a two-month gap
  AND NOT (m.MEMBER_ID = 'M-415502' AND DATEADD(day, g.n * 30, m.START_DT) BETWEEN '2025-02-01' AND '2025-03-31');  -- coverage gap

-- Storyline labs
DELETE FROM MEMBER_360.LANDING.LAB_RESULT WHERE LAB_ID LIKE 'LAB-SH%';
INSERT INTO MEMBER_360.LANDING.LAB_RESULT VALUES
 ('LAB-SH01','M-100482','2025-03-20','4548-4','Hemoglobin A1c',7.1,'%'),
 ('LAB-SH02','M-100482','2025-09-18','4548-4','Hemoglobin A1c',7.4,'%'),
 ('LAB-SH03','M-100482','2026-03-11','4548-4','Hemoglobin A1c',7.6,'%'),
 ('LAB-SH04','M-100482','2026-03-11','13457-7','LDL cholesterol',142,'mg/dL'),
 ('LAB-SH11','M-221940','2025-05-17','30934-4','BNP',890,'pg/mL'),
 ('LAB-SH12','M-221940','2025-08-03','30934-4','BNP',1420,'pg/mL'),
 ('LAB-SH13','M-221940','2026-05-30','33914-3','eGFR',48,'mL/min/1.73m2'),
 ('LAB-SH14','M-221940','2026-10-28','30934-4','BNP',1610,'pg/mL'),
 ('LAB-SH21','M-310075','2026-06-16','718-7','Hemoglobin',12.4,'g/dL'),
 ('LAB-SH22','M-310075','2026-08-25','1504-0','Glucose challenge (1 h)',128,'mg/dL'),
 ('LAB-SH23','M-310075','2026-11-10','2888-6','Urine protein (dipstick)',30,'mg/dL'),
 ('LAB-SH31','M-415502','2025-07-02','19295-5','Urine drug screen (opiates)',1,'positive'),
 ('LAB-SH32','M-415502','2026-08-14','19295-5','Urine drug screen (opiates)',0,'negative');

-- Storyline prior auths
DELETE FROM MEMBER_360.LANDING.PRIOR_AUTH WHERE AUTH_ID LIKE 'PA-SH%';
INSERT INTO MEMBER_360.LANDING.PRIOR_AUTH VALUES
 ('PA-SH01','M-221940','2025-08-06','Skilled nursing facility, 14 days','APPROVED'),
 ('PA-SH02','M-221940','2026-03-02','Cardiac rehab, 12 sessions','APPROVED'),
 ('PA-SH03','M-310075','2026-07-15','Maternal-fetal medicine consult','APPROVED'),
 ('PA-SH04','M-100482','2026-10-01','Continuous glucose monitor','PENDED'),
 ('PA-SH05','M-415502','2025-07-03','Residential SUD treatment (SUD), 21 days','APPROVED');

-- Storyline care gaps (open and closed history)
DELETE FROM MEMBER_360.LANDING.CARE_GAP WHERE SOURCE_MEMBER_ID IN ('M-100482','M-221940','M-310075','M-415502');
ALTER TABLE MEMBER_360.LANDING.CARE_GAP ADD COLUMN IF NOT EXISTS CLOSED_DT DATE;
INSERT INTO MEMBER_360.LANDING.CARE_GAP (SOURCE_MEMBER_ID, MEASURE, STATUS, OPENED_DT, CLOSED_DT) VALUES
 ('M-100482','CDC_EYE','OPEN','2026-01-01',NULL), ('M-100482','SPD','OPEN','2026-01-01',NULL),
 ('M-100482','CDC_HBA1C_CONTROL','OPEN','2026-03-11',NULL), ('M-100482','COL','CLOSED','2025-01-01','2025-06-12'),
 ('M-221940','CBP','OPEN','2026-01-01',NULL), ('M-221940','TRC_MED_REC','OPEN','2026-10-31',NULL), ('M-221940','FLU','CLOSED','2025-09-01','2025-10-14'),
 ('M-310075','PPC_PRENATAL','CLOSED','2026-05-19','2026-06-16'), ('M-310075','PPC_POSTPARTUM','OPEN','2026-11-10',NULL),
 ('M-415502','IET_ENGAGEMENT','OPEN','2026-08-14',NULL), ('M-415502','FUH_7DAY','CLOSED','2025-06-28','2025-07-02');

-- Storyline care notes (case management + BH)
DELETE FROM MEMBER_360.LANDING.CARE_NOTE WHERE NOTE_ID LIKE 'N-SH%';
INSERT INTO MEMBER_360.LANDING.CARE_NOTE VALUES
 ('N-SH01','M-100482','2025-03-25 11:00','CARE_MGMT','Enrolled in diabetes program. Prefers calls in Spanish. Uses pharmacy on Derry St within walking distance.','jordan.r'),
 ('N-SH02','M-100482','2026-07-24 15:20','CARE_MGMT','Post-ED follow-up for hyperglycemia. Missed two metformin refills; says she ran out and could not get to pharmacy.','jordan.r'),
 ('N-SH03','M-100482','2026-10-02 09:40','CARE_MGMT','Ophthalmology referral no-show on 9/30. Member says no ride. Ride benefit not yet used this year.','jordan.r'),
 ('N-SH11','M-221940','2025-08-08 10:15','CARE_MGMT','SNF placement after HF admission. Daughter (Sundays only) is authorized contact.','priya.s'),
 ('N-SH12','M-221940','2025-09-02 13:30','CARE_MGMT','Back home from SNF. Med reconciliation done; metoprolol added. Educated on daily weights.','priya.s'),
 ('N-SH13','M-221940','2026-06-01 14:00','CARE_MGMT','eGFR declined to 48; PCP adjusting lisinopril. Member reports skipping furosemide on days he goes out.','priya.s'),
 ('N-SH21','M-310075','2026-06-18 16:10','CARE_MGMT','Maternity program outreach. Mother had preeclampsia. Provided home BP cuff and warning signs.','priya.s'),
 ('N-SH22','M-310075','2026-08-27 10:30','CARE_MGMT','High-risk pregnancy flagged by OB; low-dose aspirin started. Weekly telehealth check-ins scheduled.','priya.s'),
 ('N-SH31','M-415502','2025-07-05 09:00','BH','Post-overdose: transitioned to 21-day residential SUD treatment. Naloxone kit provided to family.','dana.o'),
 ('N-SH32','M-415502','2025-04-03 12:00','CARE_MGMT','Medicaid re-enrollment completed after a 2-month coverage gap. Address updated.','jordan.r'),
 ('N-SH33','M-415502','2026-09-10 17:15','BH','Lost job in September. Increased cravings reported; missed two outpatient sessions.','dana.o');

-- Baseline ADT history for storylines (not removed by RESET_DEMO, which only clears scenario events)
DELETE FROM MEMBER_360.LANDING.ADT_EVENT WHERE EVENT_ID LIKE 'ADTB-%';
INSERT INTO MEMBER_360.LANDING.ADT_EVENT (EVENT_ID, MEMBER_ID, EVENT_TYPE, FACILITY, DX_CODE, DX_DESC, EVENT_TS, INGEST_TS) VALUES
 ('ADTB-JC-1A','M-221940','ADMIT','Pinnacle Harrisburg Hospital','I50.23','Acute on chronic systolic heart failure','2025-08-03 06:40','2025-08-03 06:41'),
 ('ADTB-JC-1D','M-221940','DISCHARGE','Pinnacle Harrisburg Hospital','I50.23','Discharged to skilled nursing facility','2025-08-07 11:15','2025-08-07 11:16'),
 ('ADTB-JC-2A','M-221940','ADMIT','Pinnacle Harrisburg Hospital ED','I50.23','Acute on chronic systolic heart failure','2026-10-28 05:10','2026-10-28 05:11'),
 ('ADTB-JC-2D','M-221940','DISCHARGE','Pinnacle Harrisburg Hospital','I50.23','Discharged home, no caregiver on weekdays','2026-10-31 12:30','2026-10-31 12:31'),
 ('ADTB-MA-1A','M-100482','ED_VISIT','Pinnacle Harrisburg Hospital ED','E11.65','Hyperglycemia','2026-07-22 19:05','2026-07-22 19:06'),
 ('ADTB-RN-1A','M-415502','ED_VISIT','York Hospital ED','T40.2X1A','Opioid poisoning','2025-06-28 02:20','2025-06-28 02:21');
