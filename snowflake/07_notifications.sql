-- =====================================================================
-- 07_notifications.sql
-- Email alert when the daily pipeline has a problem.
--
-- A finalizer task runs at the end of every run of the task graph
-- (06_orchestration.sql), whether the run succeeded or failed, and sends
-- an email only when:
--   - any task of that run FAILED (or was cancelled), or
--   - every task succeeded but the web still shows an old date
--     (for example the Lambda did not upload today's file).
-- On a normal day you get no email.
--
-- Email can only go to an address verified on a user of this Snowflake
-- account (Snowsight > your profile > Email > Verify).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Email integration (ACCOUNTADMIN, once)
--    Replace the address with the verified email of your Snowflake user.
-- ---------------------------------------------------------------------
USE ROLE ACCOUNTADMIN;

-- Check the email of your user and that it is verified in your profile
DESC USER "igarciabarrerog";

CREATE OR REPLACE NOTIFICATION INTEGRATION FUEL_PRICES_EMAIL_INT
  TYPE = EMAIL
  ENABLED = TRUE
  ALLOWED_RECIPIENTS = ('tu-email-verificado@ejemplo.com')
  COMMENT = 'Alerts of the fuel-prices daily pipeline';

GRANT USAGE ON INTEGRATION FUEL_PRICES_EMAIL_INT TO ROLE TRANSFORMER;

-- ---------------------------------------------------------------------
-- 2. Procedure that checks the run and sends the email (TRANSFORMER)
-- ---------------------------------------------------------------------
USE ROLE TRANSFORMER;
USE WAREHOUSE FUEL_PRICES_WH;
USE DATABASE FUEL_PRICES;
USE SCHEMA ORCHESTRATION;

CREATE OR REPLACE PROCEDURE NOTIFY_PIPELINE_RESULT(SEND_ALWAYS BOOLEAN DEFAULT FALSE)
  RETURNS VARCHAR
  LANGUAGE SQL
  COMMENT = 'Emails a summary if the last task graph run failed or the web data is not from today'
  EXECUTE AS OWNER
AS
$$
DECLARE
  recipient  VARCHAR DEFAULT 'tu-email-verificado@ejemplo.com';
  run_group  VARCHAR;
  failures   VARCHAR;
  web_date   DATE;
  today      DATE;
  subject    VARCHAR;
  body       VARCHAR;
BEGIN
  -- Run of the graph to check: the latest run of the root task.
  -- Inside the finalizer that is the run that just ended; called by hand,
  -- the last one. (SYSTEM$TASK_RUNTIME_INFO is not used: it fails outside a task.)
  SELECT graph_run_group_id INTO :run_group
  FROM TABLE(FUEL_PRICES.INFORMATION_SCHEMA.TASK_HISTORY(
      SCHEDULED_TIME_RANGE_START => DATEADD('day', -2, CURRENT_TIMESTAMP()),
      TASK_NAME => 'LOAD_GEOPORTAL_STATION_PRICES'))
  WHERE state NOT IN ('SCHEDULED', 'EXECUTING')
  ORDER BY scheduled_time DESC
  LIMIT 1;

  -- Tasks of that run that did not succeed.
  -- LISTAGG over no rows returns '' (not NULL): NULLIF turns that into NULL.
  SELECT NULLIF(LISTAGG(name || ' -> ' || state || COALESCE(': ' || error_message, ''), '\n')
           WITHIN GROUP (ORDER BY scheduled_time), '')
    INTO :failures
  FROM TABLE(FUEL_PRICES.INFORMATION_SCHEMA.TASK_HISTORY(
      SCHEDULED_TIME_RANGE_START => DATEADD('day', -2, CURRENT_TIMESTAMP())))
  WHERE graph_run_group_id = :run_group
    AND database_name = 'FUEL_PRICES'
    AND schema_name = 'ORCHESTRATION'
    AND state IN ('FAILED', 'CANCELLED', 'FAILED_AND_AUTO_SUSPENDED');

  -- Date the web is showing, against today in Madrid
  SELECT TO_DATE(doc:latest_date::STRING) INTO :web_date FROM FUEL_PRICES.GOLD.WEB_METADATA_JSON;
  today := CONVERT_TIMEZONE('Europe/Madrid', CURRENT_TIMESTAMP())::DATE;

  IF (failures IS NULL AND web_date >= today AND NOT SEND_ALWAYS) THEN
    RETURN 'OK: no failures, web data from ' || web_date || '. No email sent.';
  END IF;

  subject := CASE
    WHEN failures IS NOT NULL THEN '[gasolineras] Pipeline FAILED ' || today
    WHEN web_date < today      THEN '[gasolineras] No new data today (web at ' || web_date || ')'
    ELSE                            '[gasolineras] Pipeline OK ' || today || ' (test email)'
  END;

  body := 'Run: ' || COALESCE(run_group, 'unknown') || '\n'
       || 'Web data date: ' || COALESCE(TO_VARCHAR(web_date), 'unknown') || ' (today: ' || today || ')\n\n'
       || 'Failed tasks:\n' || COALESCE(failures, 'none') || '\n\n'
       || 'If no task failed but the date is old, check the Lambda (daily-web-scraper-gas-stations, eu-west-3) '
       || 'and the files in s3://igb-fuel-prices-datalake/raw/geoportal/station_prices/.\n'
       || 'Task history: Snowsight > Data > FUEL_PRICES > ORCHESTRATION > Tasks.';

  CALL SYSTEM$SEND_EMAIL('FUEL_PRICES_EMAIL_INT', :recipient, :subject, :body);
  RETURN 'Email sent: ' || subject;
END;
$$;

-- CHECKPOINT: send a test email now (you should get "Pipeline OK ... (test email)")
CALL NOTIFY_PIPELINE_RESULT(TRUE);

-- Normal check (no email if everything is fine)
CALL NOTIFY_PIPELINE_RESULT();

-- ---------------------------------------------------------------------
-- 3. Finalizer task: runs after every run of the graph, success or failure
--    A graph must be suspended to add a task to it.
-- ---------------------------------------------------------------------
ALTER TASK LOAD_GEOPORTAL_STATION_PRICES SUSPEND;

CREATE OR REPLACE TASK NOTIFY_ON_PROBLEMS
  WAREHOUSE = FUEL_PRICES_WH
  FINALIZE = LOAD_GEOPORTAL_STATION_PRICES
  COMMENT = 'Finalizer: emails if the daily run failed or produced no new data'
AS
  CALL FUEL_PRICES.ORCHESTRATION.NOTIFY_PIPELINE_RESULT();

ALTER TASK NOTIFY_ON_PROBLEMS RESUME;
ALTER TASK LOAD_GEOPORTAL_STATION_PRICES RESUME;

-- All six tasks must be "started"
SHOW TASKS IN SCHEMA FUEL_PRICES.ORCHESTRATION;
