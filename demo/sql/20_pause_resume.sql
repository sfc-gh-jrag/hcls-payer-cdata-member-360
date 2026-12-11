-- 20 Pause and resume: run the demo for storage cost only between sessions.
-- PAUSE suspends every dynamic table (their 1-minute target lag would otherwise keep waking M360_ELT_WH),
-- the Member 360 app and every M360_* warehouse. RESUME brings them back. Keep pauses under 1 day: incremental
-- dynamic tables can't resume after their base tables' Time Travel retention (default 1 day); re-run
-- install.sh if that happens.

CREATE OR REPLACE PROCEDURE MEMBER_360.ADMIN.PAUSE()
RETURNS STRING
LANGUAGE SQL
EXECUTE AS CALLER
AS
$$
DECLARE
  n INTEGER DEFAULT 0;
  c1 CURSOR FOR SELECT "database_name" || '.' || "schema_name" || '.' || "name" FQN
    FROM TABLE(RESULT_SCAN(LAST_QUERY_ID())) WHERE "scheduling_state" <> 'SUSPENDED';
  c2 CURSOR FOR SELECT VALUE::STRING WH
    FROM TABLE(FLATTEN(INPUT => ARRAY_CONSTRUCT('M360_INTERACTIVE_WH', 'M360_APP_WH', 'M360_AI_WH', 'M360_LIVE_WH', 'M360_ELT_WH')));
BEGIN
  SHOW DYNAMIC TABLES IN DATABASE MEMBER_360;
  FOR r IN c1 DO
    BEGIN
      EXECUTE IMMEDIATE 'ALTER DYNAMIC TABLE ' || r.FQN || ' SUSPEND';
      n := n + 1;
    EXCEPTION WHEN OTHER THEN NULL;  -- already suspended through an upstream table
    END;
  END FOR;
  BEGIN
    ALTER APPLICATION SERVICE IF EXISTS MEMBER_360.APP.MEMBER360_APP SUSPEND;
  EXCEPTION WHEN OTHER THEN NULL;
  END;
  -- Suspend each warehouse on its own: one that is already suspended raises, and must not skip the rest
  FOR w IN c2 DO
    BEGIN
      EXECUTE IMMEDIATE 'ALTER WAREHOUSE IF EXISTS ' || w.WH || ' SUSPEND';
    EXCEPTION WHEN OTHER THEN NULL;  -- already suspended
    END;
  END FOR;
  RETURN 'Paused: ' || n || ' dynamic tables suspended, app and warehouses suspended. Run CALL MEMBER_360.ADMIN.RESUME() within 1 day.';
EXCEPTION WHEN OTHER THEN
  RETURN 'Paused with notes: ' || SQLERRM;
END;
$$;

CREATE OR REPLACE PROCEDURE MEMBER_360.ADMIN.RESUME()
RETURNS STRING
LANGUAGE SQL
EXECUTE AS CALLER
AS
$$
DECLARE
  n INTEGER DEFAULT 0;
  pass INTEGER DEFAULT 0;
  c1 CURSOR FOR SELECT "database_name" || '.' || "schema_name" || '.' || "name" FQN
    FROM TABLE(RESULT_SCAN(LAST_QUERY_ID())) WHERE "scheduling_state" = 'SUSPENDED';
BEGIN
  -- Upstream tables must resume before downstream ones; repeat until nothing is left suspended
  WHILE (pass < 4) DO
    SHOW DYNAMIC TABLES IN DATABASE MEMBER_360;
    FOR r IN c1 DO
      BEGIN
        EXECUTE IMMEDIATE 'ALTER DYNAMIC TABLE ' || r.FQN || ' RESUME';
        n := n + 1;
      EXCEPTION WHEN OTHER THEN NULL;  -- upstream still suspended; picked up on the next pass
      END;
    END FOR;
    pass := pass + 1;
  END WHILE;
  BEGIN
    ALTER APPLICATION SERVICE IF EXISTS MEMBER_360.APP.MEMBER360_APP RESUME;
  EXCEPTION WHEN OTHER THEN NULL;
  END;
  RETURN 'Resumed ' || n || ' dynamic tables and the app. Warehouses resume on demand; ALTER WAREHOUSE M360_INTERACTIVE_WH RESUME about 10 minutes before a demo.';
END;
$$;
