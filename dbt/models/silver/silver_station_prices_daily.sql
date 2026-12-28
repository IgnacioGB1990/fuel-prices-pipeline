-- silver_station_prices_daily
--
-- Grain: one row per station x fuel type x scrape day.
-- Answers: what price did each station have on each day?
--
-- * Parses the raw JSON (VARIANT) from bronze.
-- * ONE scrape per day: if the Lambda ran more than once on the same day
--   (e.g. a manual test), keeps the scrape closest to the scheduled time
--   (var geoportal_scheduled_scrape_utc) and discards the rest.
-- * Unpivots the `precios` object with LATERAL FLATTEN: one row per fuel.
-- * Timestamps are Spanish local time (Europe/Madrid), TIMESTAMP_NTZ.
-- * Incremental with delete+insert by scrape_date: any day that receives
--   new bronze rows is rebuilt in full, so a late extra scrape can never
--   create a second scrape for that day.
-- * Rules from the bronze profiling (Postgres lab, steps 4.x):
--   - brand: TRIM, '(SIN RÓTULO)' -> NULL                          (4.5c)
--   - coordinates: 0,0 -> NULL, swapped lat/lon fixed             (4.12b)
--   - province_code = first 2 digits of the postal code (INE)     (4.6b)
--   - fuel_category / is_road_fuel: AdBlue and Gasoleo B apart    (4.2)
--   - tax_zone: Canary Islands and Ceuta/Melilla have their own   (4.5c)
--   - is_price_outlier: > 25% from the median of the same day,
--     fuel and tax zone                                           (4.5, 4.5b, 4.5c)
--   - days_since_report / is_stale (> 7 days)                     (4.11)

{{ config(
    materialized='incremental',
    incremental_strategy='delete+insert',
    unique_key='scrape_date',
    on_schema_change='append_new_columns'
) }}

{% set scheduled_utc = var('geoportal_scheduled_scrape_utc', '05:00:00') %}

WITH new_days AS (

    -- Days with rows loaded since the last run (every day on a full build)
    SELECT DISTINCT
        CONVERT_TIMEZONE('Europe/Madrid', raw:scraped_at::TIMESTAMP_TZ)::DATE AS scrape_date
    FROM {{ source('bronze', 'geoportal_station_prices') }}

    {% if is_incremental() %}
    WHERE _loaded_at > (SELECT MAX(_day_loaded_at) FROM {{ this }})
    {% endif %}

),

source AS (

    -- ALL bronze rows of those days, so the choice below sees every scrape
    SELECT
        b.raw,
        b._source_file,
        b._loaded_at,
        b.raw:scraped_at::TIMESTAMP_TZ                                            AS scraped_at_tz,
        CONVERT_TIMEZONE('Europe/Madrid', b.raw:scraped_at::TIMESTAMP_TZ)::DATE   AS scrape_date
    FROM {{ source('bronze', 'geoportal_station_prices') }} AS b
    WHERE CONVERT_TIMEZONE('Europe/Madrid', b.raw:scraped_at::TIMESTAMP_TZ)::DATE
          IN (SELECT scrape_date FROM new_days)

),

scrape_runs AS (

    -- One row per Lambda run (distinct scraped_at) per day
    SELECT
        scrape_date,
        scraped_at_tz,
        COUNT(*) OVER (PARTITION BY scrape_date)                    AS scrapes_that_day,
        MAX(MAX(_loaded_at)) OVER (PARTITION BY scrape_date)        AS day_loaded_at
    FROM source
    GROUP BY scrape_date, scraped_at_tz

),

canonical_runs AS (

    -- Keep the run closest to the scheduled time; earliest wins a tie
    SELECT scrape_date, scraped_at_tz, scrapes_that_day, day_loaded_at
    FROM scrape_runs
    QUALIFY ROW_NUMBER() OVER (
        PARTITION BY scrape_date
        ORDER BY
            ABS(DATEDIFF(
                'minute',
                '{{ scheduled_utc }}'::TIME,
                TIME(CONVERT_TIMEZONE('UTC', scraped_at_tz))
            )),
            scraped_at_tz
    ) = 1

),

stations AS (

    -- Rows of the chosen run only; if the same file was loaded twice,
    -- keep one copy of each station
    SELECT
        s.raw,
        s._source_file,
        s._loaded_at,
        s.scraped_at_tz,
        s.scrape_date,
        c.scrapes_that_day,
        c.day_loaded_at
    FROM source AS s
    JOIN canonical_runs AS c
      ON  c.scrape_date   = s.scrape_date
      AND c.scraped_at_tz = s.scraped_at_tz
    QUALIFY ROW_NUMBER() OVER (
        PARTITION BY s.raw:id::STRING, s.scraped_at_tz
        ORDER BY s._loaded_at
    ) = 1

),

