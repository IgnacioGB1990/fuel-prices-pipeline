-- web_stations_json  (document for the web app · written to S3 as data/stations.json)
--
-- Grain: ONE row, ONE column (doc). doc is the whole JSON array the app downloads:
--   [{ id, brand, group, address, municipality, province_code, province,
--      lat, lon, prices: {fuel_type: €/l}, outliers: [fuel_type], days_since_report }, ...]
-- Same shape scripts/export_gold.py used to write, so the app does not change.
-- Latest day only, valid coordinates only, road fuels plus AdBlue.

WITH latest AS (

    SELECT *
    FROM {{ ref('fact_current_prices') }}
    WHERE is_latest_day
      AND has_valid_coordinates
      AND (is_road_fuel OR fuel_type = 'adblue')   -- AdBlue is not a fuel, but drivers of diesel cars need it

),

per_station AS (

    SELECT
        station_id,
        ANY_VALUE(brand)                                        AS brand,
        ANY_VALUE(brand_group)                                  AS brand_group,
        ANY_VALUE(address)                                      AS address,
        ANY_VALUE(municipality)                                 AS municipality,
        ANY_VALUE(province_code)                                AS province_code,
        ANY_VALUE(province_name)                                AS province_name,
        ROUND(ANY_VALUE(latitude), 6)                           AS lat,
        ROUND(ANY_VALUE(longitude), 6)                          AS lon,
        OBJECT_AGG(fuel_type, price_eur_per_litre::VARIANT)     AS prices,
        -- ARRAY_AGG skips NULLs: only the fuels flagged as outliers end up in the list
        ARRAY_AGG(IFF(is_price_outlier, fuel_type, NULL))
            WITHIN GROUP (ORDER BY fuel_type)                   AS outliers,
        MIN(days_since_report)                                  AS days_since_report
    FROM latest
    GROUP BY station_id

)

SELECT
    ARRAY_AGG(
        OBJECT_CONSTRUCT_KEEP_NULL(
            'id',                station_id,
            'brand',             brand,
            'group',             brand_group,        -- repsol | moeve | other
            'address',           address,
            'municipality',      municipality,
            'province_code',     province_code,
            'province',          province_name,
            'lat',               lat,
            'lon',               lon,
            'prices',            prices,
            'outliers',          outliers,
            'days_since_report', days_since_report
        )
    ) WITHIN GROUP (ORDER BY station_id)::VARIANT               AS doc
FROM per_station
