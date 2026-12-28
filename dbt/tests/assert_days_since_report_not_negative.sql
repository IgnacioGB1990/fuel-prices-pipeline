-- Fails if a station reported a price after the day it was scraped.
SELECT
    scrape_date,
    station_id,
    fuel_type,
    price_updated_at,
    days_since_report
FROM {{ ref('silver_station_prices_daily') }}
WHERE days_since_report < 0
