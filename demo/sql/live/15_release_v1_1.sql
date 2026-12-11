-- 15 Release v1.1 (additive, non-breaking): publish native video-segment embeddings in the contract.
-- Run live during the demo to show a versioned data product change; consumers on v1.0 are unaffected.

USE WAREHOUSE M360_APP_WH;

GRANT SELECT ON TABLE MEMBER_360.CORE.VIDEO_SEGMENT TO ROLE M360_CARE_MANAGER;
GRANT SELECT ON TABLE MEMBER_360.CORE.VIDEO_SEGMENT TO ROLE M360_UM_CLINICIAN;

MERGE INTO MEMBER_360.PRODUCT.CONTRACT t
USING (SELECT 'MEMBER_360' PRODUCT, '1.1' VERSION, 'MEMBER_360.CORE.VIDEO_SEGMENT' OBJECT_NAME, 'TABLE (VECTOR 512)' OBJECT_TYPE,
              'AI (text-to-video similarity)' INTERFACE, 'MEMBER_ID, RELATIVE_PATH, SEGMENT_NO' PRIMARY_KEY, 60 FRESHNESS_SLA_MIN,
              'derived as-of (MODEL_VERSION)' TEMPORAL_PATTERN, 'PHI-derived' CLASSIFICATION, 'Member Data Office' OWNER,
              'Per-clip TwelveLabs Marengo embeddings (visual + transcription) for telehealth video' DESCRIPTION) s
ON t.OBJECT_NAME = s.OBJECT_NAME
WHEN NOT MATCHED THEN INSERT VALUES (s.PRODUCT, s.VERSION, s.OBJECT_NAME, s.OBJECT_TYPE, s.INTERFACE, s.PRIMARY_KEY, s.FRESHNESS_SLA_MIN,
                                    s.TEMPORAL_PATTERN, s.CLASSIFICATION, s.OWNER, s.DESCRIPTION);

INSERT INTO MEMBER_360.PRODUCT.CHANGELOG
SELECT '1.1', CURRENT_TIMESTAMP(), 'ADDITIVE', 'Added native video-segment embeddings (VECTOR 512) to the contract; no changes to existing interfaces', FALSE
WHERE NOT EXISTS (SELECT 1 FROM MEMBER_360.PRODUCT.CHANGELOG WHERE VERSION = '1.1');
