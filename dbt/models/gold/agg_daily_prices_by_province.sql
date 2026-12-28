-- agg_daily_prices_by_province  (mart · feeds the charts)
--
-- Grain: one row per day, province and road fuel. Outliers, AdBlue and
-- Gasoleo B are left out, so every chart uses the same definition.

SELECT
    date,
    province_code,
    province_name,
    autonomous_community,
    fuel_type,
    fuel_name,
    COUNT(*)                              AS stations,
    ROUND(MEDIAN(price_eur_per_litre), 3) AS median_price,
    ROUND(AVG(price_eur_per_litre), 3)    AS avg_price,
    MIN(price_eur_per_litre)              AS min_price,
    MAX(price_eur_per_litre)              AS max_price
FROM {{ ref('obt_fuel_prices_daily') }}
WHERE is_road_fuel
  AND NOT is_price_outlier
GROUP BY date, province_code, province_name, autonomous_community, fuel_type, fuel_name
