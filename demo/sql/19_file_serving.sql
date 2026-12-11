-- 19 Serve member files (PDF, audio, video) through the app's own origin.
-- SAR apps set a CSP of default-src 'self', so a browser cannot embed a presigned S3 URL. The app instead
-- reads the bytes with this function under the persona's role (stage READ + row policies still apply to the
-- MEMBER_FILE lookup that precedes it) and streams them same-origin. Files here are small (<1 MB).

CREATE OR REPLACE FUNCTION MEMBER_360.CORE.READ_STAGE_FILE(SCOPED_URL STRING)
RETURNS BINARY
LANGUAGE PYTHON
RUNTIME_VERSION = '3.11'
PACKAGES = ('snowflake-snowpark-python')
HANDLER = 'read'
COMMENT = 'Returns the bytes of a staged member file given a scoped file URL (BUILD_SCOPED_FILE_URL). Used by the Member 360 app file viewer.'
AS
$$
from snowflake.snowpark.files import SnowflakeFile

def read(scoped_url):
    with SnowflakeFile.open(scoped_url, 'rb', require_scoped_url=True) as f:
        return f.read()
$$;

GRANT USAGE ON FUNCTION MEMBER_360.CORE.READ_STAGE_FILE(STRING) TO ROLE M360_CARE_MANAGER;
GRANT USAGE ON FUNCTION MEMBER_360.CORE.READ_STAGE_FILE(STRING) TO ROLE M360_UM_CLINICIAN;
GRANT USAGE ON FUNCTION MEMBER_360.CORE.READ_STAGE_FILE(STRING) TO ROLE M360_QUALITY_ANALYST;
GRANT USAGE ON FUNCTION MEMBER_360.CORE.READ_STAGE_FILE(STRING) TO ROLE M360_MEMBER_SERVICES;
GRANT USAGE ON FUNCTION MEMBER_360.CORE.READ_STAGE_FILE(STRING) TO ROLE M360_DATA_STEWARD;
GRANT USAGE ON FUNCTION MEMBER_360.CORE.READ_STAGE_FILE(STRING) TO ROLE M360_ADMIN;
GRANT CALLER USAGE ON FUNCTION MEMBER_360.CORE.READ_STAGE_FILE(STRING) TO ROLE M360_ADMIN;
