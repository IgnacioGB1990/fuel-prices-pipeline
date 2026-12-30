
// Snowflake documentation pages: texts and code of the project (rendered by sf-core.js)
window.sfPages = window.sfPages || {};
window.sfPages["sf-web"] = {
"eyebrow": "step 6 · publish · from gold to the browser",
"title": "Publishing: Snowflake → S3 → Vercel",
"lede": "Gold is only useful if people can see it. Snowflake writes two small JSON documents to a web bucket; Vercel serves the React app and passes <code>/data/*</code> through to that bucket.",
"tone": "w",
"steps": [
{
"id": "sf-web--docs",
"short": "Web documents",
"title": "The web documents, built by dbt",
"sub": "The app needs exactly two files. Each one is a dbt model with <b>one row and one VARIANT column</b> holding the whole JSON.",
"blocks": [
{
"t": "code",
"title": "models/gold/web/web_stations_json.sql",
"code": "-- web_stations_json  (document for the web app · written to S3 as data/stations.json)\n--\n-- Grain: ONE row, ONE column (doc). doc is the whole JSON array the app downloads:\n--   [{ id, brand, group, address, municipality, province_code, province,\n--      lat, lon, prices: {fuel_type: €/l}, outliers: [fuel_type], days_since_report }, ...]\n-- Same shape scripts/export_gold.py used to write, so the app does not change.\n-- Latest day only, valid coordinates only, road fuels plus AdBlue.\n\nWITH latest AS (\n\n    SELECT *\n    FROM {{ ref('fact_current_prices') }}\n    WHERE is_latest_day\n      AND has_valid_coordinates\n      AND (is_road_fuel OR fuel_type = 'adblue')   -- AdBlue is not a fuel, but drivers of diesel cars need it\n\n),\n\nper_station AS (\n\n    SELECT\n        station_id,\n        ANY_VALUE(brand)                                        AS brand,\n        ANY_VALUE(brand_group)                                  AS brand_group,\n        ANY_VALUE(address)                                      AS address,\n        ANY_VALUE(municipality)                                 AS municipality,\n        ANY_VALUE(province_code)                                AS province_code,\n        ANY_VALUE(province_name)                                AS province_name,\n        ROUND(ANY_VALUE(latitude), 6)                           AS lat,\n        ROUND(ANY_VALUE(longitude), 6)                          AS lon,\n        OBJECT_AGG(fuel_type, price_eur_per_litre::VARIANT)     AS prices,\n        -- ARRAY_AGG skips NULLs: only the fuels flagged as outliers end up in the list\n        ARRAY_AGG(IFF(is_price_outlier, fuel_type, NULL))\n            WITHIN GROUP (ORDER BY fuel_type)                   AS outliers,\n        MIN(days_since_report)                                  AS days_since_report\n    FROM latest\n    GROUP BY station_id\n\n)\n\nSELECT\n    ARRAY_AGG(\n        OBJECT_CONSTRUCT_KEEP_NULL(\n            'id',                station_id,\n            'brand',             brand,\n            'group',             brand_group,        -- repsol | moeve | other\n            'address',           address,\n            'municipality',      municipality,\n            'province_code',     province_code,\n            'province',          province_name,\n            'lat',               lat,\n            'lon',               lon,\n            'prices',            prices,\n            'outliers',          outliers,\n            'days_since_report', days_since_report\n        )\n    ) WITHIN GROUP (ORDER BY station_id)::VARIANT               AS doc\nFROM per_station\n",
"lang": "sql",
"tag": "repo",
"file": "dbt/models/gold/web/web_stations_json.sql"
},
{
"t": "table",
"head": [
"function",
"what it does here"
],
"rows": [
[
"OBJECT_AGG(fuel_type, price)",
"Builds <code>{\"gasoleo_a\": 1.549, \"gasolina_95_e5\": 1.379, …}</code> from one row per fuel."
],
[
"ARRAY_AGG(IFF(is_price_outlier, fuel_type, NULL))",
"List of fuels flagged as outliers; <code>ARRAY_AGG</code> skips NULLs, so normal fuels vanish."
],
[
"OBJECT_CONSTRUCT_KEEP_NULL(…)",
"One JSON object per station. <code>_KEEP_NULL</code> keeps keys whose value is NULL (plain <code>OBJECT_CONSTRUCT</code> drops them), so the app always finds every field."
],
[
"ARRAY_AGG(…) WITHIN GROUP (ORDER BY station_id)",
"All stations into one array, in a stable order."
]
]
},
{
"t": "code",
"title": "models/gold/web/web_metadata_json.sql",
"code": "-- web_metadata_json  (document for the web app · written to S3 as data/metadata.json)\n--\n-- Grain: ONE row, ONE column (doc): what the data covers, plus the province and fuel\n-- lists the app uses for names, tax zones and buttons. Same shape export_gold.py wrote.\n-- exported_at is when dbt built this table (the export to S3 runs right after).\n\nWITH bounds AS (\n    SELECT\n        MIN(date) AS first_date,\n        MAX(date) AS latest_date\n    FROM {{ ref('fact_fuel_prices_daily') }}\n),\n\nprovinces AS (\n    SELECT ARRAY_AGG(\n               OBJECT_CONSTRUCT_KEEP_NULL(\n                   'province_code',        province_code,\n                   'province_name',        province_name,\n                   'autonomous_community', autonomous_community,\n                   'tax_zone',             tax_zone,\n                   'stations',             stations\n               )\n           ) WITHIN GROUP (ORDER BY province_name) AS list\n    FROM {{ ref('dim_province') }}\n),\n\nfuels AS (\n    SELECT ARRAY_AGG(\n               OBJECT_CONSTRUCT('fuel_type', fuel_type, 'fuel_name', fuel_name, 'fuel_category', fuel_category)\n           ) WITHIN GROUP (ORDER BY fuel_category, fuel_type) AS list\n    FROM {{ ref('dim_fuel') }}\n    WHERE is_road_fuel OR fuel_type = 'adblue'\n)\n\nSELECT\n    OBJECT_CONSTRUCT(\n        'exported_at', TO_VARCHAR(CONVERT_TIMEZONE('UTC', CURRENT_TIMESTAMP()), 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'),\n        'first_date',  TO_VARCHAR(b.first_date, 'YYYY-MM-DD'),\n        'latest_date', TO_VARCHAR(b.latest_date, 'YYYY-MM-DD'),\n        'stations',    ARRAY_SIZE(s.doc),\n        'provinces',   p.list,\n        'fuels',       f.list\n    )::VARIANT AS doc\nFROM bounds AS b\nCROSS JOIN provinces AS p\nCROSS JOIN fuels AS f\nCROSS JOIN {{ ref('web_stations_json') }} AS s\n",
"lang": "sql",
"tag": "repo",
"file": "dbt/models/gold/web/web_metadata_json.sql"
},
{
"t": "code",
"title": "tests/assert_web_documents_ready.sql",
"code": "-- The web documents must be ready to publish: exactly one row each, a plausible\n-- number of stations, and every field the app reads. Any row returned = failure,\n-- and the export to S3 must not run (the web keeps yesterday's files).\n\nWITH checks AS (\n\n    SELECT 'web_stations_json has one row'      AS check_name, (SELECT COUNT(*) FROM {{ ref('web_stations_json') }}) = 1 AS ok\n    UNION ALL\n    SELECT 'web_metadata_json has one row',      (SELECT COUNT(*) FROM {{ ref('web_metadata_json') }}) = 1\n    UNION ALL\n    SELECT 'at least 8,000 stations',            (SELECT ARRAY_SIZE(doc) FROM {{ ref('web_stations_json') }}) >= 8000\n    UNION ALL\n    SELECT 'stations have id, lat, lon, prices', (SELECT COUNT_IF(f.value:id IS NULL OR f.value:lat IS NULL OR f.value:lon IS NULL OR f.value:prices IS NULL) = 0\n                                                  FROM {{ ref('web_stations_json') }}, LATERAL FLATTEN(input => doc) AS f)\n    UNION ALL\n    SELECT 'metadata has latest_date',           (SELECT doc:latest_date IS NOT NULL FROM {{ ref('web_metadata_json') }})\n    UNION ALL\n    SELECT 'metadata has 52 provinces',          (SELECT ARRAY_SIZE(doc:provinces) = 52 FROM {{ ref('web_metadata_json') }})\n\n)\n\nSELECT check_name\nFROM checks\nWHERE NOT COALESCE(ok, FALSE)\n",
"lang": "sql",
"tag": "dbt/tests",
"hint": "The last gate before publishing: one row each, at least 8,000 stations, every station with id/lat/lon/prices, a latest date and the 52 provinces."
},
{
"t": "code",
"title": "models/gold/web/_web__models.yml",
"code": "version: 2\n\nmodels:\n  - name: web_stations_json\n    description: >\n      The stations.json document for the web app, as one row and one VARIANT column.\n      Snowflake writes it to S3 (data/stations.json) with GOLD.EXPORT_WEB_JSON().\n    columns:\n      - name: doc\n        description: \"JSON array: one object per station on the latest day, with its prices.\"\n        data_tests: [not_null]\n\n  - name: web_metadata_json\n    description: >\n      The metadata.json document for the web app (date range, provinces, fuels),\n      as one row and one VARIANT column. Written to S3 as data/metadata.json.\n    columns:\n      - name: doc\n        description: \"JSON object with exported_at, first_date, latest_date, stations, provinces and fuels.\"\n        data_tests: [not_null]\n",
"lang": "yaml",
"tag": "repo",
"file": "dbt/models/gold/web/_web__models.yml"
},
{
"t": "why",
"title": "Why build the JSON in SQL",
"html": [
"Before, <code>scripts/export_gold.py</code> ran on your Mac: it queried gold and wrote the JSON with Python. That needed your laptop on, your key, and a manual run. Building the document in a dbt model keeps the logic in the same tested project, and Snowflake can write it to S3 on its own."
],
"tone": "w"
}
]
},
{
"id": "sf-web--bucket",
"short": "Web bucket",
"title": "A separate bucket for the web",
"sub": "The data lake stays private. A second bucket, <code>igb-fuel-prices-web</code> (eu-west-3), holds only what the public may read.",
"blocks": [
{
"t": "code",
"title": "Create the bucket (AWS CLI)",
"code": "aws s3api create-bucket \\\n  --bucket igb-fuel-prices-web \\\n  --region eu-west-3 \\\n  --create-bucket-configuration LocationConstraint=eu-west-3\n\n# Start fully private\naws s3api put-public-access-block \\\n  --bucket igb-fuel-prices-web \\\n  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true",
"lang": "bash",
"tag": "Terminal"
},
{
"t": "code",
"title": "aws/iam/snowflake-web-export-policy.json · lets Snowflake write data/",
"code": "{\n  \"Version\": \"2012-10-17\",\n  \"Statement\": [\n    {\n      \"Sid\": \"WriteWebDataFiles\",\n      \"Effect\": \"Allow\",\n      \"Action\": [\"s3:PutObject\", \"s3:GetObject\", \"s3:GetObjectVersion\", \"s3:DeleteObject\", \"s3:DeleteObjectVersion\"],\n      \"Resource\": \"arn:aws:s3:::igb-fuel-prices-web/data/*\"\n    },\n    {\n      \"Sid\": \"ListWebDataPrefix\",\n      \"Effect\": \"Allow\",\n      \"Action\": \"s3:ListBucket\",\n      \"Resource\": \"arn:aws:s3:::igb-fuel-prices-web\",\n      \"Condition\": { \"StringLike\": { \"s3:prefix\": [\"data/*\", \"data/\"] } }\n    },\n    {\n      \"Sid\": \"LocateWebBucket\",\n      \"Effect\": \"Allow\",\n      \"Action\": \"s3:GetBucketLocation\",\n      \"Resource\": \"arn:aws:s3:::igb-fuel-prices-web\"\n    }\n  ]\n}\n",
"lang": "json",
"tag": "IAM · inline policy on snowflake-fuel-prices-role",
"hint": "Added in the console (IAM → Roles → snowflake-fuel-prices-role → Add permissions → Create inline policy) because the CLI user has no IAM rights, on purpose. The trust policy does not change: same role, same integration.",
"file": "aws/iam/snowflake-web-export-policy.json"
},
{
"t": "why",
"title": "Why two buckets",
"html": [
"<b>Least privilege</b>: Snowflake can only read <code>raw/</code> and only write <code>data/</code> of the web bucket. <b>No accidents</b>: making something public in the web bucket can never expose the data lake. <b>Clear purpose</b>: the lake keeps history, the web bucket keeps just today's two files, overwritten daily."
],
"tone": "w"
}
]
},
{
"id": "sf-web--export",
"short": "Export procedure",
"title": "Snowflake writes the files: COPY INTO a stage",
"sub": "<code>snowflake/05_web_export.sql</code>: the same <code>COPY INTO</code> as loading, but from a table into a stage.",
"blocks": [
{
"t": "code",
"title": "snowflake/05_web_export.sql",
"code": "-- =====================================================================\n-- 05_web_export.sql\n-- Snowflake writes the web app's JSON documents to S3:\n--   GOLD.WEB_STATIONS_JSON  -> s3://igb-fuel-prices-web/data/stations.json.gz\n--   GOLD.WEB_METADATA_JSON  -> s3://igb-fuel-prices-web/data/metadata.json.gz\n-- Gzipped on purpose: S3 serves Snowflake's files as binary/octet-stream, which\n-- CloudFront does not compress, so the app downloads .gz and unzips it itself\n-- (fetchJson in app/src/App.jsx). ~0.5 MB per visit instead of ~3.8 MB.\n-- The two tables are dbt models (models/gold/web/): run dbt build first.\n--\n-- Reuses the S3 integration and IAM role from 00_account_setup.sql, so the\n-- IAM trust policy does not change. AWS side: the role needs the extra\n-- policy in aws/iam/snowflake-web-export-policy.json.\n-- =====================================================================\n\n-- ---------------------------------------------------------------------\n-- 1. Allow the integration to reach the web bucket (ACCOUNTADMIN)\n--    SET replaces the whole list: keep the raw/ prefix in it.\n-- ---------------------------------------------------------------------\nUSE ROLE ACCOUNTADMIN;\n\nALTER STORAGE INTEGRATION S3_FUEL_PRICES_INT SET\n  STORAGE_ALLOWED_LOCATIONS = (\n    's3://igb-fuel-prices-datalake/raw/',     -- read: raw files from the Lambda\n    's3://igb-fuel-prices-web/data/'          -- write: JSON documents for the web app\n  )\n  COMMENT = 'Read raw/ in the data lake; write data/ in the web bucket';\n\n-- ---------------------------------------------------------------------\n-- 2. Stage, file format and export procedure in GOLD (TRANSFORMER)\n-- ---------------------------------------------------------------------\nUSE ROLE TRANSFORMER;\nUSE WAREHOUSE FUEL_PRICES_WH;\nUSE DATABASE FUEL_PRICES;\nUSE SCHEMA GOLD;\n\nCREATE OR REPLACE FILE FORMAT FF_JSON_WEB\n  TYPE = JSON\n  COMPRESSION = GZIP                     -- the app unzips it in the browser (DecompressionStream)\n  COMMENT = 'Gzipped JSON for the web app documents';\n\nCREATE OR REPLACE STAGE S3_WEB_STAGE\n  URL = 's3://igb-fuel-prices-web/data/'\n  STORAGE_INTEGRATION = S3_FUEL_PRICES_INT\n  FILE_FORMAT = FF_JSON_WEB\n  COMMENT = 'Web bucket: the JSON files the public app downloads';\n\n-- Writes both documents. SINGLE = TRUE: one file with exactly this name.\n-- OVERWRITE = TRUE: replaces yesterday's file in place.\nCREATE OR REPLACE PROCEDURE EXPORT_WEB_JSON()\n  RETURNS VARCHAR\n  LANGUAGE SQL\n  COMMENT = 'Writes GOLD.WEB_*_JSON to s3://igb-fuel-prices-web/data/ for the web app'\n  EXECUTE AS OWNER                       -- COMMENT must come before EXECUTE AS\nAS\n$$\nBEGIN\n  COPY INTO @FUEL_PRICES.GOLD.S3_WEB_STAGE/stations.json.gz\n    FROM (SELECT doc FROM FUEL_PRICES.GOLD.WEB_STATIONS_JSON)\n    FILE_FORMAT = (FORMAT_NAME = 'FUEL_PRICES.GOLD.FF_JSON_WEB')\n    SINGLE = TRUE\n    OVERWRITE = TRUE\n    MAX_FILE_SIZE = 104857600;           -- 100 MB ceiling (today ~0.5 MB gzipped)\n\n  COPY INTO @FUEL_PRICES.GOLD.S3_WEB_STAGE/metadata.json.gz\n    FROM (SELECT doc FROM FUEL_PRICES.GOLD.WEB_METADATA_JSON)\n    FILE_FORMAT = (FORMAT_NAME = 'FUEL_PRICES.GOLD.FF_JSON_WEB')\n    SINGLE = TRUE\n    OVERWRITE = TRUE;\n\n  RETURN 'Exported stations.json.gz and metadata.json.gz to s3://igb-fuel-prices-web/data/';\nEND;\n$$;\n\n-- ---------------------------------------------------------------------\n-- 3. CHECKPOINT: run it once by hand and look at the files\n-- ---------------------------------------------------------------------\nCALL EXPORT_WEB_JSON();\n\nLIST @S3_WEB_STAGE;                      -- expect stations.json.gz (~0.5 MB) and metadata.json.gz\n\n-- First station and the metadata, read back from S3\nSELECT $1[0] AS first_station FROM @S3_WEB_STAGE/stations.json.gz;\nSELECT $1:latest_date AS latest_date, $1:stations AS stations FROM @S3_WEB_STAGE/metadata.json.gz;\n\n-- The daily task comes later: it will run this procedure AFTER dbt\n-- (step 1 of the automation, dbt Projects on Snowflake).\n",
"lang": "sql",
"tag": "Snowsight",
"file": "snowflake/05_web_export.sql"
},
{
"t": "table",
"head": [
"detail",
"why"
],
"rows": [
[
"ALTER STORAGE INTEGRATION … SET STORAGE_ALLOWED_LOCATIONS",
"<code>SET</code> replaces the whole list, so <code>raw/</code> must be written again next to the new <code>data/</code>."
],
[
"SINGLE = TRUE",
"One file with exactly the given name. Without it Snowflake splits output into <code>data_0_0_0.json.gz</code>-style parts."
],
[
"OVERWRITE = TRUE",
"Replaces yesterday's file in place: the URL never changes."
],
[
"COMPRESSION = GZIP",
"Snowflake writes <code>stations.json.gz</code>: ~560 KB instead of ~3.8 MB."
],
[
"EXECUTE AS OWNER",
"The procedure runs with TRANSFORMER's rights, whoever calls it. <code>COMMENT</code> must come <b>before</b> <code>EXECUTE AS</code> (a syntax error we hit)."
],
[
"LANGUAGE SQL + $$ … $$",
"Snowflake Scripting: a block with <code>BEGIN … END</code>, variables and several statements."
]
]
},
{
"t": "note",
"kind": "info",
"title": "Why gzip inside the file",
"html": [
"Snowflake uploads files to S3 as <code>binary/octet-stream</code> and <code>COPY INTO</code> cannot set a Content-Type. CDNs only compress types like <code>application/json</code>, so the browser would download 3.8 MB raw. Compressing in Snowflake and unzipping in the browser gives 560 KB with no extra infrastructure (the alternative was a Lambda just to fix the header)."
]
},
{
"t": "code",
"title": "Unzipping in the browser · app/src/App.jsx",
"code": "const DATA = `${import.meta.env.BASE_URL}data`;\n\n// On the public site Snowflake writes the data gzipped (data/stations.json.gz, ~0.5 MB instead\n// of ~3.8 MB). S3 serves it as binary/octet-stream, so CloudFront does not compress it and the\n// browser unzips it here. Locally (npm run dev) public/data holds plain .json files.\nconst DATA_SUFFIX = import.meta.env.PROD ? '.gz' : '';\n\nasync function fetchJson(file) {\n  const r = await fetch(`${DATA}/${file}${DATA_SUFFIX}`, { cache: 'no-cache' });\n  if (!r.ok) throw new Error(`${file}: ${r.status}`);\n  const bytes = new Uint8Array(await r.arrayBuffer());\n  const gzipped = bytes[0] === 0x1f && bytes[1] === 0x8b;   // gzip magic number\n  if (!gzipped) return JSON.parse(new TextDecoder().decode(bytes));\n  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));\n  return new Response(stream).json();\n}\n\n// …inside the loading effect:\nPromise.all([fetchJson('metadata.json'), fetchJson('stations.json')])\n",
"lang": "js",
"tag": "repo",
"hint": "<code>DecompressionStream('gzip')</code> is built into modern browsers. The first two bytes <code>1f 8b</code> identify gzip, so the same code also reads plain <code>.json</code> in local development.",
"file": "app/src/App.jsx"
}
]
},
{
"id": "sf-web--vercel",
"short": "Vercel & domain",
"title": "Vercel, the /data rewrite and the domain",
"sub": "The app is built and served by Vercel from GitHub. Data stays in S3; Vercel only forwards <code>/data/*</code>.",
"blocks": [
{
"t": "code",
"title": "aws/s3/web-bucket-policy.json · public read of data/ only",
"code": "{\n  \"Version\": \"2012-10-17\",\n  \"Statement\": [\n    {\n      \"Sid\": \"PublicReadWebDataOnly\",\n      \"Effect\": \"Allow\",\n      \"Principal\": \"*\",\n      \"Action\": \"s3:GetObject\",\n      \"Resource\": \"arn:aws:s3:::igb-fuel-prices-web/data/*\"\n    }\n  ]\n}\n",
"lang": "json",
"tag": "S3 bucket policy",
"file": "aws/s3/web-bucket-policy.json"
},
{
"t": "code",
"title": "Apply it and check",
"code": "cd ~/Desktop/Apps/fuel-prices-pipeline\n\n# Allow a bucket policy (ACLs stay blocked)\naws s3api put-public-access-block \\\n  --bucket igb-fuel-prices-web \\\n  --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=false,RestrictPublicBuckets=false\n\naws s3api put-bucket-policy --bucket igb-fuel-prices-web --policy file://aws/s3/web-bucket-policy.json\n\n# data/ answers 200, anything else 403\ncurl -sI https://igb-fuel-prices-web.s3.eu-west-3.amazonaws.com/data/metadata.json.gz | head -1\ncurl -sI https://igb-fuel-prices-web.s3.eu-west-3.amazonaws.com/index.html | head -1",
"lang": "bash",
"tag": "Terminal"
},
{
"t": "code",
"title": "app/vercel.json",
"code": "{\n  \"$schema\": \"https://openapi.vercel.sh/vercel.json\",\n  \"framework\": \"vite\",\n  \"buildCommand\": \"npm run build\",\n  \"outputDirectory\": \"dist\",\n  \"rewrites\": [\n    {\n      \"source\": \"/data/:path*\",\n      \"destination\": \"https://igb-fuel-prices-web.s3.eu-west-3.amazonaws.com/data/:path*\"\n    }\n  ]\n}\n",
"lang": "json",
"tag": "repo",
"hint": "A <b>rewrite</b> is a proxy, not a redirect: the browser asks <code>gasolineras.igbdata.com/data/stations.json.gz</code> and Vercel fetches it from S3. Same origin for the browser, so no CORS setup is needed and the app code uses a relative path.",
"file": "app/vercel.json"
},
{
"t": "olist",
"items": [
"Vercel → Add New → Project → Import <code>IgnacioGB1990/fuel-prices-pipeline</code>, <b>Root Directory <code>app</code></b>, framework Vite, no environment variables.",
"Settings → Domains → add <code>gasolineras.igbdata.com</code> (Production, no redirect). If the DNS of <code>igbdata.com</code> is elsewhere, create the CNAME Vercel shows; in Cloudflare set it to \"DNS only\".",
"From then on, every <code>git push</code> to <code>main</code> redeploys the app in a minute or two.",
"On phones (up to 760 px wide) the filters open as a full-screen sheet from a sticky top bar, and the results show the map first, then the top 10, then the price chart. Desktop keeps the filters on the left."
]
},
{
"t": "why",
"title": "Why not CloudFront",
"html": [
"CloudFront would have given HTTPS and a CDN in front of the bucket, but Vercel already does that for the app and your domain. Using both would have meant two CDNs, OAC, CORS and cache invalidation. One public prefix of public data was the simpler and equally safe choice."
],
"tone": "w"
},
{
"t": "note",
"kind": "err",
"title": "The 404 we hit",
"html": [
"<code>metadata.json: 404</code> on the first deploy: Vercel had built the <b>old</b> commit, without <code>vercel.json</code>, because the push had failed (the local repo had no remote). No rewrite → Vercel looked for <code>/data/…</code> in its own files. Fix: push, Vercel redeploys."
]
}
]
}
]
};
window.sfPages["sf-orchestration"] = {
"eyebrow": "step 7 · automation inside Snowflake",
"title": "Orchestration: dbt Projects on Snowflake and tasks",
"lede": "No Airflow, no server: Snowflake clones the GitHub repo, runs dbt itself and chains everything with tasks. Then a finalizer emails you if anything went wrong.",
"tone": "o",
"steps": [
{
"id": "sf-orchestration--why",
"short": "Options",
"title": "Choosing how to automate",
"sub": "dbt had to run every day without your laptop. These were the options.",
"blocks": [
{
"t": "table",
"head": [
"option",
"pros",
"cons"
],
"rows": [
[
"Airflow (MWAA / Astronomer)",
"Industry standard, any tool",
"~30 $/month minimum and a whole service to run for one daily job"
],
[
"GitHub Actions cron",
"Free on public repos, same dbt version as local",
"Private key in GitHub Secrets; scheduled by clock, not chained to the load"
],
[
"<b>dbt Projects on Snowflake</b> (chosen)",
"No secrets outside Snowflake; chained with <code>AFTER</code>; all in one place",
"Snowflake-managed dbt version (1.12.3); tasks must share one schema"
]
]
},
{
"t": "why",
"title": "What \"dbt Projects on Snowflake\" is",
"html": [
"A <code>DBT PROJECT</code> is a Snowflake object that holds a copy of your dbt folder. <code>EXECUTE DBT PROJECT … ARGS = 'build'</code> runs dbt inside Snowflake, on a Snowflake-managed dbt runtime, using <code>dbt_projects_profiles.yml</code>. Since it is just a SQL statement, a task can run it."
],
"tone": "o"
}
]
},
{
"id": "sf-orchestration--git",
"short": "GitHub & dbt project",
"title": "Reading GitHub and creating the dbt project",
"sub": "Sections 1 and 2 of <code>snowflake/06_orchestration.sql</code>.",
"blocks": [
{
"t": "code",
"title": "API integration, Git repository, dbt project",
"code": "-- =====================================================================\n-- 06_orchestration.sql\n-- Runs the whole pipeline every day inside Snowflake, with no computer:\n--\n--   LOAD_GEOPORTAL_STATION_PRICES  10:30 Europe/Madrid  (root, scheduled)\n--     └─ FETCH_REPO                 pulls the latest code from GitHub\n--         └─ DEPLOY_DBT             refreshes the dbt project with that code\n--             └─ BUILD_DBT          dbt build: silver + gold + web, with tests\n--                 └─ EXPORT_WEB     writes data/*.json.gz to S3 for the web\n--\n-- Each task starts only when the previous one succeeds. If a dbt test\n-- fails, EXPORT_WEB does not run and the web keeps yesterday's data.\n--\n-- All tasks of a graph must live in the same schema as the dbt project,\n-- so this script moves the daily load from BRONZE (04_tasks.sql) to the\n-- new ORCHESTRATION schema.\n--\n-- The GitHub repo is public: Snowflake reads it without any token.\n-- dbt runs on Snowflake's managed dbt Core 1.12.3 with\n-- dbt/dbt_projects_profiles.yml (no secrets).\n-- =====================================================================\n\n-- ---------------------------------------------------------------------\n-- 1. Allow Snowflake to read your GitHub repos (ACCOUNTADMIN, once)\n-- ---------------------------------------------------------------------\nUSE ROLE ACCOUNTADMIN;\n\nCREATE OR REPLACE API INTEGRATION GITHUB_IGNACIOGB1990_INT\n  API_PROVIDER = git_https_api\n  API_ALLOWED_PREFIXES = ('https://github.com/IgnacioGB1990/')\n  ENABLED = TRUE\n  COMMENT = 'Read-only access to public GitHub repos of IgnacioGB1990 (no secret)';\n\nGRANT USAGE ON INTEGRATION GITHUB_IGNACIOGB1990_INT TO ROLE TRANSFORMER;\n\n-- ---------------------------------------------------------------------\n-- 2. Git repository and dbt project (TRANSFORMER)\n-- ---------------------------------------------------------------------\nUSE ROLE TRANSFORMER;\nUSE WAREHOUSE FUEL_PRICES_WH;\nUSE DATABASE FUEL_PRICES;\n\nCREATE SCHEMA IF NOT EXISTS ORCHESTRATION\n  COMMENT = 'Git repository, dbt project and the daily task graph';\nUSE SCHEMA ORCHESTRATION;\n\nCREATE OR REPLACE GIT REPOSITORY FUEL_PRICES_REPO\n  API_INTEGRATION = GITHUB_IGNACIOGB1990_INT\n  ORIGIN = 'https://github.com/IgnacioGB1990/fuel-prices-pipeline.git'\n  COMMENT = 'Clone of github.com/IgnacioGB1990/fuel-prices-pipeline';\n\n-- CHECKPOINT: expect dbt_project.yml, dbt_projects_profiles.yml, models/ ...\nLS @FUEL_PRICES_REPO/branches/main/dbt/ PATTERN = '.*\\\\.yml';\n\nCREATE OR REPLACE DBT PROJECT FUEL_PRICES_DBT\n  FROM '@FUEL_PRICES.ORCHESTRATION.FUEL_PRICES_REPO/branches/main/dbt'\n  DBT_VERSION = '1.12.3'\n  DEFAULT_TARGET = 'prod'\n  COMMENT = 'dbt project of fuel-prices-pipeline (silver, gold, web)';\n\n-- CHECKPOINT: full build by hand, inside Snowflake (~1-3 min).\n-- Expect a result row with SUCCESS and the same PASS count as locally.\nEXECUTE DBT PROJECT FUEL_PRICES_DBT ARGS = 'build';\n\n",
"lang": "sql",
"tag": "Snowsight",
"file": "snowflake/06_orchestration.sql"
},
{
"t": "table",
"head": [
"object",
"role"
],
"rows": [
[
"API INTEGRATION … git_https_api",
"Allows HTTPS calls to <code>https://github.com/IgnacioGB1990/</code>. The repo is public, so no secret or token is needed."
],
[
"GIT REPOSITORY FUEL_PRICES_REPO",
"A clone of the repo inside Snowflake. Its files are a stage: <code>@FUEL_PRICES_REPO/branches/main/dbt/</code>."
],
[
"ALTER GIT REPOSITORY … FETCH",
"Pulls new commits (like <code>git fetch</code>). Without it Snowflake keeps the code of the moment you created the clone."
],
[
"DBT PROJECT FUEL_PRICES_DBT",
"The dbt project, created from the <code>dbt/</code> folder of <code>main</code>, pinned to dbt Core 1.12.3, default target <code>prod</code>."
],
[
"ALTER DBT PROJECT … DEPLOY FROM",
"Replaces the project's files with the freshly fetched ones."
],
[
"EXECUTE DBT PROJECT … ARGS",
"Any dbt command: <code>'build'</code>, <code>'build --select silver_stations+'</code>, <code>'test'</code>…"
]
]
}
]
},
{
"id": "sf-orchestration--graph",
"short": "Task graph",
"title": "The daily task graph",
"sub": "Section 3: five tasks in one chain. Only the root has a schedule; each child starts when its parent succeeds.",
"blocks": [
{
"t": "flow",
"items": [
{
"k": "LOAD_GEOPORTAL_STATION_PRICES",
"v": "root · CRON 30 10 Europe/Madrid · COPY INTO bronze",
"c": "b"
},
{
"k": "FETCH_REPO",
"v": "ALTER GIT REPOSITORY … FETCH",
"c": "n"
},
{
"k": "DEPLOY_DBT",
"v": "ALTER DBT PROJECT … DEPLOY FROM",
"c": "n"
},
{
"k": "BUILD_DBT",
"v": "EXECUTE DBT PROJECT … build",
"c": "s"
},
{
"k": "EXPORT_WEB",
"v": "CALL GOLD.EXPORT_WEB_JSON()",
"c": "w"
}
]
},
{
"t": "code",
"title": "Task graph and live test",
"code": "-- 3. Daily task graph (TRANSFORMER)\n-- ---------------------------------------------------------------------\n\n-- Root: same COPY INTO as 04_tasks.sql, now in ORCHESTRATION\nCREATE OR REPLACE TASK LOAD_GEOPORTAL_STATION_PRICES\n  WAREHOUSE = FUEL_PRICES_WH\n  SCHEDULE = 'USING CRON 30 10 * * * Europe/Madrid'\n  COMMENT = 'Daily root task: loads new Geoportal JSON files from S3 into BRONZE'\nAS\n  COPY INTO FUEL_PRICES.BRONZE.GEOPORTAL_STATION_PRICES (raw, _source_file, _file_row_number)\n    FROM (\n      SELECT $1, METADATA$FILENAME, METADATA$FILE_ROW_NUMBER\n      FROM @FUEL_PRICES.BRONZE.S3_RAW_STAGE/geoportal/station_prices/\n    )\n    FILE_FORMAT = (FORMAT_NAME = 'FUEL_PRICES.BRONZE.FF_JSON')\n    PATTERN = '.*\\\\.json';\n\nCREATE OR REPLACE TASK FETCH_REPO\n  WAREHOUSE = FUEL_PRICES_WH\n  COMMENT = 'Pulls the latest commit of main from GitHub'\n  AFTER LOAD_GEOPORTAL_STATION_PRICES\nAS\n  ALTER GIT REPOSITORY FUEL_PRICES.ORCHESTRATION.FUEL_PRICES_REPO FETCH;\n\nCREATE OR REPLACE TASK DEPLOY_DBT\n  WAREHOUSE = FUEL_PRICES_WH\n  COMMENT = 'Refreshes the dbt project with the code just fetched'\n  AFTER FETCH_REPO\nAS\n  ALTER DBT PROJECT FUEL_PRICES.ORCHESTRATION.FUEL_PRICES_DBT\n    DEPLOY FROM '@FUEL_PRICES.ORCHESTRATION.FUEL_PRICES_REPO/branches/main/dbt';\n\nCREATE OR REPLACE TASK BUILD_DBT\n  WAREHOUSE = FUEL_PRICES_WH\n  COMMENT = 'dbt build: silver, gold and web documents, with all tests'\n  AFTER DEPLOY_DBT\nAS\n  EXECUTE DBT PROJECT FUEL_PRICES.ORCHESTRATION.FUEL_PRICES_DBT ARGS = 'build';\n\nCREATE OR REPLACE TASK EXPORT_WEB\n  WAREHOUSE = FUEL_PRICES_WH\n  COMMENT = 'Writes data/stations.json.gz and data/metadata.json.gz to S3'\n  AFTER BUILD_DBT\nAS\n  CALL FUEL_PRICES.GOLD.EXPORT_WEB_JSON();\n\n-- Tasks are created suspended. Resume children first, root last.\nALTER TASK EXPORT_WEB RESUME;\nALTER TASK BUILD_DBT RESUME;\nALTER TASK DEPLOY_DBT RESUME;\nALTER TASK FETCH_REPO RESUME;\nALTER TASK LOAD_GEOPORTAL_STATION_PRICES RESUME;\n\n-- The old load task in BRONZE is replaced by the root above.\n-- (Recreate it from 04_tasks.sql if you ever need it back.)\nALTER TASK IF EXISTS FUEL_PRICES.BRONZE.LOAD_GEOPORTAL_STATION_PRICES SUSPEND;\nDROP TASK IF EXISTS FUEL_PRICES.BRONZE.LOAD_GEOPORTAL_STATION_PRICES;\n\n-- ---------------------------------------------------------------------\n-- 4. CHECKPOINT: run the whole graph now instead of waiting for 10:30\n-- ---------------------------------------------------------------------\nEXECUTE TASK LOAD_GEOPORTAL_STATION_PRICES;\n\n-- Wait ~3-5 minutes, then: every task must show SUCCEEDED\nSELECT name, state, scheduled_time, completed_time, error_message\nFROM TABLE(FUEL_PRICES.INFORMATION_SCHEMA.TASK_HISTORY(\n    SCHEDULED_TIME_RANGE_START => DATEADD('hour', -1, CURRENT_TIMESTAMP())\n))\nWHERE database_name = 'FUEL_PRICES' AND schema_name = 'ORCHESTRATION'\nORDER BY scheduled_time DESC, name;\n\n-- Graph and state: all five must be \"started\"\nSHOW TASKS IN SCHEMA FUEL_PRICES.ORCHESTRATION;\n\n-- Dates per layer: bronze, gold and web must match\nSELECT 'bronze' AS layer, MAX(_loaded_at)::DATE AS latest FROM FUEL_PRICES.BRONZE.GEOPORTAL_STATION_PRICES\nUNION ALL\nSELECT 'gold', MAX(date) FROM FUEL_PRICES.GOLD.FACT_FUEL_PRICES_DAILY\nUNION ALL\nSELECT 'web', TO_DATE(doc:latest_date::STRING) FROM FUEL_PRICES.GOLD.WEB_METADATA_JSON;\n",
"lang": "sql",
"tag": "Snowsight · TRANSFORMER",
"file": "snowflake/06_orchestration.sql"
},
{
"t": "list",
"items": [
"<b>Same schema</b>: every task of a graph and the dbt project must live in one schema, hence <code>ORCHESTRATION</code> and the load task moved there.",
"<b>Resume children first, root last</b>: the root is what starts the graph, so it is switched on only when the rest is ready.",
"<b>A user-managed warehouse</b>: tasks that run <code>EXECUTE DBT PROJECT</code> cannot be serverless.",
"<b>Failure stops the chain</b>: if <code>BUILD_DBT</code> fails (a test), <code>EXPORT_WEB</code> does not run and S3 keeps yesterday's files."
]
},
{
"t": "table",
"head": [
"first live run (29/12)",
"state",
"duration"
],
"rows": [
[
"LOAD_GEOPORTAL_STATION_PRICES",
"SUCCEEDED",
"3 s"
],
[
"FETCH_REPO",
"SUCCEEDED",
"5 s"
],
[
"DEPLOY_DBT",
"SUCCEEDED",
"19 s"
],
[
"BUILD_DBT",
"SUCCEEDED",
"30 s"
],
[
"EXPORT_WEB",
"SUCCEEDED",
"2 s"
]
]
}
]
},
{
"id": "sf-orchestration--alerts",
"short": "Email alerts",
"title": "Email alerts with a finalizer task",
"sub": "<code>snowflake/07_notifications.sql</code>: a sixth task that runs at the end of every run, success or failure.",
"blocks": [
{
"t": "code",
"title": "snowflake/07_notifications.sql",
"code": "-- =====================================================================\n-- 07_notifications.sql\n-- Email alert when the daily pipeline has a problem.\n--\n-- A finalizer task runs at the end of every run of the task graph\n-- (06_orchestration.sql), whether the run succeeded or failed, and sends\n-- an email only when:\n--   - any task of that run FAILED (or was cancelled), or\n--   - every task succeeded but the web still shows an old date\n--     (for example the Lambda did not upload today's file).\n-- On a normal day you get no email.\n--\n-- Email can only go to an address verified on a user of this Snowflake\n-- account (Snowsight > your profile > Email > Verify).\n-- =====================================================================\n\n-- ---------------------------------------------------------------------\n-- 1. Email integration (ACCOUNTADMIN, once)\n--    Replace the address with the verified email of your Snowflake user.\n-- ---------------------------------------------------------------------\nUSE ROLE ACCOUNTADMIN;\n\n-- Check the email of your user and that it is verified in your profile\nDESC USER \"igarciabarrerog\";\n\nCREATE OR REPLACE NOTIFICATION INTEGRATION FUEL_PRICES_EMAIL_INT\n  TYPE = EMAIL\n  ENABLED = TRUE\n  ALLOWED_RECIPIENTS = ('tu-email-verificado@ejemplo.com')\n  COMMENT = 'Alerts of the fuel-prices daily pipeline';\n\nGRANT USAGE ON INTEGRATION FUEL_PRICES_EMAIL_INT TO ROLE TRANSFORMER;\n\n-- ---------------------------------------------------------------------\n-- 2. Procedure that checks the run and sends the email (TRANSFORMER)\n-- ---------------------------------------------------------------------\nUSE ROLE TRANSFORMER;\nUSE WAREHOUSE FUEL_PRICES_WH;\nUSE DATABASE FUEL_PRICES;\nUSE SCHEMA ORCHESTRATION;\n\nCREATE OR REPLACE PROCEDURE NOTIFY_PIPELINE_RESULT(SEND_ALWAYS BOOLEAN DEFAULT FALSE)\n  RETURNS VARCHAR\n  LANGUAGE SQL\n  COMMENT = 'Emails a summary if the last task graph run failed or the web data is not from today'\n  EXECUTE AS OWNER\nAS\n$$\nDECLARE\n  recipient  VARCHAR DEFAULT 'tu-email-verificado@ejemplo.com';\n  run_group  VARCHAR;\n  failures   VARCHAR;\n  web_date   DATE;\n  today      DATE;\n  subject    VARCHAR;\n  body       VARCHAR;\nBEGIN\n  -- Run of the graph to check: the latest run of the root task.\n  -- Inside the finalizer that is the run that just ended; called by hand,\n  -- the last one. (SYSTEM$TASK_RUNTIME_INFO is not used: it fails outside a task.)\n  SELECT graph_run_group_id INTO :run_group\n  FROM TABLE(FUEL_PRICES.INFORMATION_SCHEMA.TASK_HISTORY(\n      SCHEDULED_TIME_RANGE_START => DATEADD('day', -2, CURRENT_TIMESTAMP()),\n      TASK_NAME => 'LOAD_GEOPORTAL_STATION_PRICES'))\n  WHERE state NOT IN ('SCHEDULED', 'EXECUTING')\n  ORDER BY scheduled_time DESC\n  LIMIT 1;\n\n  -- Tasks of that run that did not succeed.\n  -- LISTAGG over no rows returns '' (not NULL): NULLIF turns that into NULL.\n  SELECT NULLIF(LISTAGG(name || ' -> ' || state || COALESCE(': ' || error_message, ''), '\\n')\n           WITHIN GROUP (ORDER BY scheduled_time), '')\n    INTO :failures\n  FROM TABLE(FUEL_PRICES.INFORMATION_SCHEMA.TASK_HISTORY(\n      SCHEDULED_TIME_RANGE_START => DATEADD('day', -2, CURRENT_TIMESTAMP())))\n  WHERE graph_run_group_id = :run_group\n    AND database_name = 'FUEL_PRICES'\n    AND schema_name = 'ORCHESTRATION'\n    AND state IN ('FAILED', 'CANCELLED', 'FAILED_AND_AUTO_SUSPENDED');\n\n  -- Date the web is showing, against today in Madrid\n  SELECT TO_DATE(doc:latest_date::STRING) INTO :web_date FROM FUEL_PRICES.GOLD.WEB_METADATA_JSON;\n  today := CONVERT_TIMEZONE('Europe/Madrid', CURRENT_TIMESTAMP())::DATE;\n\n  IF (failures IS NULL AND web_date >= today AND NOT SEND_ALWAYS) THEN\n    RETURN 'OK: no failures, web data from ' || web_date || '. No email sent.';\n  END IF;\n\n  subject := CASE\n    WHEN failures IS NOT NULL THEN '[gasolineras] Pipeline FAILED ' || today\n    WHEN web_date < today      THEN '[gasolineras] No new data today (web at ' || web_date || ')'\n    ELSE                            '[gasolineras] Pipeline OK ' || today || ' (test email)'\n  END;\n\n  body := 'Run: ' || COALESCE(run_group, 'unknown') || '\\n'\n       || 'Web data date: ' || COALESCE(TO_VARCHAR(web_date), 'unknown') || ' (today: ' || today || ')\\n\\n'\n       || 'Failed tasks:\\n' || COALESCE(failures, 'none') || '\\n\\n'\n       || 'If no task failed but the date is old, check the Lambda (daily-web-scraper-gas-stations, eu-west-3) '\n       || 'and the files in s3://igb-fuel-prices-datalake/raw/geoportal/station_prices/.\\n'\n       || 'Task history: Snowsight > Data > FUEL_PRICES > ORCHESTRATION > Tasks.';\n\n  CALL SYSTEM$SEND_EMAIL('FUEL_PRICES_EMAIL_INT', :recipient, :subject, :body);\n  RETURN 'Email sent: ' || subject;\nEND;\n$$;\n\n-- CHECKPOINT: send a test email now (you should get \"Pipeline OK ... (test email)\")\nCALL NOTIFY_PIPELINE_RESULT(TRUE);\n\n-- Normal check (no email if everything is fine)\nCALL NOTIFY_PIPELINE_RESULT();\n\n-- ---------------------------------------------------------------------\n-- 3. Finalizer task: runs after every run of the graph, success or failure\n--    A graph must be suspended to add a task to it.\n-- ---------------------------------------------------------------------\nALTER TASK LOAD_GEOPORTAL_STATION_PRICES SUSPEND;\n\nCREATE OR REPLACE TASK NOTIFY_ON_PROBLEMS\n  WAREHOUSE = FUEL_PRICES_WH\n  FINALIZE = LOAD_GEOPORTAL_STATION_PRICES\n  COMMENT = 'Finalizer: emails if the daily run failed or produced no new data'\nAS\n  CALL FUEL_PRICES.ORCHESTRATION.NOTIFY_PIPELINE_RESULT();\n\nALTER TASK NOTIFY_ON_PROBLEMS RESUME;\nALTER TASK LOAD_GEOPORTAL_STATION_PRICES RESUME;\n\n-- All six tasks must be \"started\"\nSHOW TASKS IN SCHEMA FUEL_PRICES.ORCHESTRATION;\n",
"lang": "sql",
"tag": "Snowsight",
"hint": "The address appears twice as a placeholder; your real address only goes in the worksheet, never in the public repo.",
"file": "snowflake/07_notifications.sql"
},
{
"t": "table",
"head": [
"piece",
"meaning"
],
"rows": [
[
"NOTIFICATION INTEGRATION TYPE = EMAIL",
"Lets Snowflake send email, only to addresses verified on users of the account (<code>ALLOWED_RECIPIENTS</code>)."
],
[
"SYSTEM$SEND_EMAIL(integration, to, subject, body)",
"The built-in procedure that sends it."
],
[
"TASK … FINALIZE = root",
"A finalizer runs once after the whole graph finishes, whatever happened. A normal <code>AFTER</code> child would never run after a failure."
],
[
"TASK_HISTORY(…) WHERE graph_run_group_id = …",
"All tasks of one run of the graph share a <code>graph_run_group_id</code>; the procedure looks for FAILED / CANCELLED ones in the latest run."
],
[
"web_date &lt; today",
"Catches the silent failure: everything succeeded but no new file arrived (the Lambda failed)."
]
]
},
{
"t": "note",
"kind": "err",
"title": "Two bugs we fixed on the way",
"html": [
"<code>SYSTEM$TASK_RUNTIME_INFO</code> only works inside a task, so a manual <code>CALL</code> failed. The procedure now always reads the latest run from <code>TASK_HISTORY</code>.",
"<code>LISTAGG</code> over zero rows returns <code>''</code>, not NULL, so the first test email said \"FAILED\" with an empty list. <code>NULLIF(LISTAGG(…), '')</code> fixed it."
]
}
]
},
{
"id": "sf-orchestration--deploy",
"short": "Changing code",
"title": "How a code change reaches production",
"sub": "You never deploy dbt by hand any more. Git is the deployment.",
"blocks": [
{
"t": "code",
"title": "Change a model, test locally, push",
"code": "cd ~/Desktop/Apps/fuel-prices-pipeline\n\n# 1. Edit a model, then build it and everything downstream on your Mac\ncd dbt\nuv run --env-file ../.env dbt build --select silver_stations+\ncd ..\n\n# 2. Commit and push (check nothing secret is staged)\ngit add dbt/models/silver/silver_stations.sql\ngit diff --cached --name-only\ngit commit -m \"Describe the change\"\ngit push origin main",
"lang": "bash",
"tag": "Terminal"
},
{
"t": "olist",
"items": [
"Tomorrow at 10:30 <code>FETCH_REPO</code> pulls your commit and <code>DEPLOY_DBT</code> deploys it.",
"<code>BUILD_DBT</code> builds with the new code and runs every test.",
"If a test fails you get an email and the web keeps yesterday's data."
]
},
{
"t": "code",
"title": "Want it live today? Run the graph now",
"code": "USE ROLE TRANSFORMER;\nEXECUTE TASK FUEL_PRICES.ORCHESTRATION.LOAD_GEOPORTAL_STATION_PRICES;",
"lang": "sql",
"tag": "Snowsight"
},
{
"t": "note",
"kind": "tip",
"title": "App changes are faster",
"html": [
"Changes under <code>app/</code> are deployed by Vercel within minutes of the push. Changes under <code>dbt/</code> wait for the next task run (or <code>EXECUTE TASK</code>)."
]
}
]
}
]
};
window.sfPages["sf-ops"] = {
"eyebrow": "runbook · keep it running",
"title": "Operations, costs and lessons",
"lede": "What to check, what it costs, what went wrong while building it and how it was fixed. The page to come back to when something looks odd.",
"tone": "p",
"steps": [
{
"id": "sf-ops--checks",
"short": "Daily checks",
"title": "Is everything OK?",
"sub": "Normally you get no email and the web shows today's date. If in doubt, these three queries tell you everything.",
"blocks": [
{
"t": "code",
"title": "Health check",
"code": "USE ROLE TRANSFORMER;\nUSE WAREHOUSE FUEL_PRICES_WH;\n\n-- 1. Last runs of the graph (all six should be SUCCEEDED)\nSELECT name, state, scheduled_time, completed_time, error_message\nFROM TABLE(FUEL_PRICES.INFORMATION_SCHEMA.TASK_HISTORY(\n    SCHEDULED_TIME_RANGE_START => DATEADD('day', -2, CURRENT_TIMESTAMP())))\nWHERE database_name = 'FUEL_PRICES' AND schema_name = 'ORCHESTRATION'\nORDER BY scheduled_time DESC, name;\n\n-- 2. Same date in every layer\nSELECT 'bronze' AS layer, MAX(_loaded_at)::DATE AS latest FROM FUEL_PRICES.BRONZE.GEOPORTAL_STATION_PRICES\nUNION ALL\nSELECT 'gold', MAX(date) FROM FUEL_PRICES.GOLD.FACT_FUEL_PRICES_DAILY\nUNION ALL\nSELECT 'web', TO_DATE(doc:latest_date::STRING) FROM FUEL_PRICES.GOLD.WEB_METADATA_JSON;\n\n-- 3. Files in the web bucket\nLIST @FUEL_PRICES.GOLD.S3_WEB_STAGE;\n\n-- Tasks switched on? (state = started)\nSHOW TASKS IN SCHEMA FUEL_PRICES.ORCHESTRATION;",
"lang": "sql",
"tag": "Snowsight"
},
{
"t": "table",
"head": [
"symptom",
"likely cause",
"what to do"
],
"rows": [
[
"Email \"No new data today\"",
"The Lambda did not write today's file.",
"Check the Lambda logs (CloudWatch) and <code>raw/geoportal/station_prices/</code> in S3; re-run the Lambda, then <code>EXECUTE TASK</code> the root."
],
[
"Email \"Pipeline FAILED · BUILD_DBT\"",
"A dbt model or test failed.",
"Read the error in the email or task history; run the same <code>dbt build</code> locally to see which test."
],
[
"Email \"FAILED · FETCH_REPO / DEPLOY_DBT\"",
"GitHub unreachable or a broken <code>dbt/</code> folder.",
"Check the last commit; <code>LS @FUEL_PRICES_REPO/branches/main/dbt/</code>."
],
[
"Web shows an old date, no email",
"Browser cache, or the graph is suspended.",
"Hard refresh (Cmd+Shift+R); <code>SHOW TASKS</code>."
],
[
"Warehouse suspended mid-month",
"Resource monitor reached 10 credits.",
"Look at what used credits (Admin → Cost management); raise the quota only if justified."
]
]
}
]
},
{
"id": "sf-ops--costs",
"short": "Costs",
"title": "What it costs",
"sub": "Everything is pay-per-use and the daily volume is small.",
"blocks": [
{
"t": "table",
"head": [
"service",
"what is billed",
"this project"
],
"rows": [
[
"Snowflake compute",
"Credits per second while the warehouse runs (X-Small = 1 credit/hour, 60 s minimum per start)",
"About a minute a day; capped at 10 credits/month by the resource monitor"
],
[
"Snowflake storage",
"Compressed TB per month",
"A few hundred MB"
],
[
"AWS S3",
"GB stored + requests",
"Cents per month"
],
[
"AWS Lambda",
"Invocations + duration",
"Within the free tier"
],
[
"Vercel",
"Hobby plan",
"Free for a personal, non-commercial project"
],
[
"GitHub",
"Public repo",
"Free"
]
]
},
{
"t": "note",
"kind": "info",
"title": "Credits to euros",
"html": [
"The price of a credit depends on the Snowflake edition and region (a few dollars each). The real figure is in Snowsight → Admin → Cost management."
]
}
]
},
{
"id": "sf-ops--security",
"short": "Security",
"title": "Security checklist",
"sub": "What keeps the project safe to have in a public repo.",
"blocks": [
{
"t": "list",
"items": [
"<b>No AWS keys anywhere</b>: Snowflake reaches S3 by assuming an IAM role (storage integration).",
"<b>No account ID in public</b>: always <code>123456789012</code> in ARNs in the repo and in screenshots.",
"<b>Secrets never committed</b>: <code>.env</code>, <code>*.p8</code>, <code>*.pem</code>, keys are in <code>.gitignore</code>; checked with <code>git diff --cached --name-only</code> and a grep for <code>PRIVATE KEY</code> / <code>AKIA…</code> before each commit.",
"<b>Key-pair login</b> for local dbt; inside Snowflake dbt needs no credentials at all.",
"<b>Least privilege</b>: TRANSFORMER does the daily work; ACCOUNTADMIN only for integrations. The CLI user cannot change IAM.",
"<b>Public only what is public</b>: only <code>igb-fuel-prices-web/data/*</code> is readable by anyone; the data lake is private.",
"<b>Email addresses</b> stay as placeholders in the repo."
]
}
]
},
{
"id": "sf-ops--lessons",
"short": "Lessons",
"title": "Errors we hit and what they taught",
"sub": "Every one of these happened while building this. Each is a small lesson about how the pieces behave.",
"blocks": [
{
"t": "table",
"head": [
"error",
"cause",
"fix / lesson"
],
"rows": [
[
"AccessDenied on <code>PutRolePolicy</code>",
"The CLI user has S3 rights but no IAM rights.",
"Add the inline policy in the console as admin. Good: the daily user should not edit IAM."
],
[
"syntax error … unexpected 'COMMENT'",
"In <code>CREATE PROCEDURE</code>, <code>COMMENT</code> must come before <code>EXECUTE AS</code>.",
"Clause order matters in Snowflake DDL."
],
[
"Content-Type <code>binary/octet-stream</code>",
"COPY INTO cannot set headers, so nothing compresses the JSON.",
"Gzip in Snowflake, unzip with <code>DecompressionStream</code>."
],
[
"Stale data after a partial build",
"<code>--select web_*</code> rebuilt only the web models.",
"<code>+</code> selectors; production always runs a full <code>dbt build</code>."
],
[
"git push rejected (fetch first)",
"GitHub had a commit the local repo did not.",
"<code>git pull --rebase origin main</code>, then push."
],
[
"fatal: 'origin' does not appear to be a git repository",
"The local repo had no remote.",
"<code>git remote add origin …</code>; a failed push means Vercel and Snowflake still see old code."
],
[
"Vercel <code>metadata.json: 404</code>",
"Old commit deployed, without the <code>/data</code> rewrite.",
"Push; check the deployed commit in Vercel → Deployments."
],
[
"STORAGE_ALLOWED_LOCATIONS lost raw/",
"<code>ALTER … SET</code> replaces the list.",
"Always write the full list."
],
[
"SYSTEM$TASK_RUNTIME_INFO must be called from within a task",
"The function only exists inside a task run.",
"Read the run from <code>TASK_HISTORY</code> instead."
],
[
"Alert said FAILED with no failures",
"<code>LISTAGG</code> of zero rows is <code>''</code>.",
"<code>NULLIF(…, '')</code>."
],
[
"Task times in <code>-0800</code>",
"Account default time zone (Pacific).",
"<code>ALTER USER … SET TIMEZONE = 'Europe/Madrid'</code> (display only)."
]
]
}
]
},
{
"id": "sf-ops--next",
"short": "Next ideas",
"title": "What could come next",
"sub": "Ideas discussed but not built yet.",
"blocks": [
{
"t": "cards",
"items": [
{
"k": "Lambda in the repo + retries",
"v": "Version the scraper in <code>lambda/</code>; extra EventBridge schedules at 05:30 and 07:00 UTC that exit if today's file exists; raise an error when the API fails. Silver already keeps one scrape per day.",
"c": "o"
},
{
"k": "Clean up legacy files",
"v": "<code>scripts/export_gold.py</code> and <code>snowflake/04_tasks.sql</code> are no longer used: delete or mark as historical.",
"c": "n"
},
{
"k": "Road side for highway stations",
"v": "Use the Geoportal \"Margen\" (D/I) so two stations 150 m apart on the A-231 are shown as one per direction.",
"c": "g"
},
{
"k": "Business view",
"v": "The \"empresa\" side of the app.",
"c": "w"
},
{
"k": "README",
"v": "Architecture diagram and decisions on the GitHub front page, for the portfolio.",
"c": "s"
}
]
}
]
}
]
};
