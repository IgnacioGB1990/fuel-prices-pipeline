-- Fails if a station has more than one price in force for the same fuel.
SELECT
    station_id,
    fuel_type,
    COUNT(*) AS current_prices
FROM {{ ref('silver_price_changes') }}
WHERE is_current
GROUP BY station_id, fuel_type
HAVING COUNT(*) > 1
