-- silver_stations
--
-- Grain: one row per station ever seen in silver_station_prices_daily.
-- Answers: what are the latest details of each station, and when was it seen?
--
-- * Latest attributes (brand, address, coordinates...) from the newest scrape
--   of each station (SCD type 1: history is not kept here).
-- * first_seen / last_seen / days_seen: when the station appeared in the data.
-- * Coordinates come already fixed from silver_station_prices_daily
--   (0,0 -> NULL, swapped lat/lon), so a station that fixed its location in
--   the Geoportal becomes valid on its own.
-- * brand_group: the company behind the brand on the sign (rótulo), which is kept as is.
--     repsol  -> REPSOL, CAMPSA, PETRONOR   (brands of the Repsol group)
--     moeve   -> CEPSA, MOEVE               (Cepsa renamed itself Moeve; many signs still say Cepsa)
--     other   -> everything else
--   Matched on the normalized sign (uppercase, no accents). CAMPSA and PETRONOR must be whole
--   words, so "PETRONORA" stays out; CEPSA, MOEVE and REPSOL never appear inside longer words.

{{ config(materialized='table') }}

WITH latest AS (

    SELECT
        station_id,
        brand,
        operator,
        address,
        postal_code,
        province,
        province_code,
        tax_zone,
        municipality,
        locality,
        opening_hours,
        latitude,
        longitude,
        has_valid_coordinates
    FROM {{ ref('silver_station_prices_daily') }}
    QUALIFY ROW_NUMBER() OVER (
        PARTITION BY station_id
        ORDER BY scraped_at DESC, fuel_type
    ) = 1

),

seen AS (

    SELECT
        station_id,
        MIN(scrape_date)              AS first_seen,
        MAX(scrape_date)              AS last_seen,
        COUNT(DISTINCT scrape_date)   AS days_seen
    FROM {{ ref('silver_station_prices_daily') }}
    GROUP BY station_id

)

SELECT
    l.*,
    CASE
        WHEN REGEXP_LIKE({{ normalize_text('l.brand') }}, '.*(CEPSA|MOEVE).*')                          THEN 'moeve'
        WHEN REGEXP_LIKE({{ normalize_text('l.brand') }}, '.*REPSOL.*')                                 THEN 'repsol'
        WHEN REGEXP_LIKE({{ normalize_text('l.brand') }}, '(.*[^A-Z])?(CAMPSA|PETRONOR)([^A-Z].*)?')    THEN 'repsol'
        ELSE 'other'
    END                             AS brand_group,
    s.first_seen,
    s.last_seen,
    s.days_seen
FROM latest AS l
JOIN seen AS s
  ON s.station_id = l.station_id
