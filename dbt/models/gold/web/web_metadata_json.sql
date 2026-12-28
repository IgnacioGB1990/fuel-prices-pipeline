-- web_metadata_json  (document for the web app · written to S3 as data/metadata.json)
--
-- Grain: ONE row, ONE column (doc): what the data covers, plus the province and fuel
-- lists the app uses for names, tax zones and buttons. Same shape export_gold.py wrote.
-- exported_at is when dbt built this table (the export to S3 runs right after).

WITH bounds AS (
    SELECT
        MIN(date) AS first_date,
        MAX(date) AS latest_date
    FROM {{ ref('fact_fuel_prices_daily') }}
),

provinces AS (
    SELECT ARRAY_AGG(
               OBJECT_CONSTRUCT_KEEP_NULL(
                   'province_code',        province_code,
                   'province_name',        province_name,
                   'autonomous_community', autonomous_community,
                   'tax_zone',             tax_zone,
                   'stations',             stations
               )
           ) WITHIN GROUP (ORDER BY province_name) AS list
    FROM {{ ref('dim_province') }}
),

fuels AS (
    SELECT ARRAY_AGG(
               OBJECT_CONSTRUCT('fuel_type', fuel_type, 'fuel_name', fuel_name, 'fuel_category', fuel_category)
           ) WITHIN GROUP (ORDER BY fuel_category, fuel_type) AS list
    FROM {{ ref('dim_fuel') }}
    WHERE is_road_fuel OR fuel_type = 'adblue'
)

SELECT
    OBJECT_CONSTRUCT(
        'exported_at', TO_VARCHAR(CONVERT_TIMEZONE('UTC', CURRENT_TIMESTAMP()), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'first_date',  TO_VARCHAR(b.first_date, 'YYYY-MM-DD'),
        'latest_date', TO_VARCHAR(b.latest_date, 'YYYY-MM-DD'),
        'stations',    ARRAY_SIZE(s.doc),
        'provinces',   p.list,
        'fuels',       f.list
    )::VARIANT AS doc
FROM bounds AS b
CROSS JOIN provinces AS p
CROSS JOIN fuels AS f
CROSS JOIN {{ ref('web_stations_json') }} AS s
