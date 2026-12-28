-- Fails if any day in silver has more than one scrape.
SELECT
    scrape_date,
    COUNT(DISTINCT scraped_at) AS scrapes_in_silver
FROM {{ ref('silver_station_prices_daily') }}
GROUP BY scrape_date
HAVING COUNT(DISTINCT scraped_at) > 1
