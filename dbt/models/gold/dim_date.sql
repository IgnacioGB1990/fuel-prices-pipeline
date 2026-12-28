-- dim_date
--
-- Grain: one row per calendar day between the first and last scrape,
-- including days with no file (has_data = FALSE), so charts keep every day.

WITH bounds AS (
    SELECT MIN(scrape_date) AS first_day, MAX(scrape_date) AS last_day
    FROM {{ ref('silver_station_prices_daily') }}
),

numbered AS (
    SELECT DATEADD('day', ROW_NUMBER() OVER (ORDER BY SEQ4()) - 1, b.first_day) AS day_date,
           b.last_day
    FROM TABLE(GENERATOR(ROWCOUNT => 3660)), bounds AS b
),

days AS (
    SELECT day_date AS date
    FROM numbered
    WHERE day_date <= last_day
),

loaded AS (
    SELECT DISTINCT scrape_date
    FROM {{ ref('silver_station_prices_daily') }}
)

SELECT
    d.date,
    YEAR(d.date)                               AS year,
    MONTH(d.date)                              AS month,
    TO_CHAR(d.date, 'YYYY-MM')                 AS year_month,
    WEEKISO(d.date)                            AS iso_week,
    DAYOFWEEKISO(d.date)                       AS day_of_week,     -- 1 = Monday
    DAYNAME(d.date)                            AS day_name,
    DAYOFWEEKISO(d.date) IN (6, 7)             AS is_weekend,
    l.scrape_date IS NOT NULL                  AS has_data
FROM days AS d
LEFT JOIN loaded AS l
  ON l.scrape_date = d.date
