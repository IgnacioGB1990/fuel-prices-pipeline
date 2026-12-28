-- Fails if a station has more than one price for the same fuel and day.
SELECT
    scrape_date,
    station_id,
    fuel_type,
    COUNT(*) AS rows_
FROM {{ ref('silver_station_prices_daily') }}
GROUP BY scrape_date, station_id, fuel_type
HAVING COUNT(*) > 1
