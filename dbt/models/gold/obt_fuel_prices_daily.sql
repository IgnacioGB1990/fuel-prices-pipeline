-- obt_fuel_prices_daily
--
-- One Big Table: the fact joined with every dimension, flat.
-- Built from the star schema, so both always agree. The marts read from here.

SELECT
    -- date
    f.date,
    d.year, d.month, d.year_month, d.iso_week, d.day_name, d.is_weekend,
    -- station
    f.station_id,
    s.brand, s.brand_group, s.operator, s.address, s.municipality, s.postal_code,
    s.latitude, s.longitude, s.has_valid_coordinates, s.lifecycle_status,
    -- province
    f.province_code,
    p.province_name, p.autonomous_community, p.tax_zone,
    -- fuel
    f.fuel_type,
    fu.fuel_name, fu.fuel_category, fu.is_road_fuel,
    -- measures and flags
    f.price_eur_per_litre,
    f.median_price_zone,
    f.price_vs_median_pct,
    f.price_updated_at,
    f.days_since_report,
    f.is_stale,
    f.is_price_outlier
FROM {{ ref('fact_fuel_prices_daily') }} AS f
JOIN {{ ref('dim_date') }}     AS d  ON d.date = f.date
JOIN {{ ref('dim_station') }}  AS s  ON s.station_id = f.station_id
JOIN {{ ref('dim_province') }} AS p  ON p.province_code = f.province_code
JOIN {{ ref('dim_fuel') }}     AS fu ON fu.fuel_type = f.fuel_type
