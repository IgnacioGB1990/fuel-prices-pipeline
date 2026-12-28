-- fact_station_reporting_compliance  (mart · CNMC angle)
--
-- Grain: one row per station present on the latest day.
-- A station is "not reporting" when even its freshest price is over 7 days old
-- (stations must report at least every Monday).

SELECT
    station_id,
    brand,
    municipality,
    province_code,
    province_name,
    autonomous_community,
    MAX(price_updated_at)        AS last_reported_at,
    MIN(days_since_report)       AS days_since_last_report,
    MIN(days_since_report) > 7   AS is_not_reporting
FROM {{ ref('obt_fuel_prices_daily') }}
WHERE date = (SELECT MAX(date) FROM {{ ref('fact_fuel_prices_daily') }})
GROUP BY station_id, brand, municipality, province_code, province_name, autonomous_community
