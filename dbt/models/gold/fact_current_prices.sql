-- fact_current_prices  (mart · feeds the map)
--
-- Grain: one row per station and fuel, with its latest observed price.
-- Stations that left keep their last price: filter on is_latest_day.

SELECT
    station_id, brand, brand_group, address, municipality, province_code, province_name, autonomous_community,
    latitude, longitude, has_valid_coordinates, lifecycle_status,
    fuel_type, fuel_name, fuel_category, is_road_fuel,
    price_eur_per_litre, median_price_zone, price_vs_median_pct, is_price_outlier,
    price_updated_at, days_since_report, is_stale,
    date                                                              AS observed_on,
    date = (SELECT MAX(date) FROM {{ ref('fact_fuel_prices_daily') }}) AS is_latest_day
FROM {{ ref('obt_fuel_prices_daily') }}
QUALIFY ROW_NUMBER() OVER (PARTITION BY station_id, fuel_type ORDER BY date DESC) = 1
