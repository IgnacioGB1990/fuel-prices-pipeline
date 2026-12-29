
// Snowflake documentation pages: texts and code of the project (rendered by sf-core.js)
window.sfPages = window.sfPages || {};
window.sfPages["sf-dbt"] = {
"eyebrow": "step 3 · dbt · how the transformations are organised",
"title": "dbt: SQL with dependencies and tests",
"lede": "dbt turns a folder of <code>SELECT</code> statements into tables, in the right order, and tests them. You write <i>what</i> each table is; dbt writes the <code>CREATE TABLE AS</code>, works out the order from <code>ref()</code>, and runs it in Snowflake.",
"tone": "s",
"steps": [
{
"id": "sf-dbt--what",
"short": "What dbt does",
"title": "What dbt does (and does not do)",
"sub": "The single most important idea: dbt <b>compiles</b> on the machine where it runs and <b>executes</b> in Snowflake.",
"blocks": [
{
"t": "flow",
"items": [
{
"k": "models/*.sql",
"v": "a SELECT with Jinja: <code>{{ ref() }}</code>, <code>{{ source() }}</code>, macros",
"c": "s"
},
{
"k": "dbt compile",
"v": "Jinja → plain SQL, dependency graph (DAG) built from every ref()",
"c": "s"
},
{
"k": "dbt run",
"v": "wraps each SELECT in CREATE TABLE … AS, in DAG order",
"c": "n"
},
{
"k": "dbt test",
"v": "runs each test query: any row returned = failure",
"c": "g"
}
]
},
{
"t": "list",
"items": [
"<b>dbt does not move data.</b> Every row stays in Snowflake; dbt only sends SQL. That is why it does not matter whether dbt runs on your Mac or inside Snowflake: the result is the same tables.",
"<b>One model = one table (or view).</b> The file name is the table name: <code>silver_stations.sql</code> → <code>FUEL_PRICES.SILVER.SILVER_STATIONS</code>.",
"<b><code>{{ ref('x') }}</code></b> points to another model. dbt replaces it with the full table name and records the dependency, so <code>x</code> is always built first.",
"<b><code>{{ source('bronze', 'geoportal_station_prices') }}</code></b> points to a table dbt does not build (bronze), declared in a YAML file.",
"<b>Tests</b> are queries that should return nothing. <code>dbt build</code> runs models and tests together, model by model: a failing test stops everything downstream."
]
},
{
"t": "table",
"head": [
"command",
"what it does"
],
"rows": [
[
"dbt build",
"Run every model and every test, in order. What the daily task runs."
],
[
"dbt build --select silver_stations+",
"That model and everything downstream of it (<code>+</code> after = children)."
],
[
"dbt build --select +web_stations_json",
"That model and everything it needs (<code>+</code> before = parents)."
],
[
"dbt run / dbt test",
"Only models / only tests."
],
[
"dbt compile",
"Write the final SQL into <code>target/</code> without running it. Great to see what Jinja produced."
],
[
"dbt ls --select silver+",
"List what a selection would build, without running."
],
[
"dbt source freshness",
"Check <code>_loaded_at</code> against the freshness limits of the sources."
]
]
},
{
"t": "note",
"kind": "warn",
"title": "A selection only rebuilds what you select",
"html": [
"On 28/12 we built only <code>web_stations_json+ web_metadata_json+</code>. Those models read gold tables that were not rebuilt, so the web kept showing 25/12. The daily task runs plain <code>dbt build</code>, so this cannot happen in production."
]
}
]
},
{
"id": "sf-dbt--project",
"short": "dbt_project.yml",
"title": "The project file",
"sub": "Tells dbt where things are and how each folder is materialised.",
"blocks": [
{
"t": "code",
"title": "dbt/dbt_project.yml",
"code": "# This file tells \"what\" to build\nname: 'fuel_prices'\nversion: '1.0.0'\n\nprofile: 'fuel_prices'\n\nmodel-paths: [\"models\"]\nmacro-paths: [\"macros\"]\ntest-paths: [\"tests\"]\n\nclean-targets:\n  - \"target\"\n  - \"dbt_packages\"\n\nvars:\n  # Time the Lambda scrape is scheduled (EventBridge, UTC).\n  # When a day has several scrapes, silver keeps the one closest to this time.\n  # 05:00 UTC = 06:00 Madrid in winter (checked in the Postgres lab, silver S2).\n  geoportal_scheduled_scrape_utc: '05:00:00'\n\n# Medallion architecture\n#   bronze : raw tables loaded by COPY INTO (Snowflake), declared as sources\n#   silver : cleaned, typed and deduplicated entities\n#   gold   : dimensions, facts and aggregates consumed by the app\nmodels:\n  fuel_prices:\n    silver:\n      +materialized: table\n      +schema: silver\n    gold:\n      +materialized: table\n      +schema: gold\n",
"lang": "yaml",
"tag": "repo",
"file": "dbt/dbt_project.yml"
},
{
"t": "table",
"head": [
"key",
"meaning"
],
"rows": [
[
"profile: fuel_prices",
"Which connection to use: the block called <code>fuel_prices</code> in the profile file."
],
[
"vars: geoportal_scheduled_scrape_utc",
"A project variable read with <code>{{ var('…') }}</code>. Silver uses it to choose the scrape closest to 05:00 UTC."
],
[
"+materialized: table",
"Every model in the folder becomes a table (rebuilt each run). A model can override it in its own <code>config()</code>, as silver_station_prices_daily does (incremental)."
],
[
"+schema: silver / gold",
"Where the tables go. Combined with the macro in the next step, they land in SILVER and GOLD exactly."
]
]
}
]
},
{
"id": "sf-dbt--profiles",
"short": "Profiles",
"title": "Two profiles: laptop and Snowflake",
"sub": "The same project runs in two places, so it has two connection files. Each tool reads only its own.",
"blocks": [
{
"t": "code",
"title": "dbt/profiles.yml · your Mac",
"code": "# dbt connection profile. Contains no secrets: every sensitive value comes\n# from environment variables, loaded from the project's .env file:\n#   uv run --env-file ../.env dbt <command>\n# Authentication: key pair (private key on disk, public key on the\n# Snowflake user). Not affected by MFA, works for scheduled runs.\nfuel_prices:\n  target: dev\n  outputs:\n    dev:\n      type: snowflake\n      account: \"{{ env_var('SNOWFLAKE_ACCOUNT') }}\"\n      user: \"{{ env_var('SNOWFLAKE_USER') }}\"\n      authenticator: snowflake_jwt\n      private_key_path: \"{{ env_var('SNOWFLAKE_PRIVATE_KEY_PATH') }}\"\n      role: TRANSFORMER\n      warehouse: FUEL_PRICES_WH\n      database: FUEL_PRICES\n      schema: DBT_DEV          # fallback for models without +schema\n      threads: 4\n",
"lang": "yaml",
"tag": "local dbt reads this",
"file": "dbt/profiles.yml"
},
{
"t": "code",
"title": "dbt/dbt_projects_profiles.yml · inside Snowflake",
"code": "# Profile for dbt Projects on Snowflake (EXECUTE DBT PROJECT in Snowflake).\n# Snowflake reads this file instead of profiles.yml; local dbt ignores it,\n# so `uv run --env-file ../.env dbt ...` on your computer keeps using profiles.yml.\n#\n# No secrets and no authentication: inside Snowflake dbt runs as the role\n# that owns the task (TRANSFORMER). account and user must exist as keys,\n# but their values are not used.\nfuel_prices:\n  target: prod\n  outputs:\n    prod:\n      type: snowflake\n      account: 'not needed'\n      user: 'not needed'\n      role: TRANSFORMER\n      warehouse: FUEL_PRICES_WH\n      database: FUEL_PRICES\n      schema: DBT_DEV          # fallback for models without +schema (same as local)\n      threads: 4\n",
"lang": "yaml",
"tag": "Snowflake reads this",
"file": "dbt/dbt_projects_profiles.yml"
},
{
"t": "why",
"title": "Why no account or user inside Snowflake",
"html": [
"When Snowflake runs <code>EXECUTE DBT PROJECT</code>, dbt is already inside your account, as the role of the task (TRANSFORMER). There is nothing to authenticate. dbt still expects the keys <code>account</code> and <code>user</code> to exist, so they hold the text <code>'not needed'</code>.",
"Local dbt never reads <code>dbt_projects_profiles.yml</code> (it only knows <code>profiles.yml</code>), and Snowflake prefers <code>dbt_projects_profiles.yml</code> when both exist. One repo, two runtimes, zero secrets in git."
],
"tone": "s"
}
]
},
{
"id": "sf-dbt--macros",
"short": "Macros",
"title": "Macros: reusable Jinja",
"sub": "A macro is a function that returns SQL text. dbt pastes the result into the model before sending it to Snowflake.",
"blocks": [
{
"t": "code",
"title": "macros/generate_schema_name.sql",
"code": "-- Use the custom schema name as-is (SILVER, GOLD) instead of\n-- dbt's default <target_schema>_<custom_schema> (DBT_DEV_SILVER).\n{% macro generate_schema_name(custom_schema_name, node) -%}\n    {%- if custom_schema_name is none -%}\n        {{ target.schema }}\n    {%- else -%}\n        {{ custom_schema_name | trim }}\n    {%- endif -%}\n{%- endmacro %}\n",
"lang": "sql",
"tag": "repo",
"hint": "dbt's default would name schemas <code>&lt;target schema&gt;_&lt;custom&gt;</code>, i.e. <code>DBT_DEV_SILVER</code>. Overriding this built-in macro makes <code>+schema: silver</code> mean exactly <code>SILVER</code>.",
"file": "dbt/macros/generate_schema_name.sql"
},
{
"t": "code",
"title": "macros/text_utils.sql",
"code": "-- Text helpers reused across models, so names from different sources\n-- can be compared and joined (e.g. \"Almería\" vs \"ALMERIA\").\n\n-- Uppercase, trimmed, without accents: join key for provinces, municipalities...\n{% macro normalize_text(column) -%}\n    UPPER(TRIM(TRANSLATE({{ column }}, 'ÁÉÍÓÚÜÑÀÈÌÒÙÇáéíóúüñàèìòùç', 'AEIOUUNAEIOUCaeiouunaeiouc')))\n{%- endmacro %}\n\n-- Lowercase snake_case slug: \"Gasóleo Premium\" -> \"gasoleo_premium\"\n{% macro slugify(column) -%}\n    TRIM(\n        LOWER(REGEXP_REPLACE(\n            TRANSLATE({{ column }}, 'ÁÉÍÓÚÜÑÀÈÌÒÙÇáéíóúüñàèìòùç', 'AEIOUUNAEIOUCaeiouunaeiouc'),\n            '[^A-Za-z0-9]+', '_'\n        )),\n        '_'\n    )\n{%- endmacro %}\n",
"lang": "sql",
"tag": "repo",
"file": "dbt/macros/text_utils.sql"
},
{
"t": "code",
"title": "What a macro becomes",
"code": "-- In the model:\n{{ slugify('f.key::STRING') }} AS fuel_type\n\n-- After dbt compile (what Snowflake receives):\nTRIM(LOWER(REGEXP_REPLACE(\n    TRANSLATE(f.key::STRING, 'ÁÉÍÓÚÜÑÀÈÌÒÙÇáéíóúüñàèìòùç', 'AEIOUUNAEIOUCaeiouunaeiouc'),\n    '[^A-Za-z0-9]+', '_')), '_') AS fuel_type\n-- \"Gasolina 95 E5\" -> \"gasolina_95_e5\", \"Gasóleo Premium\" -> \"gasoleo_premium\"",
"lang": "sql",
"tag": "example"
}
]
},
{
"id": "sf-dbt--sources",
"short": "Sources & tests",
"title": "Sources and generic tests",
"sub": "Bronze is not built by dbt, so it is declared as a source. Columns get tests in YAML.",
"blocks": [
{
"t": "code",
"title": "models/bronze/_bronze__sources.yml",
"code": "version: 2\n\nsources:\n  - name: bronze\n    description: \"Raw data loaded from S3 with COPY INTO (Snowflake task). Never modified.\"\n    database: fuel_prices\n    schema: bronze\n    tables:\n      - name: geoportal_station_prices\n        description: \"Daily scrape of the Geoportal API, one JSON record per station in `raw`.\"\n        config:\n          loaded_at_field: _loaded_at\n          freshness:\n            warn_after: {count: 26, period: hour}\n            error_after: {count: 48, period: hour}\n        columns:\n          - name: raw\n            data_tests: [not_null]\n          - name: _source_file\n            data_tests: [not_null]\n\n      - name: provincial_petroleum_consumption\n        description: \"Monthly petroleum product consumption per province (CSV, ; delimiter).\"\n\n      - name: dgt_municipal_data\n        description: \"DGT municipal data: population, drivers and vehicle fleet (CSV, 57 columns).\"\n        columns:\n          - name: codigo_ine\n            data_tests: [not_null, unique]\n",
"lang": "yaml",
"tag": "repo",
"file": "dbt/models/bronze/_bronze__sources.yml"
},
{
"t": "table",
"head": [
"test",
"fails when"
],
"rows": [
[
"not_null",
"any row has NULL in the column"
],
[
"unique",
"any value appears twice"
],
[
"accepted_values",
"a value is outside the list (e.g. <code>brand_group</code> not in repsol / moeve / other). In dbt 1.10+ the list goes under <code>arguments:</code>."
],
[
"relationships",
"a foreign key has no match in the other table (fact → dimension)"
],
[
"singular test (tests/*.sql)",
"the query returns at least one row: you write any check as a SELECT of the bad rows"
],
[
"freshness (sources)",
"<code>_loaded_at</code> is older than 26 h (warn) or 48 h (error)"
]
]
},
{
"t": "why",
"title": "Tests are the gate",
"html": [
"Every test in the project is checked every day before the export. If silver suddenly had two prices for the same station and day, <code>assert_one_price_per_station_fuel_day</code> would fail, <code>BUILD_DBT</code> would fail, <code>EXPORT_WEB</code> would not run and the web would keep yesterday's correct data. You would get an email."
],
"tone": "s"
}
]
}
]
};
window.sfPages["sf-silver"] = {
"eyebrow": "step 4 · silver · clean entities",
"title": "Silver: clean, typed, one truth",
"lede": "Three models turn the raw JSON into tables you can trust: daily prices per station and fuel, the list of stations, and the history of real price changes.",
"tone": "s",
"steps": [
{
"id": "sf-silver--prices",
"short": "Daily prices",
"title": "silver_station_prices_daily",
"sub": "The heart of the project: one row per <b>station × fuel × day</b>. It is incremental, picks one scrape per day, unpivots the prices and applies every rule from the profiling.",
"blocks": [
{
"t": "flow",
"items": [
{
"k": "new_days",
"v": "days with rows loaded since the last run",
"c": "s"
},
{
"k": "source",
"v": "all bronze rows of those days",
"c": "s"
},
{
"k": "scrape_runs",
"v": "one row per Lambda run per day",
"c": "s"
},
{
"k": "canonical_runs",
"v": "keep the run closest to 05:00 UTC",
"c": "s"
},
{
"k": "stations",
"v": "rows of that run, duplicates removed",
"c": "s"
},
{
"k": "parsed",
"v": "FLATTEN prices → one row per fuel, typed",
"c": "s"
},
{
"k": "enriched",
"v": "coordinates, province, tax zone, category",
"c": "s"
},
{
"k": "final SELECT",
"v": "medians, outliers, freshness flags",
"c": "g"
}
]
},
{
"t": "code",
"title": "models/silver/silver_station_prices_daily.sql",
"code": "-- silver_station_prices_daily\n--\n-- Grain: one row per station x fuel type x scrape day.\n-- Answers: what price did each station have on each day?\n--\n-- * Parses the raw JSON (VARIANT) from bronze.\n-- * ONE scrape per day: if the Lambda ran more than once on the same day\n--   (e.g. a manual test), keeps the scrape closest to the scheduled time\n--   (var geoportal_scheduled_scrape_utc) and discards the rest.\n-- * Unpivots the `precios` object with LATERAL FLATTEN: one row per fuel.\n-- * Timestamps are Spanish local time (Europe/Madrid), TIMESTAMP_NTZ.\n-- * Incremental with delete+insert by scrape_date: any day that receives\n--   new bronze rows is rebuilt in full, so a late extra scrape can never\n--   create a second scrape for that day.\n-- * Rules from the bronze profiling (Postgres lab, steps 4.x):\n--   - brand: TRIM, '(SIN RÓTULO)' -> NULL                          (4.5c)\n--   - coordinates: 0,0 -> NULL, swapped lat/lon fixed             (4.12b)\n--   - province_code = first 2 digits of the postal code (INE)     (4.6b)\n--   - fuel_category / is_road_fuel: AdBlue and Gasoleo B apart    (4.2)\n--   - tax_zone: Canary Islands and Ceuta/Melilla have their own   (4.5c)\n--   - is_price_outlier: > 25% from the median of the same day,\n--     fuel and tax zone                                           (4.5, 4.5b, 4.5c)\n--   - days_since_report / is_stale (> 7 days)                     (4.11)\n\n{{ config(\n    materialized='incremental',\n    incremental_strategy='delete+insert',\n    unique_key='scrape_date',\n    on_schema_change='append_new_columns'\n) }}\n\n{% set scheduled_utc = var('geoportal_scheduled_scrape_utc', '05:00:00') %}\n\nWITH new_days AS (\n\n    -- Days with rows loaded since the last run (every day on a full build)\n    SELECT DISTINCT\n        CONVERT_TIMEZONE('Europe/Madrid', raw:scraped_at::TIMESTAMP_TZ)::DATE AS scrape_date\n    FROM {{ source('bronze', 'geoportal_station_prices') }}\n\n    {% if is_incremental() %}\n    WHERE _loaded_at > (SELECT MAX(_day_loaded_at) FROM {{ this }})\n    {% endif %}\n\n),\n\nsource AS (\n\n    -- ALL bronze rows of those days, so the choice below sees every scrape\n    SELECT\n        b.raw,\n        b._source_file,\n        b._loaded_at,\n        b.raw:scraped_at::TIMESTAMP_TZ                                            AS scraped_at_tz,\n        CONVERT_TIMEZONE('Europe/Madrid', b.raw:scraped_at::TIMESTAMP_TZ)::DATE   AS scrape_date\n    FROM {{ source('bronze', 'geoportal_station_prices') }} AS b\n    WHERE CONVERT_TIMEZONE('Europe/Madrid', b.raw:scraped_at::TIMESTAMP_TZ)::DATE\n          IN (SELECT scrape_date FROM new_days)\n\n),\n\nscrape_runs AS (\n\n    -- One row per Lambda run (distinct scraped_at) per day\n    SELECT\n        scrape_date,\n        scraped_at_tz,\n        COUNT(*) OVER (PARTITION BY scrape_date)                    AS scrapes_that_day,\n        MAX(MAX(_loaded_at)) OVER (PARTITION BY scrape_date)        AS day_loaded_at\n    FROM source\n    GROUP BY scrape_date, scraped_at_tz\n\n),\n\ncanonical_runs AS (\n\n    -- Keep the run closest to the scheduled time; earliest wins a tie\n    SELECT scrape_date, scraped_at_tz, scrapes_that_day, day_loaded_at\n    FROM scrape_runs\n    QUALIFY ROW_NUMBER() OVER (\n        PARTITION BY scrape_date\n        ORDER BY\n            ABS(DATEDIFF(\n                'minute',\n                '{{ scheduled_utc }}'::TIME,\n                TIME(CONVERT_TIMEZONE('UTC', scraped_at_tz))\n            )),\n            scraped_at_tz\n    ) = 1\n\n),\n\nstations AS (\n\n    -- Rows of the chosen run only; if the same file was loaded twice,\n    -- keep one copy of each station\n    SELECT\n        s.raw,\n        s._source_file,\n        s._loaded_at,\n        s.scraped_at_tz,\n        s.scrape_date,\n        c.scrapes_that_day,\n        c.day_loaded_at\n    FROM source AS s\n    JOIN canonical_runs AS c\n      ON  c.scrape_date   = s.scrape_date\n      AND c.scraped_at_tz = s.scraped_at_tz\n    QUALIFY ROW_NUMBER() OVER (\n        PARTITION BY s.raw:id::STRING, s.scraped_at_tz\n        ORDER BY s._loaded_at\n    ) = 1\n\n),\n\nparsed AS (\n\n    -- One row per station and fuel, typed\n    SELECT\n        -- day and station\n        s.scrape_date,\n        TRY_TO_NUMBER(s.raw:id::STRING)                                    AS station_id,\n        NULLIF(NULLIF(TRIM(s.raw:rotulo::STRING), ''), '(SIN RÓTULO)')     AS brand,\n        TRIM(s.raw:operador::STRING)                                       AS operator,\n        TRIM(s.raw:direccion::STRING)                                      AS address,\n        LPAD(TRIM(s.raw:cod_postal::STRING), 5, '0')                       AS postal_code,\n        INITCAP(TRIM(s.raw:provincia::STRING))                             AS province,\n        TRIM(s.raw:municipio::STRING)                                      AS municipality,\n        INITCAP(TRIM(s.raw:localidad::STRING))                             AS locality,\n        TRIM(s.raw:horario::STRING)                                        AS opening_hours,\n        TRY_TO_DOUBLE(REPLACE(s.raw:lat::STRING, ',', '.'))                AS lat_raw,\n        TRY_TO_DOUBLE(REPLACE(s.raw:lon::STRING, ',', '.'))                AS lon_raw,\n\n        -- fuel: one row per key of the `precios` object\n        f.key::STRING                                                      AS fuel_name,\n        {{ slugify('f.key::STRING') }}                                     AS fuel_type,\n        TRY_TO_DECIMAL(REPLACE(f.value:precio::STRING, ',', '.'), 6, 3)    AS price_eur_per_litre,\n        TRY_TO_TIMESTAMP_NTZ(\n            f.value:fecha::STRING || ' ' || f.value:hora::STRING,\n            'DD/MM/YYYY HH24:MI'\n        )                                                                  AS price_updated_at,\n\n        -- when it was scraped (Madrid local time)\n        CONVERT_TIMEZONE('Europe/Madrid', s.scraped_at_tz)::TIMESTAMP_NTZ  AS scraped_at,\n        s.scrapes_that_day,                                                -- > 1 = extra runs were discarded\n\n        -- lineage\n        s._source_file,\n        s._loaded_at,\n        s.day_loaded_at                                                    AS _day_loaded_at\n\n    FROM stations AS s,\n         LATERAL FLATTEN(input => s.raw:precios) AS f\n\n),\n\nenriched AS (\n\n    SELECT\n        p.*,\n\n        -- coordinates: 0,0 -> NULL, swapped lat/lon -> fixed (4.12b)\n        CASE\n            WHEN p.lat_raw = 0 AND p.lon_raw = 0 THEN NULL\n            WHEN p.lat_raw BETWEEN -18.5 AND 4.5\n             AND p.lon_raw BETWEEN 27 AND 44.5   THEN p.lon_raw\n            ELSE p.lat_raw\n        END                                                                AS latitude,\n        CASE\n            WHEN p.lat_raw = 0 AND p.lon_raw = 0 THEN NULL\n            WHEN p.lat_raw BETWEEN -18.5 AND 4.5\n             AND p.lon_raw BETWEEN 27 AND 44.5   THEN p.lat_raw\n            ELSE p.lon_raw\n        END                                                                AS longitude,\n\n        -- province and tax zone (4.6b, 4.5c)\n        LEFT(p.postal_code, 2)                                             AS province_code,\n        CASE\n            WHEN LEFT(p.postal_code, 2) IN ('35', '38') THEN 'canary_islands'\n            WHEN LEFT(p.postal_code, 2) IN ('51', '52') THEN 'ceuta_melilla'\n            ELSE 'mainland_balearics'\n        END                                                                AS tax_zone,\n\n        -- fuel classification (4.2)\n        CASE\n            WHEN p.fuel_type IN ('gasoleo_a', 'gasoleo_premium', 'gasoleo_b') THEN 'diesel'\n            WHEN p.fuel_type LIKE 'gasolina_%'                                THEN 'gasoline'\n            WHEN p.fuel_type = 'glp'                                          THEN 'lpg'\n            WHEN p.fuel_type = 'adblue'                                       THEN 'additive'\n        END                                                                AS fuel_category,\n        p.fuel_type NOT IN ('adblue', 'gasoleo_b')                         AS is_road_fuel,\n\n        -- freshness (4.11)\n        DATEDIFF('day', p.price_updated_at::DATE, p.scrape_date)           AS days_since_report\n\n    FROM parsed AS p\n\n)\n\nSELECT\n    -- day and station (original columns, unchanged)\n    scrape_date,\n    station_id,\n    brand,\n    operator,\n    address,\n    postal_code,\n    province,\n    municipality,\n    locality,\n    opening_hours,\n    latitude,\n    longitude,\n\n    -- fuel and price (original columns, unchanged)\n    fuel_name,\n    fuel_type,\n    price_eur_per_litre,\n    price_updated_at,\n    scraped_at,\n    scrapes_that_day,\n\n    -- new columns from the profiling\n    province_code,\n    tax_zone,\n    fuel_category,\n    is_road_fuel,\n    COALESCE(latitude BETWEEN 27 AND 44.5\n         AND longitude BETWEEN -18.5 AND 4.5, FALSE)                       AS has_valid_coordinates,\n    days_since_report,\n    days_since_report > 7                                                  AS is_stale,\n    ROUND(MEDIAN(price_eur_per_litre)\n          OVER (PARTITION BY scrape_date, fuel_type, tax_zone), 3)         AS median_price_zone,\n    ROUND((price_eur_per_litre\n           / NULLIF(MEDIAN(price_eur_per_litre) OVER (PARTITION BY scrape_date, fuel_type, tax_zone), 0)\n           - 1) * 100, 1)                                                  AS price_vs_median_pct,\n    COALESCE(ABS(price_eur_per_litre\n        / NULLIF(MEDIAN(price_eur_per_litre) OVER (PARTITION BY scrape_date, fuel_type, tax_zone), 0)\n        - 1) > 0.25, FALSE)                                                AS is_price_outlier,\n\n    -- lineage\n    _source_file,\n    _loaded_at,\n    _day_loaded_at\n\nFROM enriched\n",
"lang": "sql",
"tag": "repo",
"file": "dbt/models/silver/silver_station_prices_daily.sql"
},
{
"t": "h",
"html": "The incremental strategy"
},
{
"t": "p",
"html": "A normal table model rebuilds everything every day. With 4 million rows and growing, this model instead only rebuilds <b>the days that received new data</b>:"
},
{
"t": "list",
"items": [
"<code>materialized='incremental'</code>: the first run (or <code>--full-refresh</code>) builds everything; later runs only process new rows.",
"<code>{% if is_incremental() %}</code>: that <code>WHERE</code> is only added on incremental runs. It finds the days whose bronze rows were loaded after the newest <code>_day_loaded_at</code> already in the table (<code>{{ this }}</code> = this model's own table).",
"<code>incremental_strategy='delete+insert'</code> with <code>unique_key='scrape_date'</code>: dbt deletes those whole days from the table and inserts them again. A late second scrape of the same day therefore replaces the day instead of adding rows.",
"<code>on_schema_change='append_new_columns'</code>: adding a column to the model adds it to the table without a full rebuild."
]
},
{
"t": "h",
"html": "One scrape per day"
},
{
"t": "p",
"html": "If the Lambda ran twice on a day (a manual test, a retry), bronze has two copies of every station. <code>scrape_runs</code> lists each distinct <code>scraped_at</code>; <code>canonical_runs</code> keeps the one whose UTC time is closest to <code>var('geoportal_scheduled_scrape_utc')</code> (05:00), the earliest on a tie. <code>scrapes_that_day</code> stays in the table so you can see when extras were discarded, and the test <code>assert_one_scrape_per_day</code> guarantees it."
},
{
"t": "h",
"html": "LATERAL FLATTEN: the unpivot"
},
{
"t": "code",
"title": "Postgres vs Snowflake unpivot",
"code": "-- Postgres lab\nSELECT r.raw->>'id', p.key, p.value->>'precio'\nFROM bronze.geoportal_station_prices r,\n     jsonb_each(r.raw->'precios') AS p(key, value);\n\n-- Snowflake (this model)\nSELECT s.raw:id::STRING, f.key::STRING, f.value:precio::STRING\nFROM stations AS s,\n     LATERAL FLATTEN(input => s.raw:precios) AS f;\n-- FLATTEN returns one row per key of the object, with columns KEY, VALUE, PATH, INDEX...",
"lang": "sql",
"tag": "comparison"
},
{
"t": "h",
"html": "Every rule and where it comes from"
},
{
"t": "table",
"head": [
"column",
"rule",
"profiling step"
],
"rows": [
[
"brand",
"<code>TRIM</code>; empty or <code>(SIN RÓTULO)</code> → NULL",
"4.5c"
],
[
"price_eur_per_litre",
"decimal comma → dot, <code>TRY_TO_DECIMAL(…, 6, 3)</code>",
"—"
],
[
"price_updated_at",
"<code>fecha</code> + <code>hora</code> → timestamp, Madrid time",
"—"
],
[
"latitude / longitude",
"0,0 → NULL; lat and lon swapped when they fall in each other's range",
"4.12b"
],
[
"province_code",
"first two digits of the 5-digit postal code (INE)",
"4.6b"
],
[
"tax_zone",
"35/38 Canarias, 51/52 Ceuta/Melilla, rest mainland_balearics (different taxes, compared apart)",
"4.5c"
],
[
"fuel_category / is_road_fuel",
"AdBlue (additive) and Gasóleo B (agricultural) are not road fuels",
"4.2"
],
[
"median_price_zone",
"<code>MEDIAN() OVER (PARTITION BY scrape_date, fuel_type, tax_zone)</code>",
"4.5"
],
[
"is_price_outlier",
"more than 25% away from that median",
"4.5b"
],
[
"days_since_report / is_stale",
"days between the reported price and the scrape; stale after 7",
"4.11"
]
]
},
{
"t": "why",
"title": "Why the median and not the average",
"html": [
"A few stations publish absurd prices (0.001 € or 9.99 €). One of those moves the average a lot and the median almost nothing. Comparing each price with the median of its day, fuel and tax zone is what makes the outlier flag and the cheap/expensive colours of the app robust."
],
"tone": "s"
}
]
},
{
"id": "sf-silver--stations",
"short": "Stations",
"title": "silver_stations",
"sub": "One row per station ever seen, with its latest details and the brand group used by the app filter.",
"blocks": [
{
"t": "code",
"title": "models/silver/silver_stations.sql",
"code": "-- silver_stations\n--\n-- Grain: one row per station ever seen in silver_station_prices_daily.\n-- Answers: what are the latest details of each station, and when was it seen?\n--\n-- * Latest attributes (brand, address, coordinates...) from the newest scrape\n--   of each station (SCD type 1: history is not kept here).\n-- * first_seen / last_seen / days_seen: when the station appeared in the data.\n-- * Coordinates come already fixed from silver_station_prices_daily\n--   (0,0 -> NULL, swapped lat/lon), so a station that fixed its location in\n--   the Geoportal becomes valid on its own.\n-- * brand_group: the company behind the brand on the sign (rótulo), which is kept as is.\n--     repsol  -> REPSOL, CAMPSA, PETRONOR   (brands of the Repsol group)\n--     moeve   -> CEPSA, MOEVE               (Cepsa renamed itself Moeve; many signs still say Cepsa)\n--     other   -> everything else\n--   Matched on the normalized sign (uppercase, no accents). CAMPSA and PETRONOR must be whole\n--   words, so \"PETRONORA\" stays out; CEPSA, MOEVE and REPSOL never appear inside longer words.\n\n{{ config(materialized='table') }}\n\nWITH latest AS (\n\n    SELECT\n        station_id,\n        brand,\n        operator,\n        address,\n        postal_code,\n        province,\n        province_code,\n        tax_zone,\n        municipality,\n        locality,\n        opening_hours,\n        latitude,\n        longitude,\n        has_valid_coordinates\n    FROM {{ ref('silver_station_prices_daily') }}\n    QUALIFY ROW_NUMBER() OVER (\n        PARTITION BY station_id\n        ORDER BY scraped_at DESC, fuel_type\n    ) = 1\n\n),\n\nseen AS (\n\n    SELECT\n        station_id,\n        MIN(scrape_date)              AS first_seen,\n        MAX(scrape_date)              AS last_seen,\n        COUNT(DISTINCT scrape_date)   AS days_seen\n    FROM {{ ref('silver_station_prices_daily') }}\n    GROUP BY station_id\n\n)\n\nSELECT\n    l.*,\n    CASE\n        WHEN REGEXP_LIKE({{ normalize_text('l.brand') }}, '.*(CEPSA|MOEVE).*')                          THEN 'moeve'\n        WHEN REGEXP_LIKE({{ normalize_text('l.brand') }}, '.*REPSOL.*')                                 THEN 'repsol'\n        WHEN REGEXP_LIKE({{ normalize_text('l.brand') }}, '(.*[^A-Z])?(CAMPSA|PETRONOR)([^A-Z].*)?')    THEN 'repsol'\n        ELSE 'other'\n    END                             AS brand_group,\n    s.first_seen,\n    s.last_seen,\n    s.days_seen\nFROM latest AS l\nJOIN seen AS s\n  ON s.station_id = l.station_id\n",
"lang": "sql",
"tag": "repo",
"file": "dbt/models/silver/silver_stations.sql"
},
{
"t": "list",
"items": [
"<b>Latest attributes</b>: <code>QUALIFY ROW_NUMBER() OVER (PARTITION BY station_id ORDER BY scraped_at DESC) = 1</code> keeps the newest row of each station. <code>QUALIFY</code> filters on a window function without a subquery (Snowflake has it, Postgres does not).",
"<b>SCD type 1</b>: if a station changes its address, the old one is overwritten. Price history is kept elsewhere (<code>silver_price_changes</code>).",
"<b>first_seen / last_seen / days_seen</b> feed the lifecycle status of <code>dim_station</code>.",
"<b>brand_group</b>: regex on the normalised sign. CAMPSA and PETRONOR must be whole words (<code>(.*[^A-Z])?(CAMPSA|PETRONOR)([^A-Z].*)?</code>) so a station called \"PETRONORA\" is not counted as Repsol."
]
},
{
"t": "table",
"head": [
"brand_group",
"signs (rótulo)",
"stations (27/12)"
],
"rows": [
[
"repsol",
"REPSOL, CAMPSA, PETRONOR",
"3,068"
],
[
"moeve",
"CEPSA, MOEVE (Cepsa renamed itself Moeve)",
"1,228"
],
[
"other",
"everything else",
"7,100"
]
]
}
]
},
{
"id": "sf-silver--changes",
"short": "Price changes",
"title": "silver_price_changes",
"sub": "One row per <b>real</b> price change, with how long each price lasted. A Type-2 slowly changing dimension built with window functions.",
"blocks": [
{
"t": "code",
"title": "models/silver/silver_price_changes.sql",
"code": "-- silver_price_changes\n--\n-- Grain: one row per REAL price change per station x fuel type.\n-- Answers: when did a price change, by how much, and how long did it last?\n--\n-- Based on price_updated_at (when the station reported the price), not on\n-- scraped_at (when we observed it): the same price is seen on many daily\n-- scrapes until the station changes it.\n-- Both timestamps are Madrid local time (TIMESTAMP_NTZ).\n\n{{ config(materialized='table') }}\n\nWITH observations AS (\n\n    SELECT station_id, fuel_type, fuel_name, price_eur_per_litre, price_updated_at, scraped_at\n    FROM {{ ref('silver_station_prices_daily') }}\n    WHERE price_updated_at IS NOT NULL\n      AND price_eur_per_litre IS NOT NULL\n\n),\n\nprice_events AS (\n\n    -- 1. One event per reported price (collapses repeated daily scrapes)\n    SELECT\n        station_id,\n        fuel_type,\n        ANY_VALUE(fuel_name)   AS fuel_name,\n        price_updated_at,\n        price_eur_per_litre,\n        MIN(scraped_at)        AS first_seen_at,\n        MAX(scraped_at)        AS last_seen_at,\n        COUNT(*)               AS times_observed\n    FROM observations\n    GROUP BY station_id, fuel_type, price_updated_at, price_eur_per_litre\n\n),\n\nwith_previous AS (\n\n    -- 2. Previous reported price; first_seen_at breaks same-timestamp ties\n    SELECT\n        *,\n        LAG(price_eur_per_litre) OVER (\n            PARTITION BY station_id, fuel_type\n            ORDER BY price_updated_at, first_seen_at\n        ) AS previous_price\n    FROM price_events\n\n),\n\nchanges AS (\n\n    -- 3. Keep real changes only. Re-reporting the same price is an\n    --    \"update\", not a \"change\". The first known price is kept.\n    SELECT *\n    FROM with_previous\n    WHERE price_eur_per_litre IS DISTINCT FROM previous_price\n\n),\n\nwith_validity AS (\n\n    -- 4. Start of the next and previous change (SCD2 validity)\n    SELECT\n        *,\n        LEAD(price_updated_at) OVER (\n            PARTITION BY station_id, fuel_type\n            ORDER BY price_updated_at, first_seen_at\n        ) AS next_change_at,\n        LAG(price_updated_at) OVER (\n            PARTITION BY station_id, fuel_type\n            ORDER BY price_updated_at, first_seen_at\n        ) AS previous_change_at\n    FROM changes\n\n)\n\nSELECT\n    -- key\n    station_id,\n    fuel_type,\n    fuel_name,\n\n    -- change metrics\n    previous_price,\n    price_eur_per_litre                                           AS price,\n    price_eur_per_litre - previous_price                          AS price_change,\n    ROUND((price_eur_per_litre - previous_price)\n          / NULLIF(previous_price, 0) * 100, 2)                   AS price_change_pct,\n    CASE\n        WHEN previous_price IS NULL               THEN 'initial'\n        WHEN price_eur_per_litre > previous_price THEN 'up'\n        ELSE 'down'\n    END                                                           AS direction,\n\n    -- validity (SCD2): valid_to NULL = still in force\n    price_updated_at                                              AS valid_from,\n    next_change_at                                                AS valid_to,\n    next_change_at IS NULL                                        AS is_current,\n    DATEDIFF('day', previous_change_at, price_updated_at)         AS days_at_previous_price,\n\n    -- pipeline quality (both timestamps are Madrid local time)\n    first_seen_at,\n    last_seen_at,\n    times_observed,\n    DATEDIFF('hour', price_updated_at, first_seen_at)             AS detection_lag_hours,\n\n    -- data quality: jumps > 15 % are usually source errors (flagged, not removed)\n    COALESCE(\n        ABS((price_eur_per_litre - previous_price) / NULLIF(previous_price, 0)) > 0.15,\n        FALSE\n    )                                                             AS is_suspicious\n\nFROM with_validity\n",
"lang": "sql",
"tag": "repo",
"file": "dbt/models/silver/silver_price_changes.sql"
},
{
"t": "olist",
"items": [
"<b>price_events</b>: the daily scrapes show the same price again and again until the station changes it. Grouping by <code>price_updated_at</code> + price collapses them into one event.",
"<b>with_previous</b>: <code>LAG()</code> brings the previous price of the same station and fuel.",
"<b>changes</b>: <code>IS DISTINCT FROM</code> keeps rows whose price differs from the previous one (NULL-safe, so the first price is kept as <code>initial</code>).",
"<b>with_validity</b>: <code>LEAD()</code> gives when the next change started → <code>valid_to</code>. <code>valid_to IS NULL</code> means the price is still in force."
]
},
{
"t": "note",
"kind": "tip",
"title": "Questions this table answers",
"html": [
"How often does a station change prices? Do prices go up on Fridays? How many hours after a change does our scraper see it (<code>detection_lag_hours</code>)? Which jumps over 15% look like typos (<code>is_suspicious</code>)?"
]
}
]
},
{
"id": "sf-silver--yml",
"short": "Silver tests",
"title": "Silver documentation and tests",
"sub": "Every column is described and the important ones are tested. dbt can turn these descriptions into a documentation site (<code>dbt docs generate</code>).",
"blocks": [
{
"t": "code",
"title": "models/silver/_silver__models.yml",
"code": "version: 2\n\nmodels:\n  - name: silver_station_prices_daily\n    description: >\n      Daily fuel prices per station: one row per station, fuel type and scrape day.\n      If the Lambda ran more than once on a day, only the scrape closest to the\n      scheduled time (var geoportal_scheduled_scrape_utc) is kept.\n      Timestamps in Europe/Madrid local time.\n      Cleaning and flags follow the bronze profiling (Postgres lab, steps 4.x).\n    columns:\n      - name: scrape_date\n        description: \"Day of the scrape (Madrid local date). Incremental key.\"\n        data_tests: [not_null]\n      - name: station_id\n        description: \"Geoportal station ID.\"\n        data_tests: [not_null]\n      - name: brand\n        description: \"Station brand, trimmed. NULL when the source says '(SIN RÓTULO)'.\"\n      - name: postal_code\n        description: \"Postal code, 5 digits.\"\n      - name: latitude\n        description: \"Latitude. NULL when the source sends 0,0; fixed when lat/lon arrive swapped.\"\n      - name: longitude\n        description: \"Longitude. NULL when the source sends 0,0; fixed when lat/lon arrive swapped.\"\n      - name: fuel_type\n        description: \"Fuel slug, e.g. gasolina_95_e5, gasoleo_a.\"\n        data_tests:\n          - not_null\n          - accepted_values:\n              arguments:\n                values: ['gasoleo_a', 'gasoleo_premium', 'gasoleo_b', 'gasolina_95_e5',\n                         'gasolina_95_e10', 'gasolina_98_e5', 'glp', 'adblue']\n      - name: price_eur_per_litre\n        description: \"Price in EUR per litre.\"\n        data_tests: [not_null]\n      - name: price_updated_at\n        description: \"When the station reported this price (Madrid local time).\"\n        data_tests: [not_null]\n      - name: scraped_at\n        description: \"When the scraper observed it (Madrid local time).\"\n        data_tests: [not_null]\n      - name: scrapes_that_day\n        description: \"Number of Lambda runs that day in bronze. > 1 means extra runs were discarded.\"\n      - name: province_code\n        description: \"INE province code: first 2 digits of the postal code (01-52).\"\n        data_tests:\n          - not_null\n          - accepted_values:\n              arguments:\n                values: ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24', '25', '26', '27', '28', '29', '30', '31', '32', '33', '34', '35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46', '47', '48', '49', '50', '51', '52']\n      - name: tax_zone\n        description: \"mainland_balearics, canary_islands or ceuta_melilla. Prices are compared within their zone.\"\n        data_tests:\n          - not_null\n          - accepted_values:\n              arguments:\n                values: ['mainland_balearics', 'canary_islands', 'ceuta_melilla']\n      - name: fuel_category\n        description: \"diesel, gasoline, lpg or additive.\"\n        data_tests:\n          - not_null\n          - accepted_values:\n              arguments:\n                values: ['diesel', 'gasoline', 'lpg', 'additive']\n      - name: is_road_fuel\n        description: \"FALSE for AdBlue (additive) and Gasoleo B (agricultural). Left out of price averages.\"\n        data_tests: [not_null]\n      - name: has_valid_coordinates\n        description: \"TRUE when the station falls inside Spain (Canary Islands included).\"\n        data_tests: [not_null]\n      - name: days_since_report\n        description: \"Days between the station's report (price_updated_at) and the scrape.\"\n        data_tests: [not_null]\n      - name: is_stale\n        description: \"TRUE when the price was reported more than 7 days before the scrape.\"\n      - name: median_price_zone\n        description: \"Median price of the same fuel, day and tax zone.\"\n      - name: price_vs_median_pct\n        description: \"Percentage difference from median_price_zone.\"\n      - name: is_price_outlier\n        description: \"TRUE when the price is more than 25% from median_price_zone. Flagged, not removed.\"\n        data_tests: [not_null]\n\n  - name: silver_stations\n    description: >\n      One row per station ever seen, with its latest attributes (SCD type 1)\n      and when it was first and last seen in the daily prices.\n    columns:\n      - name: station_id\n        description: \"Geoportal station ID.\"\n        data_tests: [not_null, unique]\n      - name: province_code\n        description: \"INE province code (01-52).\"\n        data_tests: [not_null]\n      - name: has_valid_coordinates\n        description: \"FALSE when the station's latest coordinates are missing or outside Spain.\"\n        data_tests: [not_null]\n      - name: brand_group\n        description: \"Company behind the sign: repsol (Repsol, Campsa, Petronor), moeve (Cepsa, Moeve) or other.\"\n        data_tests:\n          - not_null\n          - accepted_values:\n              arguments:\n                values: ['repsol', 'moeve', 'other']\n      - name: first_seen\n        description: \"First scrape day the station appears.\"\n        data_tests: [not_null]\n      - name: last_seen\n        description: \"Last scrape day the station appears.\"\n        data_tests: [not_null]\n      - name: days_seen\n        description: \"Number of scrape days the station appears.\"\n\n  - name: silver_price_changes\n    description: >\n      One row per real price change per station and fuel, with its validity\n      period (SCD Type 2). Based on price_updated_at (when the station reported\n      the price), not on the scrape date. Timestamps in Europe/Madrid local time.\n    columns:\n      - name: station_id\n        description: \"Geoportal station ID.\"\n        data_tests: [not_null]\n      - name: fuel_type\n        description: \"Fuel slug, e.g. gasolina_95_e5.\"\n        data_tests: [not_null]\n      - name: price\n        description: \"Price in EUR per litre from valid_from.\"\n        data_tests: [not_null]\n      - name: previous_price\n        description: \"Price before this change. NULL for the first known price.\"\n      - name: direction\n        description: \"initial (first known price), up or down.\"\n        data_tests:\n          - accepted_values:\n              arguments:\n                values: ['initial', 'up', 'down']\n      - name: valid_from\n        description: \"When this price started (reported by the station).\"\n        data_tests: [not_null]\n      - name: valid_to\n        description: \"When the next change started. NULL = still in force.\"\n      - name: is_current\n        description: \"TRUE for the price in force today.\"\n      - name: detection_lag_hours\n        description: \"Hours between the station reporting the price and the scraper first seeing it.\"\n      - name: is_suspicious\n        description: \"TRUE for jumps above 15 %, usually source errors. Flagged, not removed.\"\n",
"lang": "yaml",
"tag": "repo",
"file": "dbt/models/silver/_silver__models.yml"
},
{
"t": "code",
"title": "Singular tests on silver",
"code": "-- tests/assert_one_price_per_station_fuel_day.sql\n-- Fails if a station has more than one price for the same fuel and day.\nSELECT\n    scrape_date,\n    station_id,\n    fuel_type,\n    COUNT(*) AS rows_\nFROM {{ ref('silver_station_prices_daily') }}\nGROUP BY scrape_date, station_id, fuel_type\nHAVING COUNT(*) > 1\n\n-- tests/assert_one_scrape_per_day.sql\n-- Fails if any day in silver has more than one scrape.\nSELECT\n    scrape_date,\n    COUNT(DISTINCT scraped_at) AS scrapes_in_silver\nFROM {{ ref('silver_station_prices_daily') }}\nGROUP BY scrape_date\nHAVING COUNT(DISTINCT scraped_at) > 1\n\n-- tests/assert_days_since_report_not_negative.sql\n-- Fails if a station reported a price after the day it was scraped.\nSELECT\n    scrape_date,\n    station_id,\n    fuel_type,\n    price_updated_at,\n    days_since_report\nFROM {{ ref('silver_station_prices_daily') }}\nWHERE days_since_report < 0\n\n-- tests/assert_one_current_price_per_station_fuel.sql\n-- Fails if a station has more than one price in force for the same fuel.\nSELECT\n    station_id,\n    fuel_type,\n    COUNT(*) AS current_prices\nFROM {{ ref('silver_price_changes') }}\nWHERE is_current\nGROUP BY station_id, fuel_type\nHAVING COUNT(*) > 1\n",
"lang": "sql",
"tag": "dbt/tests",
"hint": "A singular test is a SELECT of the rows that should not exist. Zero rows = pass."
}
]
}
]
};
window.sfPages["sf-gold"] = {
"eyebrow": "step 5 · gold · ready to consume",
"title": "Gold: star schema, OBT and marts",
"lede": "Gold is shaped for reading. A star schema keeps one truth, a One Big Table makes it easy to query, and small marts give each consumer exactly what it needs.",
"tone": "g",
"steps": [
{
"id": "sf-gold--star",
"short": "Star schema",
"title": "The star schema",
"sub": "One fact table of keys and measures, surrounded by dimensions that describe them.",
"blocks": [
{
"t": "cards",
"items": [
{
"k": "dim_date",
"v": "One row per calendar day, including days without a file (<code>has_data = FALSE</code>), so charts never skip a day.",
"c": "g"
},
{
"k": "dim_station",
"v": "One row per station with latest details, brand_group and lifecycle_status.",
"c": "g"
},
{
"k": "dim_fuel",
"v": "One row per fuel: name, category, is_road_fuel.",
"c": "g"
},
{
"k": "dim_province",
"v": "The 52 INE provinces with clean names, autonomous community, tax zone and station count.",
"c": "g"
},
{
"k": "fact_fuel_prices_daily",
"v": "One row per day × station × fuel: only keys and measures.",
"c": "o"
}
]
},
{
"t": "code",
"title": "models/gold/fact_fuel_prices_daily.sql",
"code": "-- fact_fuel_prices_daily\n--\n-- Grain: one row per day, station and fuel. Keys + measures only;\n-- descriptions live in the dimensions.\n\nSELECT\n    scrape_date            AS date,            -- FK dim_date\n    station_id,                                -- FK dim_station\n    fuel_type,                                 -- FK dim_fuel\n    province_code,                             -- FK dim_province\n    price_eur_per_litre,\n    median_price_zone,\n    price_vs_median_pct,\n    price_updated_at,\n    days_since_report,\n    is_stale,\n    is_price_outlier\nFROM {{ ref('silver_station_prices_daily') }}\n",
"lang": "sql",
"tag": "repo",
"file": "dbt/models/gold/fact_fuel_prices_daily.sql"
},
{
"t": "code",
"title": "models/gold/dim_station.sql",
"code": "-- dim_station\n--\n-- Grain: one row per station ever seen, with its latest attributes and its\n-- lifecycle in the data. A closed station and one that stopped reporting\n-- look the same (both disappear from the Geoportal), so the status names\n-- what can be seen:\n--   active            present every day\n--   intermittent      present on the last day, with gaps\n--   new               first seen after the first day\n--   missing_recently  absent for up to 3 days\n--   gone              absent for more than 3 days\n\nWITH bounds AS (\n    SELECT\n        MIN(scrape_date)              AS first_day,\n        MAX(scrape_date)              AS last_day,\n        COUNT(DISTINCT scrape_date)   AS days_with_data\n    FROM {{ ref('silver_station_prices_daily') }}\n)\n\nSELECT\n    s.station_id,\n    s.brand,\n    s.brand_group,\n    s.operator,\n    s.address,\n    s.locality,\n    s.municipality,\n    s.province_code,\n    s.postal_code,\n    s.latitude,\n    s.longitude,\n    s.has_valid_coordinates,\n    s.opening_hours,\n    s.first_seen,\n    s.last_seen,\n    s.days_seen,\n    ROUND(s.days_seen / b.days_with_data * 100, 1)   AS presence_pct,\n    CASE\n        WHEN s.last_seen < DATEADD('day', -3, b.last_day) THEN 'gone'\n        WHEN s.last_seen < b.last_day                     THEN 'missing_recently'\n        WHEN s.first_seen > b.first_day                   THEN 'new'\n        WHEN s.days_seen < b.days_with_data               THEN 'intermittent'\n        ELSE 'active'\n    END                                              AS lifecycle_status\nFROM {{ ref('silver_stations') }} AS s\nCROSS JOIN bounds AS b\n",
"lang": "sql",
"tag": "repo",
"file": "dbt/models/gold/dim_station.sql"
},
{
"t": "code",
"title": "models/gold/dim_date.sql",
"code": "-- dim_date\n--\n-- Grain: one row per calendar day between the first and last scrape,\n-- including days with no file (has_data = FALSE), so charts keep every day.\n\nWITH bounds AS (\n    SELECT MIN(scrape_date) AS first_day, MAX(scrape_date) AS last_day\n    FROM {{ ref('silver_station_prices_daily') }}\n),\n\nnumbered AS (\n    SELECT DATEADD('day', ROW_NUMBER() OVER (ORDER BY SEQ4()) - 1, b.first_day) AS day_date,\n           b.last_day\n    FROM TABLE(GENERATOR(ROWCOUNT => 3660)), bounds AS b\n),\n\ndays AS (\n    SELECT day_date AS date\n    FROM numbered\n    WHERE day_date <= last_day\n),\n\nloaded AS (\n    SELECT DISTINCT scrape_date\n    FROM {{ ref('silver_station_prices_daily') }}\n)\n\nSELECT\n    d.date,\n    YEAR(d.date)                               AS year,\n    MONTH(d.date)                              AS month,\n    TO_CHAR(d.date, 'YYYY-MM')                 AS year_month,\n    WEEKISO(d.date)                            AS iso_week,\n    DAYOFWEEKISO(d.date)                       AS day_of_week,     -- 1 = Monday\n    DAYNAME(d.date)                            AS day_name,\n    DAYOFWEEKISO(d.date) IN (6, 7)             AS is_weekend,\n    l.scrape_date IS NOT NULL                  AS has_data\nFROM days AS d\nLEFT JOIN loaded AS l\n  ON l.scrape_date = d.date\n",
"lang": "sql",
"tag": "repo",
"hint": "<code>GENERATOR(ROWCOUNT =&gt; 3660)</code> makes 3,660 empty rows (10 years); <code>ROW_NUMBER()</code> turns them into consecutive days from the first scrape, cut at the last one. The Snowflake way to build a calendar.",
"file": "dbt/models/gold/dim_date.sql"
},
{
"t": "code",
"title": "models/gold/dim_fuel.sql",
"code": "-- dim_fuel\n--\n-- Grain: one row per fuel type.\n\nSELECT\n    fuel_type,\n    ANY_VALUE(fuel_name)       AS fuel_name,\n    ANY_VALUE(fuel_category)   AS fuel_category,\n    ANY_VALUE(is_road_fuel)    AS is_road_fuel\nFROM {{ ref('silver_station_prices_daily') }}\nGROUP BY fuel_type\n",
"lang": "sql",
"tag": "repo",
"file": "dbt/models/gold/dim_fuel.sql"
},
{
"t": "code",
"title": "models/gold/dim_province.sql",
"code": "-- dim_province\n--\n-- Grain: one row per province (INE code), with a clean display name,\n-- its autonomous community and tax zone. Joins to silver on province_code.\n\nWITH provinces AS (\n    SELECT column1 AS province_code, column2 AS province_name, column3 AS autonomous_community\n    FROM VALUES\n        ('01', 'Araba/Álava', 'País Vasco'),\n        ('02', 'Albacete', 'Castilla-La Mancha'),\n        ('03', 'Alicante/Alacant', 'Comunitat Valenciana'),\n        ('04', 'Almería', 'Andalucía'),\n        ('05', 'Ávila', 'Castilla y León'),\n        ('06', 'Badajoz', 'Extremadura'),\n        ('07', 'Illes Balears', 'Illes Balears'),\n        ('08', 'Barcelona', 'Cataluña'),\n        ('09', 'Burgos', 'Castilla y León'),\n        ('10', 'Cáceres', 'Extremadura'),\n        ('11', 'Cádiz', 'Andalucía'),\n        ('12', 'Castellón/Castelló', 'Comunitat Valenciana'),\n        ('13', 'Ciudad Real', 'Castilla-La Mancha'),\n        ('14', 'Córdoba', 'Andalucía'),\n        ('15', 'A Coruña', 'Galicia'),\n        ('16', 'Cuenca', 'Castilla-La Mancha'),\n        ('17', 'Girona', 'Cataluña'),\n        ('18', 'Granada', 'Andalucía'),\n        ('19', 'Guadalajara', 'Castilla-La Mancha'),\n        ('20', 'Gipuzkoa', 'País Vasco'),\n        ('21', 'Huelva', 'Andalucía'),\n        ('22', 'Huesca', 'Aragón'),\n        ('23', 'Jaén', 'Andalucía'),\n        ('24', 'León', 'Castilla y León'),\n        ('25', 'Lleida', 'Cataluña'),\n        ('26', 'La Rioja', 'La Rioja'),\n        ('27', 'Lugo', 'Galicia'),\n        ('28', 'Madrid', 'Comunidad de Madrid'),\n        ('29', 'Málaga', 'Andalucía'),\n        ('30', 'Murcia', 'Región de Murcia'),\n        ('31', 'Navarra', 'Comunidad Foral de Navarra'),\n        ('32', 'Ourense', 'Galicia'),\n        ('33', 'Asturias', 'Principado de Asturias'),\n        ('34', 'Palencia', 'Castilla y León'),\n        ('35', 'Las Palmas', 'Canarias'),\n        ('36', 'Pontevedra', 'Galicia'),\n        ('37', 'Salamanca', 'Castilla y León'),\n        ('38', 'Santa Cruz de Tenerife', 'Canarias'),\n        ('39', 'Cantabria', 'Cantabria'),\n        ('40', 'Segovia', 'Castilla y León'),\n        ('41', 'Sevilla', 'Andalucía'),\n        ('42', 'Soria', 'Castilla y León'),\n        ('43', 'Tarragona', 'Cataluña'),\n        ('44', 'Teruel', 'Aragón'),\n        ('45', 'Toledo', 'Castilla-La Mancha'),\n        ('46', 'Valencia/València', 'Comunitat Valenciana'),\n        ('47', 'Valladolid', 'Castilla y León'),\n        ('48', 'Bizkaia', 'País Vasco'),\n        ('49', 'Zamora', 'Castilla y León'),\n        ('50', 'Zaragoza', 'Aragón'),\n        ('51', 'Ceuta', 'Ceuta'),\n        ('52', 'Melilla', 'Melilla')\n),\n\nstations AS (\n    SELECT province_code, COUNT(*) AS stations\n    FROM {{ ref('silver_stations') }}\n    GROUP BY province_code\n)\n\nSELECT\n    p.province_code,\n    p.province_name,\n    p.autonomous_community,\n    CASE\n        WHEN p.province_code IN ('35', '38') THEN 'canary_islands'\n        WHEN p.province_code IN ('51', '52') THEN 'ceuta_melilla'\n        ELSE 'mainland_balearics'\n    END                              AS tax_zone,\n    COALESCE(s.stations, 0)          AS stations\nFROM provinces AS p\nLEFT JOIN stations AS s\n  ON s.province_code = p.province_code\n",
"lang": "sql",
"tag": "repo",
"hint": "The province list is typed in as <code>VALUES</code>: 52 rows that never change do not need a seed file or a source.",
"file": "dbt/models/gold/dim_province.sql"
}
]
},
{
"id": "sf-gold--obt",
"short": "OBT",
"title": "The One Big Table",
"sub": "The fact joined with every dimension, flat. Built from the star, so both always agree.",
"blocks": [
{
"t": "code",
"title": "models/gold/obt_fuel_prices_daily.sql",
"code": "-- obt_fuel_prices_daily\n--\n-- One Big Table: the fact joined with every dimension, flat.\n-- Built from the star schema, so both always agree. The marts read from here.\n\nSELECT\n    -- date\n    f.date,\n    d.year, d.month, d.year_month, d.iso_week, d.day_name, d.is_weekend,\n    -- station\n    f.station_id,\n    s.brand, s.brand_group, s.operator, s.address, s.municipality, s.postal_code,\n    s.latitude, s.longitude, s.has_valid_coordinates, s.lifecycle_status,\n    -- province\n    f.province_code,\n    p.province_name, p.autonomous_community, p.tax_zone,\n    -- fuel\n    f.fuel_type,\n    fu.fuel_name, fu.fuel_category, fu.is_road_fuel,\n    -- measures and flags\n    f.price_eur_per_litre,\n    f.median_price_zone,\n    f.price_vs_median_pct,\n    f.price_updated_at,\n    f.days_since_report,\n    f.is_stale,\n    f.is_price_outlier\nFROM {{ ref('fact_fuel_prices_daily') }} AS f\nJOIN {{ ref('dim_date') }}     AS d  ON d.date = f.date\nJOIN {{ ref('dim_station') }}  AS s  ON s.station_id = f.station_id\nJOIN {{ ref('dim_province') }} AS p  ON p.province_code = f.province_code\nJOIN {{ ref('dim_fuel') }}     AS fu ON fu.fuel_type = f.fuel_type\n",
"lang": "sql",
"tag": "repo",
"file": "dbt/models/gold/obt_fuel_prices_daily.sql"
},
{
"t": "why",
"title": "Star and OBT, both on purpose",
"html": [
"The <b>star</b> is the model: each description lives once, in its dimension. The <b>OBT</b> is the star pre-joined: wide and repetitive, but any question is a single <code>SELECT … FROM obt WHERE …</code>, which columnar warehouses like Snowflake handle very well. Every mart reads from the OBT, and the test <code>assert_obt_rows_match_fact</code> checks that no join lost or duplicated a row (about 4.1 million rows on 27/12)."
],
"tone": "g"
},
{
"t": "code",
"title": "tests/assert_obt_rows_match_fact.sql",
"code": "-- Fails if the One Big Table lost or gained rows in its joins.\nSELECT\n    (SELECT COUNT(*) FROM {{ ref('obt_fuel_prices_daily') }})  AS obt_rows,\n    (SELECT COUNT(*) FROM {{ ref('fact_fuel_prices_daily') }}) AS fact_rows\nWHERE obt_rows <> fact_rows\n",
"lang": "sql",
"tag": "dbt/tests"
}
]
},
{
"id": "sf-gold--marts",
"short": "Marts",
"title": "Marts: one table per use",
"sub": "Small tables shaped for one consumer each. The web app reads <code>fact_current_prices</code> through the web documents.",
"blocks": [
{
"t": "code",
"title": "models/gold/fact_current_prices.sql · feeds the map",
"code": "-- fact_current_prices  (mart · feeds the map)\n--\n-- Grain: one row per station and fuel, with its latest observed price.\n-- Stations that left keep their last price: filter on is_latest_day.\n\nSELECT\n    station_id, brand, brand_group, address, municipality, province_code, province_name, autonomous_community,\n    latitude, longitude, has_valid_coordinates, lifecycle_status,\n    fuel_type, fuel_name, fuel_category, is_road_fuel,\n    price_eur_per_litre, median_price_zone, price_vs_median_pct, is_price_outlier,\n    price_updated_at, days_since_report, is_stale,\n    date                                                              AS observed_on,\n    date = (SELECT MAX(date) FROM {{ ref('fact_fuel_prices_daily') }}) AS is_latest_day\nFROM {{ ref('obt_fuel_prices_daily') }}\nQUALIFY ROW_NUMBER() OVER (PARTITION BY station_id, fuel_type ORDER BY date DESC) = 1\n",
"lang": "sql",
"tag": "repo",
"hint": "Latest price of each station and fuel. A station that disappeared keeps its last price, so consumers filter on <code>is_latest_day</code>.",
"file": "dbt/models/gold/fact_current_prices.sql"
},
{
"t": "code",
"title": "models/gold/agg_daily_prices_by_province.sql · feeds charts",
"code": "-- agg_daily_prices_by_province  (mart · feeds the charts)\n--\n-- Grain: one row per day, province and road fuel. Outliers, AdBlue and\n-- Gasoleo B are left out, so every chart uses the same definition.\n\nSELECT\n    date,\n    province_code,\n    province_name,\n    autonomous_community,\n    fuel_type,\n    fuel_name,\n    COUNT(*)                              AS stations,\n    ROUND(MEDIAN(price_eur_per_litre), 3) AS median_price,\n    ROUND(AVG(price_eur_per_litre), 3)    AS avg_price,\n    MIN(price_eur_per_litre)              AS min_price,\n    MAX(price_eur_per_litre)              AS max_price\nFROM {{ ref('obt_fuel_prices_daily') }}\nWHERE is_road_fuel\n  AND NOT is_price_outlier\nGROUP BY date, province_code, province_name, autonomous_community, fuel_type, fuel_name\n",
"lang": "sql",
"tag": "repo",
"file": "dbt/models/gold/agg_daily_prices_by_province.sql"
},
{
"t": "code",
"title": "models/gold/fact_station_reporting_compliance.sql · CNMC angle",
"code": "-- fact_station_reporting_compliance  (mart · CNMC angle)\n--\n-- Grain: one row per station present on the latest day.\n-- A station is \"not reporting\" when even its freshest price is over 7 days old\n-- (stations must report at least every Monday).\n\nSELECT\n    station_id,\n    brand,\n    municipality,\n    province_code,\n    province_name,\n    autonomous_community,\n    MAX(price_updated_at)        AS last_reported_at,\n    MIN(days_since_report)       AS days_since_last_report,\n    MIN(days_since_report) > 7   AS is_not_reporting\nFROM {{ ref('obt_fuel_prices_daily') }}\nWHERE date = (SELECT MAX(date) FROM {{ ref('fact_fuel_prices_daily') }})\nGROUP BY station_id, brand, municipality, province_code, province_name, autonomous_community\n",
"lang": "sql",
"tag": "repo",
"file": "dbt/models/gold/fact_station_reporting_compliance.sql"
},
{
"t": "code",
"title": "tests/assert_one_current_price_per_station_fuel_mart.sql",
"code": "-- Fails if the map mart has more than one price for a station and fuel.\nSELECT station_id, fuel_type, COUNT(*) AS prices\nFROM {{ ref('fact_current_prices') }}\nGROUP BY station_id, fuel_type\nHAVING COUNT(*) > 1\n",
"lang": "sql",
"tag": "dbt/tests"
}
]
},
{
"id": "sf-gold--yml",
"short": "Gold tests",
"title": "Gold tests: keys and relationships",
"sub": "Each dimension has a unique, not-null key; each foreign key of the fact must exist in its dimension.",
"blocks": [
{
"t": "code",
"title": "models/gold/_gold__models.yml",
"code": "version: 2\n\nmodels:\n  - name: dim_date\n    description: \"One row per calendar day between the first and last scrape; has_data = FALSE marks days without a file.\"\n    columns:\n      - name: date\n        data_tests: [not_null, unique]\n\n  - name: dim_fuel\n    description: \"One row per fuel with its category and whether it is a road fuel.\"\n    columns:\n      - name: fuel_type\n        data_tests: [not_null, unique]\n      - name: fuel_category\n        data_tests:\n          - accepted_values:\n              arguments:\n                values: ['diesel', 'gasoline', 'lpg', 'additive']\n\n  - name: dim_province\n    description: \"One row per province (INE code) with a clean name, autonomous community and tax zone.\"\n    columns:\n      - name: province_code\n        data_tests: [not_null, unique]\n      - name: tax_zone\n        data_tests:\n          - accepted_values:\n              arguments:\n                values: ['mainland_balearics', 'canary_islands', 'ceuta_melilla']\n\n  - name: dim_station\n    description: \"One row per station ever seen, latest attributes and lifecycle_status.\"\n    columns:\n      - name: station_id\n        data_tests: [not_null, unique]\n      - name: lifecycle_status\n        data_tests:\n          - accepted_values:\n              arguments:\n                values: ['active', 'intermittent', 'new', 'missing_recently', 'gone']\n      - name: brand_group\n        data_tests:\n          - not_null\n          - accepted_values:\n              arguments:\n                values: ['repsol', 'moeve', 'other']\n\n  - name: fact_fuel_prices_daily\n    description: \"The fact: one row per day, station and fuel. Keys and measures only.\"\n    columns:\n      - name: date\n        data_tests:\n          - not_null\n          - relationships:\n              arguments:\n                to: ref('dim_date')\n                field: date\n      - name: station_id\n        data_tests:\n          - not_null\n          - relationships:\n              arguments:\n                to: ref('dim_station')\n                field: station_id\n      - name: fuel_type\n        data_tests:\n          - not_null\n          - relationships:\n              arguments:\n                to: ref('dim_fuel')\n                field: fuel_type\n      - name: province_code\n        data_tests:\n          - not_null\n          - relationships:\n              arguments:\n                to: ref('dim_province')\n                field: province_code\n      - name: price_eur_per_litre\n        data_tests: [not_null]\n\n  - name: obt_fuel_prices_daily\n    description: \"One Big Table: the fact joined with every dimension. The marts read from here.\"\n\n  - name: fact_current_prices\n    description: \"Mart for the map: latest observed price per station and fuel. Filter on is_latest_day.\"\n    columns:\n      - name: station_id\n        data_tests: [not_null]\n      - name: fuel_type\n        data_tests: [not_null]\n\n  - name: agg_daily_prices_by_province\n    description: \"Mart for the charts: median, average, min and max per day, province and road fuel, outliers left out.\"\n    columns:\n      - name: median_price\n        data_tests: [not_null]\n\n  - name: fact_station_reporting_compliance\n    description: \"Mart for the CNMC angle: stations on the latest day whose freshest price is over 7 days old.\"\n    columns:\n      - name: station_id\n        data_tests: [not_null, unique]\n",
"lang": "yaml",
"tag": "repo",
"file": "dbt/models/gold/_gold__models.yml"
},
{
"t": "table",
"head": [
"run",
"result"
],
"rows": [
[
"dbt build --select silver_stations+ (27/12, local)",
"PASS=32 WARN=0 ERROR=0 · silver_stations 12,286 · OBT 4,115,965 · fact_current_prices 42,035"
],
[
"dbt build (29/12, inside Snowflake)",
"SUCCESS in about 30 s, as part of the task graph"
]
]
}
]
}
]
};
