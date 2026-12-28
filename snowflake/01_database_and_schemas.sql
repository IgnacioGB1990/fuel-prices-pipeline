-- =====================================================================
-- 01_database_and_schemas.sql
-- Database and medallion schemas, owned by TRANSFORMER.
-- =====================================================================
USE ROLE TRANSFORMER;
USE WAREHOUSE FUEL_PRICES_WH;

CREATE DATABASE IF NOT EXISTS FUEL_PRICES
  COMMENT = 'Spanish gas station fuel prices: raw data, cleaned entities and marts';

USE DATABASE FUEL_PRICES;

CREATE SCHEMA IF NOT EXISTS BRONZE
  COMMENT = 'Raw data loaded from S3 with COPY INTO. Never modified. Also holds stages, file formats and load tasks.';
CREATE SCHEMA IF NOT EXISTS SILVER
  COMMENT = 'Cleaned, typed and deduplicated entities. Built by dbt.';
CREATE SCHEMA IF NOT EXISTS GOLD
  COMMENT = 'Consumption-ready dimensions, facts and aggregates. Built by dbt.';

DROP SCHEMA IF EXISTS PUBLIC;   -- not used

-- ---------------------------------------------------------------------
-- REPORTER: read-only on GOLD, including tables dbt creates in the future
-- ---------------------------------------------------------------------
USE ROLE SECURITYADMIN;

GRANT USAGE  ON DATABASE FUEL_PRICES      TO ROLE REPORTER;
GRANT USAGE  ON SCHEMA   FUEL_PRICES.GOLD TO ROLE REPORTER;
GRANT SELECT ON FUTURE TABLES IN SCHEMA FUEL_PRICES.GOLD TO ROLE REPORTER;
GRANT SELECT ON FUTURE VIEWS  IN SCHEMA FUEL_PRICES.GOLD TO ROLE REPORTER;

SHOW SCHEMAS IN DATABASE FUEL_PRICES;   -- owner should be TRANSFORMER for BRONZE, SILVER and GOLD