-- dim_fuel
--
-- Grain: one row per fuel type.

SELECT
    fuel_type,
    ANY_VALUE(fuel_name)       AS fuel_name,
    ANY_VALUE(fuel_category)   AS fuel_category,
    ANY_VALUE(is_road_fuel)    AS is_road_fuel
FROM {{ ref('silver_station_prices_daily') }}
GROUP BY fuel_type
