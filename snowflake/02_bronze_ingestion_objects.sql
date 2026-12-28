-- =====================================================================
-- 02_bronze_ingestion_objects.sql
-- File formats, the S3 stage and the raw tables in BRONZE.
-- Every raw table = source columns (all VARCHAR, as in the file)
-- + load metadata (_source_file, _file_row_number, _loaded_at).
-- =====================================================================
USE ROLE TRANSFORMER;
USE WAREHOUSE FUEL_PRICES_WH;
USE DATABASE FUEL_PRICES;
USE SCHEMA BRONZE;

-- ---------------------------------------------------------------------
-- File formats
-- ---------------------------------------------------------------------
CREATE OR REPLACE FILE FORMAT FF_JSON
  TYPE = JSON
  STRIP_OUTER_ARRAY = TRUE                 -- each element of [ ... ] becomes a row
  COMMENT = 'JSON files whose top level is an array of records';

CREATE OR REPLACE FILE FORMAT FF_CSV_SEMICOLON
  TYPE = CSV
  FIELD_DELIMITER = ';'
  SKIP_HEADER = 1
  FIELD_OPTIONALLY_ENCLOSED_BY = '"'
  TRIM_SPACE = TRUE
  EMPTY_FIELD_AS_NULL = TRUE
  ERROR_ON_COLUMN_COUNT_MISMATCH = FALSE   -- lines end with trailing empty fields
  COMMENT = 'CSV with ; delimiter and header row (provincial consumption)';

CREATE OR REPLACE FILE FORMAT FF_CSV_COMMA
  TYPE = CSV
  FIELD_DELIMITER = ','
  SKIP_HEADER = 1
  FIELD_OPTIONALLY_ENCLOSED_BY = '"'       -- names like "Coruña, A" contain commas
  TRIM_SPACE = TRUE
  EMPTY_FIELD_AS_NULL = TRUE
  ERROR_ON_COLUMN_COUNT_MISMATCH = TRUE    -- strict: every row must have all columns
  COMMENT = 'CSV with , delimiter and header row (DGT municipal data)';

-- ---------------------------------------------------------------------
-- One stage for the whole raw/ prefix; each dataset is a sub-path
-- ---------------------------------------------------------------------
CREATE OR REPLACE STAGE S3_RAW_STAGE
  URL = 's3://igb-fuel-prices-datalake/raw/'
  STORAGE_INTEGRATION = S3_FUEL_PRICES_INT
  COMMENT = 'Raw landing zone in S3: raw/<source>/<dataset>/';

-- CHECKPOINT: must list your files.
-- An access error here means the IAM role / trust policy needs fixing.
LIST @S3_RAW_STAGE;

-- ---------------------------------------------------------------------
-- 1. Geoportal daily prices (JSON)
--    One JSON record per station, stored as VARIANT so new API fields
--    never break the load.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS GEOPORTAL_STATION_PRICES (
    raw               VARIANT       COMMENT 'Full station record as returned by the scraper',
    _source_file      VARCHAR       COMMENT 'S3 file the row was loaded from',
    _file_row_number  NUMBER        COMMENT 'Row position inside the source file',
    _loaded_at        TIMESTAMP_TZ  DEFAULT CURRENT_TIMESTAMP() COMMENT 'When the row was loaded'
)
COMMENT = 'Raw daily fuel prices per station (Geoportal). Source: raw/geoportal/station_prices/';

-- ---------------------------------------------------------------------
-- 2. Provincial petroleum consumption (CSV, ; delimiter)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS PROVINCIAL_PETROLEUM_CONSUMPTION (
    fecha             VARCHAR       COMMENT 'Month, YYYY-MM',
    ccaa              VARCHAR       COMMENT 'Autonomous community',
    provincia         VARCHAR       COMMENT 'Province name',
    tipo_producto     VARCHAR       COMMENT 'Product type (GASOLEO A, GLP...)',
    consumo_tm        VARCHAR       COMMENT 'Consumption in tonnes, as text',
    _source_file      VARCHAR       COMMENT 'S3 file the row was loaded from',
    _file_row_number  NUMBER        COMMENT 'Row position inside the source file',
    _loaded_at        TIMESTAMP_TZ  DEFAULT CURRENT_TIMESTAMP() COMMENT 'When the row was loaded'
)
COMMENT = 'Raw provincial petroleum consumption. Source: raw/consumption/provincial_petroleum_consumption/';

