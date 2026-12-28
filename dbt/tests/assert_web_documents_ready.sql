-- The web documents must be ready to publish: exactly one row each, a plausible
-- number of stations, and every field the app reads. Any row returned = failure,
-- and the export to S3 must not run (the web keeps yesterday's files).

WITH checks AS (

    SELECT 'web_stations_json has one row'      AS check_name, (SELECT COUNT(*) FROM {{ ref('web_stations_json') }}) = 1 AS ok
    UNION ALL
    SELECT 'web_metadata_json has one row',      (SELECT COUNT(*) FROM {{ ref('web_metadata_json') }}) = 1
    UNION ALL
    SELECT 'at least 8,000 stations',            (SELECT ARRAY_SIZE(doc) FROM {{ ref('web_stations_json') }}) >= 8000
    UNION ALL
    SELECT 'stations have id, lat, lon, prices', (SELECT COUNT_IF(f.value:id IS NULL OR f.value:lat IS NULL OR f.value:lon IS NULL OR f.value:prices IS NULL) = 0
                                                  FROM {{ ref('web_stations_json') }}, LATERAL FLATTEN(input => doc) AS f)
    UNION ALL
    SELECT 'metadata has latest_date',           (SELECT doc:latest_date IS NOT NULL FROM {{ ref('web_metadata_json') }})
    UNION ALL
    SELECT 'metadata has 52 provinces',          (SELECT ARRAY_SIZE(doc:provinces) = 52 FROM {{ ref('web_metadata_json') }})

)

SELECT check_name
FROM checks
WHERE NOT COALESCE(ok, FALSE)
