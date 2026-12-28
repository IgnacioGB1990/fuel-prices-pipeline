-- =====================================================================
-- 05_web_export.sql
-- Snowflake writes the web app's JSON documents to S3:
--   GOLD.WEB_STATIONS_JSON  -> s3://igb-fuel-prices-web/data/stations.json.gz
--   GOLD.WEB_METADATA_JSON  -> s3://igb-fuel-prices-web/data/metadata.json.gz
-- Gzipped on purpose: S3 serves Snowflake's files as binary/octet-stream, which
-- CloudFront does not compress, so the app downloads .gz and unzips it itself
-- (fetchJson in app/src/App.jsx). ~0.5 MB per visit instead of ~3.8 MB.
-- The two tables are dbt models (models/gold/web/): run dbt build first.
--
-- Reuses the S3 integration and IAM role from 00_account_setup.sql, so the
-- IAM trust policy does not change. AWS side: the role needs the extra
-- policy in aws/iam/snowflake-web-export-policy.json.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Allow the integration to reach the web bucket (ACCOUNTADMIN)
--    SET replaces the whole list: keep the raw/ prefix in it.
-- ---------------------------------------------------------------------
USE ROLE ACCOUNTADMIN;

ALTER STORAGE INTEGRATION S3_FUEL_PRICES_INT SET
  STORAGE_ALLOWED_LOCATIONS = (
    's3://igb-fuel-prices-datalake/raw/',     -- read: raw files from the Lambda
    's3://igb-fuel-prices-web/data/'          -- write: JSON documents for the web app
  )
  COMMENT = 'Read raw/ in the data lake; write data/ in the web bucket';

-- ---------------------------------------------------------------------
-- 2. Stage, file format and export procedure in GOLD (TRANSFORMER)
-- ---------------------------------------------------------------------
USE ROLE TRANSFORMER;
USE WAREHOUSE FUEL_PRICES_WH;
USE DATABASE FUEL_PRICES;
USE SCHEMA GOLD;

CREATE OR REPLACE FILE FORMAT FF_JSON_WEB
  TYPE = JSON
  COMPRESSION = GZIP                     -- the app unzips it in the browser (DecompressionStream)
  COMMENT = 'Gzipped JSON for the web app documents';

CREATE OR REPLACE STAGE S3_WEB_STAGE
  URL = 's3://igb-fuel-prices-web/data/'
  STORAGE_INTEGRATION = S3_FUEL_PRICES_INT
  FILE_FORMAT = FF_JSON_WEB
  COMMENT = 'Web bucket: the JSON files the public app downloads';

-- Writes both documents. SINGLE = TRUE: one file with exactly this name.
-- OVERWRITE = TRUE: replaces yesterday's file in place.
CREATE OR REPLACE PROCEDURE EXPORT_WEB_JSON()
  RETURNS VARCHAR
  LANGUAGE SQL
  COMMENT = 'Writes GOLD.WEB_*_JSON to s3://igb-fuel-prices-web/data/ for the web app'
  EXECUTE AS OWNER                       -- COMMENT must come before EXECUTE AS
AS
$$
BEGIN
  COPY INTO @FUEL_PRICES.GOLD.S3_WEB_STAGE/stations.json.gz
    FROM (SELECT doc FROM FUEL_PRICES.GOLD.WEB_STATIONS_JSON)
    FILE_FORMAT = (FORMAT_NAME = 'FUEL_PRICES.GOLD.FF_JSON_WEB')
    SINGLE = TRUE
    OVERWRITE = TRUE
    MAX_FILE_SIZE = 104857600;           -- 100 MB ceiling (today ~0.5 MB gzipped)

  COPY INTO @FUEL_PRICES.GOLD.S3_WEB_STAGE/metadata.json.gz
    FROM (SELECT doc FROM FUEL_PRICES.GOLD.WEB_METADATA_JSON)
    FILE_FORMAT = (FORMAT_NAME = 'FUEL_PRICES.GOLD.FF_JSON_WEB')
    SINGLE = TRUE
    OVERWRITE = TRUE;

  RETURN 'Exported stations.json.gz and metadata.json.gz to s3://igb-fuel-prices-web/data/';
END;
$$;

-- ---------------------------------------------------------------------
-- 3. CHECKPOINT: run it once by hand and look at the files
-- ---------------------------------------------------------------------
CALL EXPORT_WEB_JSON();

LIST @S3_WEB_STAGE;                      -- expect stations.json.gz (~0.5 MB) and metadata.json.gz

-- First station and the metadata, read back from S3
SELECT $1[0] AS first_station FROM @S3_WEB_STAGE/stations.json.gz;
SELECT $1:latest_date AS latest_date, $1:stations AS stations FROM @S3_WEB_STAGE/metadata.json.gz;

-- The daily task comes later: it will run this procedure AFTER dbt
-- (step 1 of the automation, dbt Projects on Snowflake).