parsed AS (

    -- One row per station and fuel, typed
    SELECT
        -- day and station
        s.scrape_date,
        TRY_TO_NUMBER(s.raw:id::STRING)                                    AS station_id,
        NULLIF(NULLIF(TRIM(s.raw:rotulo::STRING), ''), '(SIN RÓTULO)')     AS brand,
        TRIM(s.raw:operador::STRING)                                       AS operator,
        TRIM(s.raw:direccion::STRING)                                      AS address,
        LPAD(TRIM(s.raw:cod_postal::STRING), 5, '0')                       AS postal_code,
        INITCAP(TRIM(s.raw:provincia::STRING))                             AS province,
        TRIM(s.raw:municipio::STRING)                                      AS municipality,
        INITCAP(TRIM(s.raw:localidad::STRING))                             AS locality,
        TRIM(s.raw:horario::STRING)                                        AS opening_hours,
        TRY_TO_DOUBLE(REPLACE(s.raw:lat::STRING, ',', '.'))                AS lat_raw,
        TRY_TO_DOUBLE(REPLACE(s.raw:lon::STRING, ',', '.'))                AS lon_raw,

        -- fuel: one row per key of the `precios` object
        f.key::STRING                                                      AS fuel_name,
        {{ slugify('f.key::STRING') }}                                     AS fuel_type,
        TRY_TO_DECIMAL(REPLACE(f.value:precio::STRING, ',', '.'), 6, 3)    AS price_eur_per_litre,
        TRY_TO_TIMESTAMP_NTZ(
            f.value:fecha::STRING || ' ' || f.value:hora::STRING,
            'DD/MM/YYYY HH24:MI'
        )                                                                  AS price_updated_at,

        -- when it was scraped (Madrid local time)
        CONVERT_TIMEZONE('Europe/Madrid', s.scraped_at_tz)::TIMESTAMP_NTZ  AS scraped_at,
        s.scrapes_that_day,                                                -- > 1 = extra runs were discarded

        -- lineage
        s._source_file,
        s._loaded_at,
        s.day_loaded_at                                                    AS _day_loaded_at

    FROM stations AS s,
         LATERAL FLATTEN(input => s.raw:precios) AS f

),

enriched AS (

    SELECT
        p.*,

        -- coordinates: 0,0 -> NULL, swapped lat/lon -> fixed (4.12b)
        CASE
            WHEN p.lat_raw = 0 AND p.lon_raw = 0 THEN NULL
            WHEN p.lat_raw BETWEEN -18.5 AND 4.5
             AND p.lon_raw BETWEEN 27 AND 44.5   THEN p.lon_raw
            ELSE p.lat_raw
        END                                                                AS latitude,
        CASE
            WHEN p.lat_raw = 0 AND p.lon_raw = 0 THEN NULL
            WHEN p.lat_raw BETWEEN -18.5 AND 4.5
             AND p.lon_raw BETWEEN 27 AND 44.5   THEN p.lat_raw
            ELSE p.lon_raw
        END                                                                AS longitude,

        -- province and tax zone (4.6b, 4.5c)
        LEFT(p.postal_code, 2)                                             AS province_code,
        CASE
            WHEN LEFT(p.postal_code, 2) IN ('35', '38') THEN 'canary_islands'
            WHEN LEFT(p.postal_code, 2) IN ('51', '52') THEN 'ceuta_melilla'
            ELSE 'mainland_balearics'
        END                                                                AS tax_zone,

        -- fuel classification (4.2)
        CASE
            WHEN p.fuel_type IN ('gasoleo_a', 'gasoleo_premium', 'gasoleo_b') THEN 'diesel'
            WHEN p.fuel_type LIKE 'gasolina_%'                                THEN 'gasoline'
            WHEN p.fuel_type = 'glp'                                          THEN 'lpg'
            WHEN p.fuel_type = 'adblue'                                       THEN 'additive'
        END                                                                AS fuel_category,
        p.fuel_type NOT IN ('adblue', 'gasoleo_b')                         AS is_road_fuel,

        -- freshness (4.11)
        DATEDIFF('day', p.price_updated_at::DATE, p.scrape_date)           AS days_since_report

    FROM parsed AS p

)

SELECT
    -- day and station (original columns, unchanged)
    scrape_date,
    station_id,
    brand,
    operator,
    address,
    postal_code,
    province,
    municipality,
    locality,
    opening_hours,
    latitude,
    longitude,

    -- fuel and price (original columns, unchanged)
    fuel_name,
    fuel_type,
    price_eur_per_litre,
    price_updated_at,
    scraped_at,
    scrapes_that_day,

    -- new columns from the profiling
    province_code,
    tax_zone,
    fuel_category,
    is_road_fuel,
    COALESCE(latitude BETWEEN 27 AND 44.5
         AND longitude BETWEEN -18.5 AND 4.5, FALSE)                       AS has_valid_coordinates,
    days_since_report,
    days_since_report > 7                                                  AS is_stale,
    ROUND(MEDIAN(price_eur_per_litre)
          OVER (PARTITION BY scrape_date, fuel_type, tax_zone), 3)         AS median_price_zone,
    ROUND((price_eur_per_litre
           / NULLIF(MEDIAN(price_eur_per_litre) OVER (PARTITION BY scrape_date, fuel_type, tax_zone), 0)
           - 1) * 100, 1)                                                  AS price_vs_median_pct,
    COALESCE(ABS(price_eur_per_litre
        / NULLIF(MEDIAN(price_eur_per_litre) OVER (PARTITION BY scrape_date, fuel_type, tax_zone), 0)
        - 1) > 0.25, FALSE)                                                AS is_price_outlier,

    -- lineage
    _source_file,
    _loaded_at,
    _day_loaded_at

FROM enriched
