-- =====================================================================
-- 00_account_setup.sql
-- Account-level objects: roles, warehouse, cost control, S3 integration.
-- Run as ACCOUNTADMIN, once.
-- =====================================================================
USE ROLE ACCOUNTADMIN;

-- ---------------------------------------------------------------------
-- Roles
--   TRANSFORMER : owns FUEL_PRICES, loads raw data and runs dbt
--   REPORTER    : read-only access to GOLD (for the app / BI)
-- ---------------------------------------------------------------------
CREATE ROLE IF NOT EXISTS TRANSFORMER COMMENT = 'Owns FUEL_PRICES: loads raw data and runs dbt';
CREATE ROLE IF NOT EXISTS REPORTER    COMMENT = 'Read-only access to FUEL_PRICES.GOLD';

GRANT ROLE TRANSFORMER TO ROLE SYSADMIN;     -- admins can always see project objects
GRANT ROLE REPORTER    TO ROLE SYSADMIN;

GRANT ROLE TRANSFORMER TO USER "igarciabarrerog";
GRANT ROLE REPORTER    TO USER "igarciabarrerog";

-- TRANSFORMER creates the database itself, so it owns everything inside it
GRANT CREATE DATABASE ON ACCOUNT TO ROLE TRANSFORMER;
GRANT EXECUTE TASK    ON ACCOUNT TO ROLE TRANSFORMER;

-- ---------------------------------------------------------------------
-- Warehouse (X-Small, suspends after 60 s, 10 min query timeout)
-- ---------------------------------------------------------------------
CREATE WAREHOUSE IF NOT EXISTS FUEL_PRICES_WH
  WAREHOUSE_SIZE = 'XSMALL'
  AUTO_SUSPEND = 60
  AUTO_RESUME = TRUE
  INITIALLY_SUSPENDED = TRUE
  STATEMENT_TIMEOUT_IN_SECONDS = 600
  COMMENT = 'Compute for the fuel prices pipeline (loads + dbt)';

GRANT USAGE, OPERATE ON WAREHOUSE FUEL_PRICES_WH TO ROLE TRANSFORMER;
GRANT USAGE          ON WAREHOUSE FUEL_PRICES_WH TO ROLE REPORTER;

-- ---------------------------------------------------------------------
-- Cost control: max 10 credits/month on this warehouse
-- ---------------------------------------------------------------------
CREATE RESOURCE MONITOR IF NOT EXISTS FUEL_PRICES_MONITOR
  WITH CREDIT_QUOTA = 10
  FREQUENCY = MONTHLY
  START_TIMESTAMP = IMMEDIATELY
  TRIGGERS
    ON 75 PERCENT DO NOTIFY
    ON 100 PERCENT DO SUSPEND;

ALTER WAREHOUSE FUEL_PRICES_WH SET RESOURCE_MONITOR = FUEL_PRICES_MONITOR;

ALTER USER "igarciabarrerog" SET
  DEFAULT_ROLE = TRANSFORMER
  DEFAULT_WAREHOUSE = FUEL_PRICES_WH;

-- ---------------------------------------------------------------------
-- S3 access through an IAM role (no access keys stored in Snowflake)
-- Replace 123456789012 with your 12-digit AWS account ID.
-- ---------------------------------------------------------------------
CREATE STORAGE INTEGRATION IF NOT EXISTS S3_FUEL_PRICES_INT
  TYPE = EXTERNAL_STAGE
  STORAGE_PROVIDER = 'S3'
  ENABLED = TRUE
  STORAGE_AWS_ROLE_ARN = 'arn:aws:iam::123456789012:role/snowflake-fuel-prices-role'
  STORAGE_ALLOWED_LOCATIONS = ('s3://igb-fuel-prices-datalake/raw/')
  COMMENT = 'Read access to the raw/ prefix of the fuel prices data lake';

GRANT USAGE ON INTEGRATION S3_FUEL_PRICES_INT TO ROLE TRANSFORMER;

-- Copy STORAGE_AWS_IAM_USER_ARN and STORAGE_AWS_EXTERNAL_ID from the
-- result below: they go into the IAM role trust policy in AWS.
DESC INTEGRATION S3_FUEL_PRICES_INT;