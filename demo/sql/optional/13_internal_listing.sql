-- 13 Internal Marketplace listing (DRAFT: not run by install.sh; publishing makes it discoverable org-wide)
-- Consumers get governed secure views + the semantic views; masking/row policies still apply in the consumer account
-- only when shared within the same account via roles. Cross-account org listings carry data, not your roles:
-- share de-identified / aggregate views only, never raw PHI tables.

-- 1) Consumer-facing secure views (de-identified)
CREATE OR REPLACE SECURE VIEW MEMBER_360.PRODUCT.V_MEMBER_COHORT AS
SELECT SHA2(MEMBER_ID) MEMBER_KEY, LOB, DATE_TRUNC('year', DOB) BIRTH_YEAR, GENDER, LEFT(ZIP, 3) ZIP3,
       OPEN_GAPS, LATEST_RISK_LEVEL, LINKED_SOURCE_RECORDS
FROM MEMBER_360.APP.MEMBER_CARD;
CREATE OR REPLACE SECURE VIEW MEMBER_360.PRODUCT.V_QUALITY_SCORECARD AS SELECT * FROM MEMBER_360.PRODUCT.QUALITY_SCORECARD;
CREATE OR REPLACE SECURE VIEW MEMBER_360.PRODUCT.V_CONTRACT AS SELECT * FROM MEMBER_360.PRODUCT.CONTRACT;

-- 2) Share
CREATE SHARE IF NOT EXISTS M360_MEMBER_360_PRODUCT COMMENT = 'Member 360 data product v1.0 (de-identified)';
GRANT USAGE ON DATABASE MEMBER_360 TO SHARE M360_MEMBER_360_PRODUCT;
GRANT USAGE ON SCHEMA MEMBER_360.PRODUCT TO SHARE M360_MEMBER_360_PRODUCT;
GRANT SELECT ON VIEW MEMBER_360.PRODUCT.V_MEMBER_COHORT TO SHARE M360_MEMBER_360_PRODUCT;
GRANT SELECT ON VIEW MEMBER_360.PRODUCT.V_QUALITY_SCORECARD TO SHARE M360_MEMBER_360_PRODUCT;
GRANT SELECT ON VIEW MEMBER_360.PRODUCT.V_CONTRACT TO SHARE M360_MEMBER_360_PRODUCT;

-- 3) Organization listing (Internal Marketplace). Requires a role with CREATE ORGANIZATION LISTING.
CREATE ORGANIZATION LISTING IF NOT EXISTS M360_MEMBER_360
  SHARE M360_MEMBER_360_PRODUCT AS
$$
title: "Member 360 - AI-ready multimodal data product"
description: |
  Mastered member spine with governed domains (Iceberg), multimodal AI context (calls, documents, video),
  semantic views for care management, UM and Stars, and a quality scorecard. This listing shares de-identified
  cohort data, the contract and the scorecard. Request access to the full governed views through the Member Data Office.
organization_targets:
  access:
    - all_internal_accounts: true
# Same-region accounts only (set to your region). For other regions add auto_fulfillment (replication costs apply).
locations:
  access_regions:
    - name: "PUBLIC.AWS_US_WEST_2"
support_contact: "member-data-office@example.com"
approver_contact: "member-data-office@example.com"
$$
PUBLISH = FALSE;
-- Publish when ready:  ALTER LISTING M360_MEMBER_360 PUBLISH;
