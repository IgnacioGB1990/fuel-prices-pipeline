-- dim_station
--
-- Grain: one row per station ever seen, with its latest attributes and its
-- lifecycle in the data. A closed station and one that stopped reporting
-- look the same (both disappear from the Geoportal), so the status names
-- what can be seen:
--   active            present every day
--   intermittent      present on the last day, with gaps
--   new               first seen after the first day
--   missing_recently  absent for up to 3 days
--   gone              absent for more than 3 days

WITH bounds AS (
    SELECT
        MIN(scrape_date)              AS first_day,
        MAX(scrape_date)              AS last_day,
        COUNT(DISTINCT scrape_date)   AS days_with_data
    FROM {{ ref('silver_station_prices_daily') }}
)

SELECT
    s.station_id,
    s.brand,
    s.brand_group,
    s.operator,
    s.address,
    s.locality,
    s.municipality,
    s.province_code,
    s.postal_code,
    s.latitude,
    s.longitude,
    s.has_valid_coordinates,
    s.opening_hours,
    s.first_seen,
    s.last_seen,
    s.days_seen,
    ROUND(s.days_seen / b.days_with_data * 100, 1)   AS presence_pct,
    CASE
        WHEN s.last_seen < DATEADD('day', -3, b.last_day) THEN 'gone'
        WHEN s.last_seen < b.last_day                     THEN 'missing_recently'
        WHEN s.first_seen > b.first_day                   THEN 'new'
        WHEN s.days_seen < b.days_with_data               THEN 'intermittent'
        ELSE 'active'
    END                                              AS lifecycle_status
FROM {{ ref('silver_stations') }} AS s
CROSS JOIN bounds AS b
