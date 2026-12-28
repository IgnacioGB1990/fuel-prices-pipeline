-- silver_price_changes
--
-- Grain: one row per REAL price change per station x fuel type.
-- Answers: when did a price change, by how much, and how long did it last?
--
-- Based on price_updated_at (when the station reported the price), not on
-- scraped_at (when we observed it): the same price is seen on many daily
-- scrapes until the station changes it.
-- Both timestamps are Madrid local time (TIMESTAMP_NTZ).

{{ config(materialized='table') }}

WITH observations AS (

    SELECT station_id, fuel_type, fuel_name, price_eur_per_litre, price_updated_at, scraped_at
    FROM {{ ref('silver_station_prices_daily') }}
    WHERE price_updated_at IS NOT NULL
      AND price_eur_per_litre IS NOT NULL

),

price_events AS (

    -- 1. One event per reported price (collapses repeated daily scrapes)
    SELECT
        station_id,
        fuel_type,
        ANY_VALUE(fuel_name)   AS fuel_name,
        price_updated_at,
        price_eur_per_litre,
        MIN(scraped_at)        AS first_seen_at,
        MAX(scraped_at)        AS last_seen_at,
        COUNT(*)               AS times_observed
    FROM observations
    GROUP BY station_id, fuel_type, price_updated_at, price_eur_per_litre

),

with_previous AS (

    -- 2. Previous reported price; first_seen_at breaks same-timestamp ties
    SELECT
        *,
        LAG(price_eur_per_litre) OVER (
            PARTITION BY station_id, fuel_type
            ORDER BY price_updated_at, first_seen_at
        ) AS previous_price
    FROM price_events

),

changes AS (

    -- 3. Keep real changes only. Re-reporting the same price is an
    --    "update", not a "change". The first known price is kept.
    SELECT *
    FROM with_previous
    WHERE price_eur_per_litre IS DISTINCT FROM previous_price

),

with_validity AS (

    -- 4. Start of the next and previous change (SCD2 validity)
    SELECT
        *,
        LEAD(price_updated_at) OVER (
            PARTITION BY station_id, fuel_type
            ORDER BY price_updated_at, first_seen_at
        ) AS next_change_at,
        LAG(price_updated_at) OVER (
            PARTITION BY station_id, fuel_type
            ORDER BY price_updated_at, first_seen_at
        ) AS previous_change_at
    FROM changes

)

SELECT
    -- key
    station_id,
    fuel_type,
    fuel_name,

    -- change metrics
    previous_price,
    price_eur_per_litre                                           AS price,
    price_eur_per_litre - previous_price                          AS price_change,
    ROUND((price_eur_per_litre - previous_price)
          / NULLIF(previous_price, 0) * 100, 2)                   AS price_change_pct,
    CASE
        WHEN previous_price IS NULL               THEN 'initial'
        WHEN price_eur_per_litre > previous_price THEN 'up'
        ELSE 'down'
    END                                                           AS direction,

    -- validity (SCD2): valid_to NULL = still in force
    price_updated_at                                              AS valid_from,
    next_change_at                                                AS valid_to,
    next_change_at IS NULL                                        AS is_current,
    DATEDIFF('day', previous_change_at, price_updated_at)         AS days_at_previous_price,

    -- pipeline quality (both timestamps are Madrid local time)
    first_seen_at,
    last_seen_at,
    times_observed,
    DATEDIFF('hour', price_updated_at, first_seen_at)             AS detection_lag_hours,

    -- data quality: jumps > 15 % are usually source errors (flagged, not removed)
    COALESCE(
        ABS((price_eur_per_litre - previous_price) / NULLIF(previous_price, 0)) > 0.15,
        FALSE
    )                                                             AS is_suspicious

FROM with_validity
