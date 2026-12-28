-- =====================================================================
-- 03_initial_load.sql
-- Loads every file currently in S3 into the BRONZE tables.
-- Safe to re-run: COPY INTO skips files already loaded into each table
-- (Snowflake keeps load history for 64 days).
-- =====================================================================
USE ROLE TRANSFORMER;
USE WAREHOUSE FUEL_PRICES_WH;
USE DATABASE FUEL_PRICES;
USE SCHEMA BRONZE;

-- ---------------------------------------------------------------------
-- 1. Geoportal daily prices (JSON) — one row per station per file
-- ---------------------------------------------------------------------
COPY INTO GEOPORTAL_STATION_PRICES (raw, _source_file, _file_row_number)
  FROM (
    SELECT $1, METADATA$FILENAME, METADATA$FILE_ROW_NUMBER
    FROM @S3_RAW_STAGE/geoportal/station_prices/
  )
  FILE_FORMAT = (FORMAT_NAME = 'FUEL_PRICES.BRONZE.FF_JSON')
  PATTERN = '.*\\.json';

-- ---------------------------------------------------------------------
-- 2. Provincial petroleum consumption (CSV, ; delimiter)
-- ---------------------------------------------------------------------
COPY INTO PROVINCIAL_PETROLEUM_CONSUMPTION
    (fecha, ccaa, provincia, tipo_producto, consumo_tm,
     _source_file, _file_row_number)
  FROM (
    SELECT $1, $2, $3, $4, $5,
           METADATA$FILENAME, METADATA$FILE_ROW_NUMBER
    FROM @S3_RAW_STAGE/consumption/provincial_petroleum_consumption/
  )
  FILE_FORMAT = (FORMAT_NAME = 'FUEL_PRICES.BRONZE.FF_CSV_SEMICOLON')
  PATTERN = '.*\\.csv';

-- ---------------------------------------------------------------------
-- 3. DGT municipal data (CSV, , delimiter) — 57 columns, in file order
-- ---------------------------------------------------------------------
COPY INTO DGT_MUNICIPAL_DATA (
    codigo_ine, municipio, provincia, comunidad_autonoma,
    poblacion_total, poblacion_hombres, poblacion_mujeres,
    conductores_hombres, conductoras_mujeres, censo_conductores,
    parque_ciclomotores, parque_motocicletas, parque_turismos,
    parque_furgonetas, parque_camiones, parque_total,
    motocicletas_sin_itv_lt25, turismos_sin_itv_lt25, resto_vehiculos_sin_itv_lt25,
    parque_ciclomotores_lt25, parque_ciclomotores_lt15, parque_ciclomotores_lt8, parque_ciclomotores_lt4,
    parque_motocicletas_lt25, parque_motocicletas_lt15, parque_motocicletas_lt8, parque_motocicletas_lt4,
    parque_turismos_lt25,     parque_turismos_lt15,     parque_turismos_lt8,     parque_turismos_lt4,
    parque_furgonetas_lt25,   parque_furgonetas_lt15,   parque_furgonetas_lt8,   parque_furgonetas_lt4,
    parque_camiones_lt25,     parque_camiones_lt15,     parque_camiones_lt8,     parque_camiones_lt4,
    antiguedad_media_parque_lt25, antiguedad_media_ciclomotores, antiguedad_media_motocicletas,
    antiguedad_media_turismos, antiguedad_media_furgonetas, antiguedad_media_camiones,
    gasolina, diesel, electrificado, glp, gnl, otros_tipos_propulsion,
    distintivo_b, distintivo_c, distintivo_eco, distintivo_0, sin_distintivo,
    total_campanas,
    _source_file, _file_row_number
)
  FROM (
    SELECT
      $1,  $2,  $3,  $4,
      $5,  $6,  $7,
      $8,  $9,  $10,
      $11, $12, $13,
      $14, $15, $16,
      $17, $18, $19,
      $20, $21, $22, $23,
      $24, $25, $26, $27,
      $28, $29, $30, $31,
      $32, $33, $34, $35,
      $36, $37, $38, $39,
      $40, $41, $42,
      $43, $44, $45,
      $46, $47, $48, $49, $50, $51,
      $52, $53, $54, $55, $56,
      $57,
      METADATA$FILENAME, METADATA$FILE_ROW_NUMBER
    FROM @S3_RAW_STAGE/dgt/municipal_data/
  )
  FILE_FORMAT = (FORMAT_NAME = 'FUEL_PRICES.BRONZE.FF_CSV_COMMA')
  PATTERN = '.*\\.csv';

-- =====================================================================
-- Checks
-- =====================================================================

-- A. Rows per table and per file
SELECT 'GEOPORTAL_STATION_PRICES' AS table_name, COUNT(*) AS rows_, COUNT(DISTINCT _source_file) AS files
FROM GEOPORTAL_STATION_PRICES
UNION ALL
SELECT 'PROVINCIAL_PETROLEUM_CONSUMPTION', COUNT(*), COUNT(DISTINCT _source_file)
FROM PROVINCIAL_PETROLEUM_CONSUMPTION
UNION ALL
SELECT 'DGT_MUNICIPAL_DATA', COUNT(*), COUNT(DISTINCT _source_file)
FROM DGT_MUNICIPAL_DATA;

-- B. Geoportal: one row per scrape day, ~12,000 stations each
SELECT raw:scraped_at::DATE AS scrape_day, COUNT(*) AS stations
FROM GEOPORTAL_STATION_PRICES
GROUP BY 1
ORDER BY 1;

-- C. DGT: expected 8,184 municipalities, 52 of them "Sin Especificar"
SELECT COUNT(*)                                        AS municipalities,
       COUNT(DISTINCT codigo_ine)                      AS distinct_ine_codes,
       COUNT_IF(municipio ILIKE '%Sin Especificar%')   AS sin_especificar
FROM DGT_MUNICIPAL_DATA;

-- D. Quick look at each table
SELECT raw:id::STRING AS id, raw:rotulo::STRING AS rotulo, raw:provincia::STRING AS provincia,
       raw:scraped_at::STRING AS scraped_at, _source_file
FROM GEOPORTAL_STATION_PRICES
LIMIT 5;

SELECT * FROM PROVINCIAL_PETROLEUM_CONSUMPTION LIMIT 5;

SELECT codigo_ine, municipio, provincia, comunidad_autonoma, poblacion_total, parque_turismos, _source_file
FROM DGT_MUNICIPAL_DATA
LIMIT 5;