-- ---------------------------------------------------------------------
-- 3. DGT municipal data (CSV, , delimiter)
--    57 columns, one row per municipality (8,184 in the 2025 file):
--    population, drivers, vehicle fleet by type, age, propulsion and
--    environmental label. Column order = CSV order.
--    Rows with codigo_ine ending in 000 are "Municipio Sin Especificar"
--    (one per province, no population): handled in silver.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS DGT_MUNICIPAL_DATA (
    -- municipality
    codigo_ine                          VARCHAR COMMENT 'Código INE (5 digits, keep leading zeros)',
    municipio                           VARCHAR COMMENT 'Municipio',
    provincia                           VARCHAR COMMENT 'Provincia',
    comunidad_autonoma                  VARCHAR COMMENT 'Comunidad Autónoma',
    -- population and drivers
    poblacion_total                     VARCHAR COMMENT 'Población Total',
    poblacion_hombres                   VARCHAR COMMENT 'Población Hombres',
    poblacion_mujeres                   VARCHAR COMMENT 'Población Mujeres',
    conductores_hombres                 VARCHAR COMMENT 'Conductores Hombres',
    conductoras_mujeres                 VARCHAR COMMENT 'Conductoras Mujeres',
    censo_conductores                   VARCHAR COMMENT 'Censo Conductores',
    -- vehicle fleet
    parque_ciclomotores                 VARCHAR COMMENT 'Parque Ciclomotores',
    parque_motocicletas                 VARCHAR COMMENT 'Parque Motocicletas',
    parque_turismos                     VARCHAR COMMENT 'Parque Turismos',
    parque_furgonetas                   VARCHAR COMMENT 'Parque Furgonetas',
    parque_camiones                     VARCHAR COMMENT 'Parque Camiones',
    parque_total                        VARCHAR COMMENT 'Parque Total',
    -- vehicles without ITV
    motocicletas_sin_itv_lt25           VARCHAR COMMENT 'Motocicletas sin ITV (<25 años)',
    turismos_sin_itv_lt25               VARCHAR COMMENT 'Turismos sin ITV (<25 años)',
    resto_vehiculos_sin_itv_lt25        VARCHAR COMMENT 'Resto de Vehículos sin ITV (<25 años)',
    -- fleet by age: mopeds
    parque_ciclomotores_lt25            VARCHAR COMMENT 'Parque Ciclomotores (<25 años)',
    parque_ciclomotores_lt15            VARCHAR COMMENT 'Parque Ciclomotores (<15 años)',
    parque_ciclomotores_lt8             VARCHAR COMMENT 'Parque Ciclomotores (<8 años)',
    parque_ciclomotores_lt4             VARCHAR COMMENT 'Parque Ciclomotores (<4 años)',
    -- fleet by age: motorcycles
    parque_motocicletas_lt25            VARCHAR COMMENT 'Parque Motocicletas (<25 años)',
    parque_motocicletas_lt15            VARCHAR COMMENT 'Parque Motocicletas (<15 años)',
    parque_motocicletas_lt8             VARCHAR COMMENT 'Parque Motocicletas (<8 años)',
    parque_motocicletas_lt4             VARCHAR COMMENT 'Parque Motocicletas (<4 años)',
    -- fleet by age: cars
    parque_turismos_lt25                VARCHAR COMMENT 'Parque Turismos (<25 años)',
    parque_turismos_lt15                VARCHAR COMMENT 'Parque Turismos (<15 años)',
    parque_turismos_lt8                 VARCHAR COMMENT 'Parque Turismos (<8 años)',
    parque_turismos_lt4                 VARCHAR COMMENT 'Parque Turismos (<4 años)',
    -- fleet by age: vans
    parque_furgonetas_lt25              VARCHAR COMMENT 'Parque Furgonetas (<25 años)',
    parque_furgonetas_lt15              VARCHAR COMMENT 'Parque Furgonetas (<15 años)',
    parque_furgonetas_lt8               VARCHAR COMMENT 'Parque Furgonetas (<8 años)',
    parque_furgonetas_lt4               VARCHAR COMMENT 'Parque Furgonetas (<4 años)',
    -- fleet by age: trucks
    parque_camiones_lt25                VARCHAR COMMENT 'Parque Camiones (<25 años)',
    parque_camiones_lt15                VARCHAR COMMENT 'Parque Camiones (<15 años)',
    parque_camiones_lt8                 VARCHAR COMMENT 'Parque Camiones (<8 años)',
    parque_camiones_lt4                 VARCHAR COMMENT 'Parque Camiones (<4 años)',
    -- average fleet age (years)
    antiguedad_media_parque_lt25        VARCHAR COMMENT 'Antigüedad Media del Parque (<25 años)',
    antiguedad_media_ciclomotores       VARCHAR COMMENT 'Antigüedad Media de Ciclomotores',
    antiguedad_media_motocicletas       VARCHAR COMMENT 'Antigüedad Media de Motocicletas',
    antiguedad_media_turismos           VARCHAR COMMENT 'Antigüedad Media de Turismos',
    antiguedad_media_furgonetas         VARCHAR COMMENT 'Antigüedad Media de Furgonetas',
    antiguedad_media_camiones           VARCHAR COMMENT 'Antigüedad Media de Camiones',
    -- fleet by propulsion
    gasolina                            VARCHAR COMMENT 'Gasolina',
    diesel                              VARCHAR COMMENT 'Diesel',
    electrificado                       VARCHAR COMMENT 'Electrificado',
    glp                                 VARCHAR COMMENT 'GLP (Gas Licuado del Petroleo)',
    gnl                                 VARCHAR COMMENT 'GNL (Gas Natural Licuado)',
    otros_tipos_propulsion              VARCHAR COMMENT 'Otros Tipos de Propulsión',
    -- fleet by environmental label
    distintivo_b                        VARCHAR COMMENT 'Distintivo B',
    distintivo_c                        VARCHAR COMMENT 'Distintivo C',
    distintivo_eco                      VARCHAR COMMENT 'Distintivo ECO',
    distintivo_0                        VARCHAR COMMENT 'Distintivo 0',
    sin_distintivo                      VARCHAR COMMENT 'Sin Distintivo',
    total_campanas                      VARCHAR COMMENT 'Total Campañas (mostly empty)',
    -- load metadata
    _source_file                        VARCHAR       COMMENT 'S3 file the row was loaded from',
    _file_row_number                    NUMBER        COMMENT 'Row position inside the source file',
    _loaded_at                          TIMESTAMP_TZ  DEFAULT CURRENT_TIMESTAMP() COMMENT 'When the row was loaded'
)
COMMENT = 'Raw DGT municipal data (population, drivers, vehicle fleet). Source: raw/dgt/municipal_data/';

-- ---------------------------------------------------------------------
-- Summary of what this script created
-- ---------------------------------------------------------------------
SHOW FILE FORMATS IN SCHEMA FUEL_PRICES.BRONZE;   -- FF_CSV_COMMA, FF_CSV_SEMICOLON, FF_JSON
SHOW STAGES       IN SCHEMA FUEL_PRICES.BRONZE;   -- S3_RAW_STAGE
SHOW TABLES       IN SCHEMA FUEL_PRICES.BRONZE;   -- 3 tables, all empty (rows = 0)