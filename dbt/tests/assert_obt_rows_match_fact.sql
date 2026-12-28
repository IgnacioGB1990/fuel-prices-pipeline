-- Fails if the One Big Table lost or gained rows in its joins.
SELECT
    (SELECT COUNT(*) FROM {{ ref('obt_fuel_prices_daily') }})  AS obt_rows,
    (SELECT COUNT(*) FROM {{ ref('fact_fuel_prices_daily') }}) AS fact_rows
WHERE obt_rows <> fact_rows
