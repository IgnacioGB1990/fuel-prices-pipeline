-- Fails if the map mart has more than one price for a station and fuel.
SELECT station_id, fuel_type, COUNT(*) AS prices
FROM {{ ref('fact_current_prices') }}
GROUP BY station_id, fuel_type
HAVING COUNT(*) > 1
