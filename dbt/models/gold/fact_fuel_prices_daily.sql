-- fact_fuel_prices_daily
--
-- Grain: one row per day, station and fuel. Keys + measures only;
-- descriptions live in the dimensions.

SELECT
    scrape_date            AS date,            -- FK dim_date
    station_id,                                -- FK dim_station
    fuel_type,                                 -- FK dim_fuel
    province_code,                             -- FK dim_province
    price_eur_per_litre,
    median_price_zone,
    price_vs_median_pct,
    price_updated_at,
    days_since_report,
    is_stale,
    is_price_outlier
FROM {{ ref('silver_station_prices_daily') }}
