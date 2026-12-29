-- =====================================================================
-- 06_orchestration.sql
-- Runs the whole pipeline every day inside Snowflake, with no computer:
--
--   LOAD_GEOPORTAL_STATION_PRICES  10:30 Europe/Madrid  (root, scheduled)
--     └─ FETCH_REPO                 pulls the latest code from GitHub
--         └─ DEPLOY_DBT             refreshes the dbt project with that code
--             └─ BUILD_DBT          dbt build: silver + gold + web, with tests
--                 └─ EXPORT_WEB     writes data/*.json.gz to S3 for the web
--
-- Each task starts only when the previous one succeeds. If a dbt test
-- fails, EXPORT_WEB does not run and the web keeps yesterday's data.
--
-- All tasks of a graph must live in the same schema as the dbt project,
-- so this script moves the daily load from BRONZE (04_tasks.sql) to the
-- new ORCHESTRATION schema.
--
-- The GitHub repo is public: Snowflake reads it without any token.
-- dbt runs on Snowflake's managed dbt Core 1.12.3 with
-- dbt/dbt_projects_profiles.yml (no secrets).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Allow Snowflake to read your GitHub repos (ACCOUNTADMIN, once)
-- ---------------------------------------------------------------------
USE ROLE ACCOUNTADMIN;

CREATE OR REPLACE API INTEGRATION GITHUB_IGNACIOGB1990_INT
  API_PROVIDER = git_https_api
  API_ALLOWED_PREFIXES = ('https://github.com/IgnacioGB1990/')
  ENABLED = TRUE
  COMMENT = 'Read-only access to public GitHub repos of IgnacioGB1990 (no secret)';

GRANT USAGE ON INTEGRATION GITHUB_IGNACIOGB1990_INT TO ROLE TRANSFORMER;

-- ---------------------------------------------------------------------
-- 2. Git repository and dbt project (TRANSFORMER)
-- ---------------------------------------------------------------------
USE ROLE TRANSFORMER;
USE WAREHOUSE FUEL_PRICES_WH;
USE DATABASE FUEL_PRICES;

CREATE SCHEMA IF NOT EXISTS ORCHESTRATION
  COMMENT = 'Git repository, dbt project and the daily task graph';
USE SCHEMA ORCHESTRATION;

CREATE OR REPLACE GIT REPOSITORY FUEL_PRICES_REPO
  API_INTEGRATION = GITHUB_IGNACIOGB1990_INT
  ORIGIN = 'https://github.com/IgnacioGB1990/fuel-prices-pipeline.git'
  COMMENT = 'Clone of github.com/IgnacioGB1990/fuel-prices-pipeline';

-- CHECKPOINT: expect dbt_project.yml, dbt_projects_profiles.yml, models/ ...
LS @FUEL_PRICES_REPO/branches/main/dbt/ PATTERN = '.*\\.yml';

CREATE OR REPLACE DBT PROJECT FUEL_PRICES_DBT
  FROM '@FUEL_PRICES.ORCHESTRATION.FUEL_PRICES_REPO/branches/main/dbt'
  DBT_VERSION = '1.12.3'
  DEFAULT_TARGET = 'prod'
  COMMENT = 'dbt project of fuel-prices-pipeline (silver, gold, web)';

-- CHECKPOINT: full build by hand, inside Snowflake (~1-3 min).
-- Expect a result row with SUCCESS and the same PASS count as locally.
EXECUTE DBT PROJECT FUEL_PRICES_DBT ARGS = 'build';

-- ---------------------------------------------------------------------
-- 3. Daily task graph (TRANSFORMER)
-- ---------------------------------------------------------------------

-- Root: same COPY INTO as 04_tasks.sql, now in ORCHESTRATION
CREATE OR REPLACE TASK LOAD_GEOPORTAL_STATION_PRICES
  WAREHOUSE = FUEL_PRICES_WH
  SCHEDULE = 'USING CRON 30 10 * * * Europe/Madrid'
  COMMENT = 'Daily root task: loads new Geoportal JSON files from S3 into BRONZE'
AS
  COPY INTO FUEL_PRICES.BRONZE.GEOPORTAL_STATION_PRICES (raw, _source_file, _file_row_number)
    FROM (
      SELECT $1, METADATA$FILENAME, METADATA$FILE_ROW_NUMBER
      FROM @FUEL_PRICES.BRONZE.S3_RAW_STAGE/geoportal/station_prices/
    )
    FILE_FORMAT = (FORMAT_NAME = 'FUEL_PRICES.BRONZE.FF_JSON')
    PATTERN = '.*\\.json';

CREATE OR REPLACE TASK FETCH_REPO
  WAREHOUSE = FUEL_PRICES_WH
  COMMENT = 'Pulls the latest commit of main from GitHub'
  AFTER LOAD_GEOPORTAL_STATION_PRICES
AS
  ALTER GIT REPOSITORY FUEL_PRICES.ORCHESTRATION.FUEL_PRICES_REPO FETCH;

CREATE OR REPLACE TASK DEPLOY_DBT
  WAREHOUSE = FUEL_PRICES_WH
  COMMENT = 'Refreshes the dbt project with the code just fetched'
  AFTER FETCH_REPO
AS
  ALTER DBT PROJECT FUEL_PRICES.ORCHESTRATION.FUEL_PRICES_DBT
    DEPLOY FROM '@FUEL_PRICES.ORCHESTRATION.FUEL_PRICES_REPO/branches/main/dbt';

CREATE OR REPLACE TASK BUILD_DBT
  WAREHOUSE = FUEL_PRICES_WH
  COMMENT = 'dbt build: silver, gold and web documents, with all tests'
  AFTER DEPLOY_DBT
AS
  EXECUTE DBT PROJECT FUEL_PRICES.ORCHESTRATION.FUEL_PRICES_DBT ARGS = 'build';

CREATE OR REPLACE TASK EXPORT_WEB
  WAREHOUSE = FUEL_PRICES_WH
  COMMENT = 'Writes data/stations.json.gz and data/metadata.json.gz to S3'
  AFTER BUILD_DBT
AS
  CALL FUEL_PRICES.GOLD.EXPORT_WEB_JSON();

-- Tasks are created suspended. Resume children first, root last.
ALTER TASK EXPORT_WEB RESUME;
ALTER TASK BUILD_DBT RESUME;
ALTER TASK DEPLOY_DBT RESUME;
ALTER TASK FETCH_REPO RESUME;
ALTER TASK LOAD_GEOPORTAL_STATION_PRICES RESUME;

-- The old load task in BRONZE is replaced by the root above.
-- (Recreate it from 04_tasks.sql if you ever need it back.)
ALTER TASK IF EXISTS FUEL_PRICES.BRONZE.LOAD_GEOPORTAL_STATION_PRICES SUSPEND;
DROP TASK IF EXISTS FUEL_PRICES.BRONZE.LOAD_GEOPORTAL_STATION_PRICES;

-- ---------------------------------------------------------------------
-- 4. CHECKPOINT: run the whole graph now instead of waiting for 10:30
-- ---------------------------------------------------------------------
EXECUTE TASK LOAD_GEOPORTAL_STATION_PRICES;

-- Wait ~3-5 minutes, then: every task must show SUCCEEDED
SELECT name, state, scheduled_time, completed_time, error_message
FROM TABLE(FUEL_PRICES.INFORMATION_SCHEMA.TASK_HISTORY(
    SCHEDULED_TIME_RANGE_START => DATEADD('hour', -1, CURRENT_TIMESTAMP())
))
WHERE database_name = 'FUEL_PRICES' AND schema_name = 'ORCHESTRATION'
ORDER BY scheduled_time DESC, name;

-- Graph and state: all five must be "started"
SHOW TASKS IN SCHEMA FUEL_PRICES.ORCHESTRATION;

-- Dates per layer: bronze, gold and web must match
SELECT 'bronze' AS layer, MAX(_loaded_at)::DATE AS latest FROM FUEL_PRICES.BRONZE.GEOPORTAL_STATION_PRICES
UNION ALL
SELECT 'gold', MAX(date) FROM FUEL_PRICES.GOLD.FACT_FUEL_PRICES_DAILY
UNION ALL
SELECT 'web', TO_DATE(doc:latest_date::STRING) FROM FUEL_PRICES.GOLD.WEB_METADATA_JSON;
