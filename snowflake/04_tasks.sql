-- =====================================================================
-- 04_tasks.sql
-- Daily load of new Geoportal JSON files from S3 into BRONZE.
-- Runs in Snowflake's cloud: no local computer needed.
--
-- Schedule: 10:30 Europe/Madrid, after the Lambda (07:00 UTC, ~4-9 min).
-- COPY INTO only loads files not loaded before, so each run picks up
-- just the new day's file (and any file uploaded late).
--
-- Reference CSVs (DGT, provincial consumption) change rarely: load them
-- manually with 03_initial_load.sql when a new file is uploaded to S3.
-- =====================================================================
USE ROLE TRANSFORMER;
USE WAREHOUSE FUEL_PRICES_WH;
USE DATABASE FUEL_PRICES;
USE SCHEMA BRONZE;

-- ---------------------------------------------------------------------
-- Task: load new daily JSON files
-- ---------------------------------------------------------------------
CREATE OR REPLACE TASK LOAD_GEOPORTAL_STATION_PRICES
  WAREHOUSE = FUEL_PRICES_WH
  SCHEDULE = 'USING CRON 30 10 * * * Europe/Madrid'
  COMMENT = 'Daily: loads new Geoportal JSON files from S3 into BRONZE.GEOPORTAL_STATION_PRICES'
AS
  COPY INTO FUEL_PRICES.BRONZE.GEOPORTAL_STATION_PRICES (raw, _source_file, _file_row_number)
    FROM (
      SELECT $1, METADATA$FILENAME, METADATA$FILE_ROW_NUMBER
      FROM @FUEL_PRICES.BRONZE.S3_RAW_STAGE/geoportal/station_prices/
    )
    FILE_FORMAT = (FORMAT_NAME = 'FUEL_PRICES.BRONZE.FF_JSON')
    PATTERN = '.*\\.json';

-- Tasks are created suspended: start it
ALTER TASK LOAD_GEOPORTAL_STATION_PRICES RESUME;

-- ---------------------------------------------------------------------
-- Test it now instead of waiting until tomorrow (runs once, immediately).
-- Expect SUCCEEDED; it loads nothing new if 03 already loaded every file.
-- ---------------------------------------------------------------------
EXECUTE TASK LOAD_GEOPORTAL_STATION_PRICES;

-- ---------------------------------------------------------------------
-- Monitoring (run these any time)
-- ---------------------------------------------------------------------

-- Task definition and state: "state" must be "started"
SHOW TASKS IN SCHEMA FUEL_PRICES.BRONZE;

-- Last runs: wait ~1 minute after EXECUTE TASK, then run this
SELECT name, state, scheduled_time, completed_time, error_message
FROM TABLE(FUEL_PRICES.INFORMATION_SCHEMA.TASK_HISTORY(
    TASK_NAME => 'LOAD_GEOPORTAL_STATION_PRICES',
    RESULT_LIMIT => 10
))
ORDER BY scheduled_time DESC;

-- Files loaded into the table in the last 7 days
SELECT file_name, last_load_time, row_count, status, first_error_message
FROM TABLE(FUEL_PRICES.INFORMATION_SCHEMA.COPY_HISTORY(
    TABLE_NAME => 'FUEL_PRICES.BRONZE.GEOPORTAL_STATION_PRICES',
    START_TIME => DATEADD('day', -7, CURRENT_TIMESTAMP())
))
ORDER BY last_load_time DESC;