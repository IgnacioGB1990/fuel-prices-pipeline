
// Snowflake documentation pages: texts and code of the project (rendered by sf-core.js)
window.sfPages = window.sfPages || {};
window.sfPages["sf-overview"] = {
"eyebrow": "snowflake · production pipeline",
"title": "Fuel prices in the cloud, every day",
"lede": "The same bronze → silver → gold idea you built by hand in the Postgres lab, now running on its own: AWS fetches the data, Snowflake stores and transforms it with dbt, and the public web app <code>gasolineras.igbdata.com</code> reads the result. Use the tabs above, from left to right, to follow the data.",
"tone": "p",
"steps": [
{
"id": "sf-overview--big",
"short": "Big picture",
"title": "The big picture",
"sub": "Five pieces, each with one job. Data only moves to the right, and every arrow is automatic.",
"blocks": [
{
"t": "flow",
"items": [
{
"k": "Geoportal API",
"v": "Ministry prices for ~12,000 stations",
"c": "a"
},
{
"k": "AWS Lambda",
"v": "<code>daily-web-scraper-gas-stations</code>, 05:00 UTC",
"c": "a"
},
{
"k": "S3 data lake",
"v": "<code>igb-fuel-prices-datalake/raw/…</code> one JSON per day",
"c": "a"
},
{
"k": "Snowflake BRONZE",
"v": "<code>COPY INTO</code> → raw VARIANT table",
"c": "b"
},
{
"k": "dbt SILVER",
"v": "clean, typed, one row per station·fuel·day",
"c": "s"
},
{
"k": "dbt GOLD",
"v": "star schema, OBT, marts, web documents",
"c": "g"
},
{
"k": "S3 web bucket",
"v": "<code>igb-fuel-prices-web/data/*.json.gz</code>",
"c": "a"
},
{
"k": "Vercel",
"v": "React app on <code>gasolineras.igbdata.com</code>",
"c": "w"
}
]
},
{
"t": "why",
"title": "Why this architecture",
"html": [
"<b>Storage and compute are separated.</b> S3 keeps every raw file forever and costs almost nothing; Snowflake only spends money while a query runs (about one minute a day).",
"<b>Raw data is never changed.</b> Bronze is a faithful copy of the files. If a cleaning rule is wrong, you fix the dbt model and rebuild silver and gold from bronze: nothing is lost.",
"<b>Everything is code in GitHub.</b> SQL scripts for the objects, dbt models for the transformations, a JSON config for Vercel. Snowflake reads the dbt code from GitHub before every run, so a <code>git push</code> is how you deploy.",
"<b>No server of your own.</b> Lambda, Snowflake tasks and Vercel are all managed services: there is no computer to keep on, patch or pay for."
]
},
{
"t": "h",
"html": "Who does what"
},
{
"t": "table",
"head": [
"piece",
"job",
"where it lives"
],
"rows": [
[
"AWS Lambda",
"Calls the Geoportal API and writes the day's JSON to S3.",
"AWS, eu-west-3 (Paris). Not in the repo yet."
],
[
"S3 <code>igb-fuel-prices-datalake</code>",
"Data lake: raw files, organised by <code>raw/&lt;source&gt;/&lt;dataset&gt;/</code>.",
"AWS, private bucket."
],
[
"Snowflake <code>FUEL_PRICES</code>",
"Warehouse: BRONZE, SILVER, GOLD and ORCHESTRATION schemas.",
"Snowflake account, warehouse <code>FUEL_PRICES_WH</code> (X-Small)."
],
[
"dbt project",
"All the SQL that turns bronze into silver and gold, with tests.",
"<code>dbt/</code> in GitHub; runs inside Snowflake."
],
[
"Task graph",
"Runs load → dbt → export every day at 10:30 Madrid, then emails if something went wrong.",
"Snowflake, schema <code>ORCHESTRATION</code>."
],
[
"S3 <code>igb-fuel-prices-web</code>",
"Only the two files the web needs: <code>data/stations.json.gz</code>, <code>data/metadata.json.gz</code>.",
"AWS; <code>data/*</code> is public read-only."
],
[
"Vercel",
"Builds and hosts the React app; proxies <code>/data/*</code> to S3.",
"<code>app/</code> in GitHub, domain <code>gasolineras.igbdata.com</code>."
]
]
}
]
},
{
"id": "sf-overview--day",
"short": "A day in the pipeline",
"title": "A day in the pipeline",
"sub": "What happens every day without you touching anything. Times are Madrid time (winter, UTC+1).",
"blocks": [
{
"t": "time",
"items": [
{
"at": "06:00",
"k": "Lambda scrapes the Geoportal",
"v": "EventBridge triggers <code>daily-web-scraper-gas-stations</code> at 05:00 UTC. It writes one file to <code>s3://igb-fuel-prices-datalake/raw/geoportal/station_prices/</code>."
},
{
"at": "10:30",
"k": "LOAD_GEOPORTAL_STATION_PRICES",
"v": "The root task runs <code>COPY INTO</code>: only files not loaded before are read, so it picks up just today's file."
},
{
"at": "10:30",
"k": "FETCH_REPO → DEPLOY_DBT",
"v": "Snowflake pulls the latest commit of <code>main</code> from GitHub and refreshes the dbt project with it."
},
{
"at": "10:31",
"k": "BUILD_DBT",
"v": "<code>dbt build</code>: silver, gold and the web documents are rebuilt, and every test runs. If a test fails, the chain stops here."
},
{
"at": "10:31",
"k": "EXPORT_WEB",
"v": "<code>CALL GOLD.EXPORT_WEB_JSON()</code> writes the two gzipped JSON files to the web bucket."
},
{
"at": "10:31",
"k": "NOTIFY_ON_PROBLEMS",
"v": "The finalizer always runs last. It emails you only if a task failed or the web still shows an old date."
},
{
"at": "10:35",
"k": "The web shows the new prices",
"v": "Readers download <code>/data/*.json.gz</code> through Vercel. CloudFront-style caching is not needed: the files are small and change once a day."
}
]
},
{
"t": "note",
"kind": "tip",
"title": "The whole chain takes about a minute",
"html": [
"In the first real run the five tasks took 3 s, 5 s, 19 s, 30 s and 2 s. With an X-Small warehouse (1 credit per hour, billed per second with a 60-second minimum) that is a tiny fraction of a credit per day."
]
},
{
"t": "note",
"kind": "info",
"title": "Why 10:30 and not 06:05?",
"html": [
"The Lambda takes a few minutes and has failed now and then. Waiting until 10:30 leaves room for a manual re-run or, later, for automatic retries at +30 min and +2 h, without changing anything in Snowflake."
]
}
]
},
{
"id": "sf-overview--repo",
"short": "Repository",
"title": "The repository",
"sub": "Everything lives in <code>github.com/IgnacioGB1990/fuel-prices-pipeline</code> (public). This is what each folder is for.",
"blocks": [
{
"t": "code",
"title": "Folder layout",
"code": "fuel-prices-pipeline/\n├── snowflake/                     # SQL you run once in a Snowsight worksheet\n│   ├── 00_account_setup.sql       # roles, warehouse, resource monitor, S3 integration\n│   ├── 01_database_and_schemas.sql# FUEL_PRICES + BRONZE / SILVER / GOLD\n│   ├── 02_bronze_ingestion_objects.sql  # file formats, stage, raw tables\n│   ├── 03_initial_load.sql        # first COPY INTO of every file in S3\n│   ├── 04_tasks.sql               # first daily load task (replaced by 06)\n│   ├── 05_web_export.sql          # web stage + EXPORT_WEB_JSON procedure\n│   ├── 06_orchestration.sql       # Git repo, dbt project, daily task graph\n│   └── 07_notifications.sql       # email alert (finalizer task)\n├── dbt/                           # the dbt project (what Snowflake runs every day)\n│   ├── dbt_project.yml            # project config: paths, vars, materializations\n│   ├── profiles.yml               # connection for your laptop (env vars, key pair)\n│   ├── dbt_projects_profiles.yml  # connection inside Snowflake (no secrets)\n│   ├── macros/                    # reusable Jinja: schema names, text helpers\n│   ├── models/bronze/             # sources: the raw tables, declared not built\n│   ├── models/silver/             # cleaned entities\n│   ├── models/gold/               # star schema, OBT, marts\n│   ├── models/gold/web/           # the JSON documents for the web app\n│   └── tests/                     # custom tests (singular tests)\n├── aws/                           # IAM and bucket policies (no account IDs)\n├── scripts/export_gold.py         # old local export (replaced by 05)\n├── app/                           # React + Vite web app, deployed by Vercel\n│   ├── vercel.json                # build settings + /data rewrite to S3\n│   └── src/                       # App.jsx, maps, filters...\n├── pyproject.toml / uv.lock       # Python deps for dbt on your laptop (uv)\n└── .gitignore                     # keeps .env, keys and build output out of git",
"lang": "text"
},
{
"t": "why",
"title": "How the numbered scripts work",
"html": [
"The <code>snowflake/</code> scripts are run <b>once, in order</b>, by you, in a Snowsight worksheet. They create objects (roles, stages, tasks). The daily work is not in them: it is in the task graph that <code>06</code> creates and in the dbt project. If you rebuilt the account from scratch, running 00 → 07 in order would recreate everything."
]
}
]
},
{
"id": "sf-overview--vs",
"short": "Postgres vs Snowflake",
"title": "From the Postgres lab to Snowflake",
"sub": "The lab taught the logic; Snowflake runs it in production. Most ideas carry over one to one.",
"blocks": [
{
"t": "table",
"head": [
"concept",
"Postgres lab",
"Snowflake project"
],
"rows": [
[
"raw JSON",
"<code>jsonb</code> column",
"<code>VARIANT</code> column, path syntax <code>raw:precios</code>"
],
[
"unpivot an object",
"<code>jsonb_each(raw-&gt;'precios')</code>",
"<code>LATERAL FLATTEN(input =&gt; raw:precios)</code>"
],
[
"loading files",
"<code>COPY … FROM</code> a local file, by hand",
"<code>COPY INTO</code> from an S3 stage, automatic, remembers loaded files"
],
[
"transformations",
"SQL scripts run step by step",
"dbt models: one <code>SELECT</code> per table, dependencies with <code>ref()</code>"
],
[
"checks",
"profiling queries you read",
"dbt tests that stop the pipeline when they fail"
],
[
"scheduling",
"you press Run",
"Snowflake tasks chained with <code>AFTER</code>"
],
[
"compute",
"your laptop",
"virtual warehouse that starts, runs and suspends itself"
],
[
"who can do what",
"one superuser",
"roles: <code>ACCOUNTADMIN</code>, <code>TRANSFORMER</code>, <code>REPORTER</code>"
],
[
"median",
"<code>percentile_cont(0.5)</code>",
"<code>MEDIAN()</code>, also as a window function"
]
]
},
{
"t": "why",
"title": "The rules are the same",
"html": [
"Every cleaning rule in silver (brand, coordinates, province from the postal code, fuel category, tax zone, outliers at 25% from the median, stale prices after 7 days) comes from the bronze profiling of the Postgres lab, steps 4.x. The comments in the dbt models point to those steps."
],
"tone": "s"
}
]
}
]
};
window.sfPages["sf-setup"] = {
"eyebrow": "step 1 · account setup",
"title": "Snowflake and AWS foundations",
"lede": "Done once, as <code>ACCOUNTADMIN</code>: who can do what (roles), where queries run (warehouse), a spending cap, and a secure bridge to S3 without storing any AWS key in Snowflake.",
"tone": "p",
"steps": [
{
"id": "sf-setup--concepts",
"short": "Concepts",
"title": "Snowflake in five ideas",
"sub": "Before the SQL, the vocabulary. Every object you will create fits in one of these.",
"blocks": [
{
"t": "cards",
"items": [
{
"k": "Account",
"v": "Your Snowflake instance. Shows times in its own time zone (yours shows <code>-0800</code>, Pacific, the default).",
"c": "n"
},
{
"k": "Warehouse",
"v": "Compute: a cluster that runs queries. Billed in credits per second while running; suspends itself when idle. Has no data.",
"c": "o"
},
{
"k": "Database · Schema",
"v": "Storage: <code>FUEL_PRICES</code> with schemas <code>BRONZE</code>, <code>SILVER</code>, <code>GOLD</code>, <code>ORCHESTRATION</code>.",
"c": "b"
},
{
"k": "Role",
"v": "A bundle of privileges. Objects are owned by a role, not a person. You switch with <code>USE ROLE</code>.",
"c": "s"
},
{
"k": "Integration",
"v": "An account-level bridge to the outside world: S3, GitHub, email. Created by <code>ACCOUNTADMIN</code>, used by other roles.",
"c": "g"
}
]
},
{
"t": "why",
"title": "Storage and compute are billed separately",
"html": [
"Data in tables costs a little per TB per month. Queries cost credits only while a warehouse runs. That is why the warehouse has <code>AUTO_SUSPEND = 60</code>: after a minute without queries it stops and stops costing."
]
},
{
"t": "table",
"head": [
"role",
"used for",
"in this project"
],
"rows": [
[
"ACCOUNTADMIN",
"Everything at account level. Use it only when a script says so.",
"Integrations (S3, GitHub, email), resource monitor, roles."
],
[
"SECURITYADMIN",
"Grants.",
"Read access on GOLD for REPORTER."
],
[
"TRANSFORMER",
"Owns <code>FUEL_PRICES</code>: loads, dbt, tasks.",
"Your default role. Every daily task runs as TRANSFORMER."
],
[
"REPORTER",
"Read-only on GOLD.",
"For a BI tool or a read-only app user, if you ever add one."
]
]
}
]
},
{
"id": "sf-setup--roles",
"short": "Roles & warehouse",
"title": "Roles, warehouse and spending cap",
"sub": "First half of <code>snowflake/00_account_setup.sql</code>.",
"blocks": [
{
"t": "code",
"title": "Roles, warehouse, resource monitor",
"code": "-- =====================================================================\n-- 00_account_setup.sql\n-- Account-level objects: roles, warehouse, cost control, S3 integration.\n-- Run as ACCOUNTADMIN, once.\n-- =====================================================================\nUSE ROLE ACCOUNTADMIN;\n\n-- ---------------------------------------------------------------------\n-- Roles\n--   TRANSFORMER : owns FUEL_PRICES, loads raw data and runs dbt\n--   REPORTER    : read-only access to GOLD (for the app / BI)\n-- ---------------------------------------------------------------------\nCREATE ROLE IF NOT EXISTS TRANSFORMER COMMENT = 'Owns FUEL_PRICES: loads raw data and runs dbt';\nCREATE ROLE IF NOT EXISTS REPORTER    COMMENT = 'Read-only access to FUEL_PRICES.GOLD';\n\nGRANT ROLE TRANSFORMER TO ROLE SYSADMIN;     -- admins can always see project objects\nGRANT ROLE REPORTER    TO ROLE SYSADMIN;\n\nGRANT ROLE TRANSFORMER TO USER \"igarciabarrerog\";\nGRANT ROLE REPORTER    TO USER \"igarciabarrerog\";\n\n-- TRANSFORMER creates the database itself, so it owns everything inside it\nGRANT CREATE DATABASE ON ACCOUNT TO ROLE TRANSFORMER;\nGRANT EXECUTE TASK    ON ACCOUNT TO ROLE TRANSFORMER;\n\n-- ---------------------------------------------------------------------\n-- Warehouse (X-Small, suspends after 60 s, 10 min query timeout)\n-- ---------------------------------------------------------------------\nCREATE WAREHOUSE IF NOT EXISTS FUEL_PRICES_WH\n  WAREHOUSE_SIZE = 'XSMALL'\n  AUTO_SUSPEND = 60\n  AUTO_RESUME = TRUE\n  INITIALLY_SUSPENDED = TRUE\n  STATEMENT_TIMEOUT_IN_SECONDS = 600\n  COMMENT = 'Compute for the fuel prices pipeline (loads + dbt)';\n\nGRANT USAGE, OPERATE ON WAREHOUSE FUEL_PRICES_WH TO ROLE TRANSFORMER;\nGRANT USAGE          ON WAREHOUSE FUEL_PRICES_WH TO ROLE REPORTER;\n\n-- ---------------------------------------------------------------------\n-- Cost control: max 10 credits/month on this warehouse\n-- ---------------------------------------------------------------------\nCREATE RESOURCE MONITOR IF NOT EXISTS FUEL_PRICES_MONITOR\n  WITH CREDIT_QUOTA = 10\n  FREQUENCY = MONTHLY\n  START_TIMESTAMP = IMMEDIATELY\n  TRIGGERS\n    ON 75 PERCENT DO NOTIFY\n    ON 100 PERCENT DO SUSPEND;\n\nALTER WAREHOUSE FUEL_PRICES_WH SET RESOURCE_MONITOR = FUEL_PRICES_MONITOR;\n\nALTER USER \"igarciabarrerog\" SET\n  DEFAULT_ROLE = TRANSFORMER\n  DEFAULT_WAREHOUSE = FUEL_PRICES_WH;\n\n",
"lang": "sql",
"tag": "Snowsight · ACCOUNTADMIN",
"file": "snowflake/00_account_setup.sql"
},
{
"t": "h",
"html": "Line by line"
},
{
"t": "table",
"head": [
"statement",
"what it does and why"
],
"rows": [
[
"CREATE ROLE … TRANSFORMER",
"The role that will own the database. Separating it from ACCOUNTADMIN means daily work never runs with full power."
],
[
"GRANT ROLE … TO ROLE SYSADMIN",
"Snowflake best practice: custom roles roll up to SYSADMIN, so admins can always see the objects."
],
[
"GRANT ROLE … TO USER",
"Lets your user switch to TRANSFORMER and REPORTER."
],
[
"GRANT CREATE DATABASE",
"TRANSFORMER creates the database itself, so it <b>owns</b> it and everything inside (schemas, tables, tasks) without more grants."
],
[
"GRANT EXECUTE TASK",
"An account-level privilege: without it a role can create tasks but they never run."
],
[
"WAREHOUSE_SIZE = XSMALL",
"Smallest size: 1 credit/hour. Plenty for ~4 million rows."
],
[
"AUTO_SUSPEND = 60 · AUTO_RESUME",
"Stops after 60 s idle and starts by itself on the next query."
],
[
"STATEMENT_TIMEOUT_IN_SECONDS = 600",
"A runaway query is killed after 10 minutes instead of burning credits."
],
[
"RESOURCE MONITOR … 10 credits",
"Hard cap per month: notify at 75%, suspend the warehouse at 100%. Your safety net against surprises."
],
[
"DEFAULT_ROLE / DEFAULT_WAREHOUSE",
"So a new worksheet opens already as TRANSFORMER on FUEL_PRICES_WH."
]
]
},
{
"t": "note",
"kind": "tip",
"title": "Show times in Madrid time",
"html": [
"Task history shows <code>-0800</code> because that is the account default. Only for display:",
"<code>ALTER USER \"igarciabarrerog\" SET TIMEZONE = 'Europe/Madrid';</code> — task schedules keep their own zone (<code>CRON … Europe/Madrid</code>)."
]
}
]
},
{
"id": "sf-setup--s3",
"short": "S3 integration",
"title": "A bridge to S3 without keys",
"sub": "Snowflake needs to read <code>raw/</code> in the data lake (and later write <code>data/</code> in the web bucket). Instead of an AWS access key, it assumes an IAM role.",
"blocks": [
{
"t": "code",
"title": "Storage integration",
"code": "-- S3 access through an IAM role (no access keys stored in Snowflake)\n-- Replace 123456789012 with your 12-digit AWS account ID.\n-- ---------------------------------------------------------------------\nCREATE STORAGE INTEGRATION IF NOT EXISTS S3_FUEL_PRICES_INT\n  TYPE = EXTERNAL_STAGE\n  STORAGE_PROVIDER = 'S3'\n  ENABLED = TRUE\n  STORAGE_AWS_ROLE_ARN = 'arn:aws:iam::123456789012:role/snowflake-fuel-prices-role'\n  STORAGE_ALLOWED_LOCATIONS = ('s3://igb-fuel-prices-datalake/raw/')\n  COMMENT = 'Read access to the raw/ prefix of the fuel prices data lake';\n\nGRANT USAGE ON INTEGRATION S3_FUEL_PRICES_INT TO ROLE TRANSFORMER;\n\n-- Copy STORAGE_AWS_IAM_USER_ARN and STORAGE_AWS_EXTERNAL_ID from the\n-- result below: they go into the IAM role trust policy in AWS.\nDESC INTEGRATION S3_FUEL_PRICES_INT;\n",
"lang": "sql",
"tag": "Snowsight · ACCOUNTADMIN",
"file": "snowflake/00_account_setup.sql"
},
{
"t": "h",
"html": "How the handshake works"
},
{
"t": "olist",
"items": [
"In AWS you create an IAM role, <code>snowflake-fuel-prices-role</code>, with a policy that allows reading <code>s3://igb-fuel-prices-datalake/raw/*</code>.",
"In Snowflake you create the <code>STORAGE INTEGRATION</code> pointing at that role's ARN. <code>STORAGE_ALLOWED_LOCATIONS</code> is a second fence: even if the IAM policy allowed more, Snowflake only touches these prefixes.",
"<code>DESC INTEGRATION</code> returns two values: <code>STORAGE_AWS_IAM_USER_ARN</code> (Snowflake's own AWS user) and <code>STORAGE_AWS_EXTERNAL_ID</code> (a secret word for your account).",
"Back in AWS you paste both into the role's <b>trust policy</b>: \"this role may be assumed by that Snowflake user, only if it presents that external ID\".",
"Now any stage that uses the integration reads S3 with temporary credentials. No key is stored anywhere."
]
},
{
"t": "code",
"title": "IAM role trust policy (shape)",
"code": "{\n  \"Version\": \"2012-10-17\",\n  \"Statement\": [\n    {\n      \"Effect\": \"Allow\",\n      \"Principal\": { \"AWS\": \"<STORAGE_AWS_IAM_USER_ARN from DESC INTEGRATION>\" },\n      \"Action\": \"sts:AssumeRole\",\n      \"Condition\": { \"StringEquals\": { \"sts:ExternalId\": \"<STORAGE_AWS_EXTERNAL_ID>\" } }\n    }\n  ]\n}",
"lang": "json",
"tag": "AWS IAM · role → Trust relationships",
"hint": "The shape of the trust relationship. The two values come from <code>DESC INTEGRATION</code>; never paste them in public places."
},
{
"t": "code",
"title": "IAM permissions for raw/ (typical shape)",
"code": "{\n  \"Version\": \"2012-10-17\",\n  \"Statement\": [\n    { \"Effect\": \"Allow\",\n      \"Action\": [\"s3:GetObject\", \"s3:GetObjectVersion\"],\n      \"Resource\": \"arn:aws:s3:::igb-fuel-prices-datalake/raw/*\" },\n    { \"Effect\": \"Allow\",\n      \"Action\": \"s3:ListBucket\",\n      \"Resource\": \"arn:aws:s3:::igb-fuel-prices-datalake\",\n      \"Condition\": { \"StringLike\": { \"s3:prefix\": [\"raw/*\"] } } }\n  ]\n}",
"lang": "json",
"tag": "AWS IAM · role → Permissions",
"hint": "Read-only on <code>raw/</code>: the minimum a stage needs to <code>LIST</code> and <code>COPY</code>. The web export later adds a second policy for the web bucket (step \"web export\")."
},
{
"t": "note",
"kind": "warn",
"title": "Your AWS account ID stays private",
"html": [
"ARNs contain your 12-digit account ID. In the repo and in this page it is always the placeholder <code>123456789012</code>. When you paste AWS errors anywhere, cut the ARN or replace the number."
]
}
]
},
{
"id": "sf-setup--db",
"short": "Database & schemas",
"title": "Database and medallion schemas",
"sub": "<code>snowflake/01_database_and_schemas.sql</code>: created as TRANSFORMER, so TRANSFORMER owns them.",
"blocks": [
{
"t": "code",
"title": "Database, schemas and read access",
"code": "-- =====================================================================\n-- 01_database_and_schemas.sql\n-- Database and medallion schemas, owned by TRANSFORMER.\n-- =====================================================================\nUSE ROLE TRANSFORMER;\nUSE WAREHOUSE FUEL_PRICES_WH;\n\nCREATE DATABASE IF NOT EXISTS FUEL_PRICES\n  COMMENT = 'Spanish gas station fuel prices: raw data, cleaned entities and marts';\n\nUSE DATABASE FUEL_PRICES;\n\nCREATE SCHEMA IF NOT EXISTS BRONZE\n  COMMENT = 'Raw data loaded from S3 with COPY INTO. Never modified. Also holds stages, file formats and load tasks.';\nCREATE SCHEMA IF NOT EXISTS SILVER\n  COMMENT = 'Cleaned, typed and deduplicated entities. Built by dbt.';\nCREATE SCHEMA IF NOT EXISTS GOLD\n  COMMENT = 'Consumption-ready dimensions, facts and aggregates. Built by dbt.';\n\nDROP SCHEMA IF EXISTS PUBLIC;   -- not used\n\n-- ---------------------------------------------------------------------\n-- REPORTER: read-only on GOLD, including tables dbt creates in the future\n-- ---------------------------------------------------------------------\nUSE ROLE SECURITYADMIN;\n\nGRANT USAGE  ON DATABASE FUEL_PRICES      TO ROLE REPORTER;\nGRANT USAGE  ON SCHEMA   FUEL_PRICES.GOLD TO ROLE REPORTER;\nGRANT SELECT ON FUTURE TABLES IN SCHEMA FUEL_PRICES.GOLD TO ROLE REPORTER;\nGRANT SELECT ON FUTURE VIEWS  IN SCHEMA FUEL_PRICES.GOLD TO ROLE REPORTER;\n\nSHOW SCHEMAS IN DATABASE FUEL_PRICES;   -- owner should be TRANSFORMER for BRONZE, SILVER and GOLD\n",
"lang": "sql",
"tag": "Snowsight · TRANSFORMER, then SECURITYADMIN",
"file": "snowflake/01_database_and_schemas.sql"
},
{
"t": "why",
"title": "Ownership is the simplest permission model",
"html": [
"Because TRANSFORMER created <code>FUEL_PRICES</code>, it owns every schema, table and task inside. dbt (running as TRANSFORMER) can create and replace tables without a single extra grant.",
"<code>GRANT SELECT ON FUTURE TABLES</code> is the trick for dbt: every time dbt recreates a gold table, REPORTER can read it automatically. A normal <code>GRANT … ON ALL TABLES</code> would be lost at the next rebuild."
]
},
{
"t": "table",
"head": [
"schema",
"contents",
"built by"
],
"rows": [
[
"BRONZE",
"Raw tables, file formats, the S3 stage.",
"SQL scripts 02–03 and the daily <code>COPY INTO</code>."
],
[
"SILVER",
"Clean entities: prices per day, stations, price changes.",
"dbt"
],
[
"GOLD",
"Dimensions, fact, OBT, marts, web documents, web stage and export procedure.",
"dbt (+ script 05)"
],
[
"ORCHESTRATION",
"Git repository clone, dbt project object, task graph, alert procedure.",
"scripts 06–07"
],
[
"DBT_DEV",
"Fallback schema for any model without <code>+schema</code> (none today).",
"dbt"
]
]
}
]
},
{
"id": "sf-setup--keys",
"short": "Key-pair login",
"title": "Connecting from your laptop with a key pair",
"sub": "dbt on your Mac connects to Snowflake as your user. It does it with a key pair, not a password: no MFA prompt, nothing secret in the repo.",
"blocks": [
{
"t": "p",
"html": "A key pair is two files: a <b>private key</b> that stays on your computer, and a <b>public key</b> you give to Snowflake. Snowflake can check that a request was signed with the private key without ever seeing it."
},
{
"t": "code",
"title": "Create the key pair and register it (typical commands)",
"code": "# On your Mac, in a folder that is NOT inside the repo (e.g. ~/.snowflake/)\nopenssl genrsa 2048 | openssl pkcs8 -topk8 -inform PEM -out rsa_key.p8 -nocrypt\nopenssl rsa -in rsa_key.p8 -pubout -out rsa_key.pub\n\n# Print the public key without the BEGIN/END lines, to paste in Snowflake\ngrep -v \"PUBLIC KEY\" rsa_key.pub | tr -d '\\n'\n",
"lang": "bash",
"tag": "Terminal",
"hint": "The standard way to create a Snowflake key pair. Keep <code>rsa_key.p8</code> private: it is the password."
},
{
"t": "code",
"title": "Give Snowflake the public key",
"code": "USE ROLE ACCOUNTADMIN;\nALTER USER \"igarciabarrerog\" SET RSA_PUBLIC_KEY = 'MIIBIjANBgkqh...';   -- the text printed above\nDESC USER \"igarciabarrerog\";   -- RSA_PUBLIC_KEY_FP shows the fingerprint",
"lang": "sql",
"tag": "Snowsight · ACCOUNTADMIN"
},
{
"t": "code",
"title": "dbt/profiles.yml",
"code": "# dbt connection profile. Contains no secrets: every sensitive value comes\n# from environment variables, loaded from the project's .env file:\n#   uv run --env-file ../.env dbt <command>\n# Authentication: key pair (private key on disk, public key on the\n# Snowflake user). Not affected by MFA, works for scheduled runs.\nfuel_prices:\n  target: dev\n  outputs:\n    dev:\n      type: snowflake\n      account: \"{{ env_var('SNOWFLAKE_ACCOUNT') }}\"\n      user: \"{{ env_var('SNOWFLAKE_USER') }}\"\n      authenticator: snowflake_jwt\n      private_key_path: \"{{ env_var('SNOWFLAKE_PRIVATE_KEY_PATH') }}\"\n      role: TRANSFORMER\n      warehouse: FUEL_PRICES_WH\n      database: FUEL_PRICES\n      schema: DBT_DEV          # fallback for models without +schema\n      threads: 4\n",
"lang": "yaml",
"tag": "repo",
"hint": "Every sensitive value is an <code>env_var()</code>. The values live in <code>.env</code> at the repo root, which <code>.gitignore</code> keeps out of GitHub.",
"file": "dbt/profiles.yml"
},
{
"t": "code",
"title": ".env (names only: never commit this file)",
"code": "SNOWFLAKE_ACCOUNT=<orgname-accountname>\nSNOWFLAKE_USER=igarciabarrerog\nSNOWFLAKE_PRIVATE_KEY_PATH=/Users/<you>/.snowflake/rsa_key.p8",
"lang": "bash",
"tag": "local only"
},
{
"t": "code",
"title": "Run dbt locally",
"code": "cd ~/Desktop/Apps/fuel-prices-pipeline/dbt\nuv run --env-file ../.env dbt debug      # checks the connection\nuv run --env-file ../.env dbt build      # builds and tests everything",
"lang": "bash",
"tag": "Terminal",
"hint": "<code>uv run --env-file</code> loads the variables only for that command, so they never sit in your shell. <code>uv</code> also uses the exact dbt version pinned in <code>uv.lock</code> (dbt 1.12.x)."
},
{
"t": "code",
"title": ".gitignore",
"code": "# Python\n__pycache__/\n*.py[oc]\n.venv/\n\n# dbt\ndbt/target/\ndbt/dbt_packages/\ndbt/logs/\ndbt/.user.yml\nlogs/\n\n# App (generated: dependencies, build, and the daily data export)\napp/node_modules/\napp/dist/\napp/public/data/\n\n# Secrets: never commit these\n.env\n.env.*\n*.p8\n*.pem\n*.key\n*.p12\n*.pfx\nrsa_key*\nid_rsa*\n\n# OS / editors\n.DS_Store\n.vscode/\n.idea/\n",
"lang": "bash",
"tag": "repo",
"file": ".gitignore"
}
]
}
]
};
window.sfPages["sf-bronze"] = {
"eyebrow": "step 2 · bronze · ingestion",
"title": "From S3 files to raw tables",
"lede": "Bronze keeps the data exactly as it arrives: one row per station per file, the whole station in a <code>VARIANT</code> column, plus three lineage columns. Nothing is cleaned here.",
"tone": "b",
"steps": [
{
"id": "sf-bronze--objects",
"short": "Formats & stage",
"title": "File formats and the S3 stage",
"sub": "Two reusable objects tell Snowflake <b>how</b> to read a file and <b>where</b> the files are.",
"blocks": [
{
"t": "code",
"title": "File formats and stage",
"code": "-- =====================================================================\n-- 02_bronze_ingestion_objects.sql\n-- File formats, the S3 stage and the raw tables in BRONZE.\n-- Every raw table = source columns (all VARCHAR, as in the file)\n-- + load metadata (_source_file, _file_row_number, _loaded_at).\n-- =====================================================================\nUSE ROLE TRANSFORMER;\nUSE WAREHOUSE FUEL_PRICES_WH;\nUSE DATABASE FUEL_PRICES;\nUSE SCHEMA BRONZE;\n\n-- ---------------------------------------------------------------------\n-- File formats\n-- ---------------------------------------------------------------------\nCREATE OR REPLACE FILE FORMAT FF_JSON\n  TYPE = JSON\n  STRIP_OUTER_ARRAY = TRUE                 -- each element of [ ... ] becomes a row\n  COMMENT = 'JSON files whose top level is an array of records';\n\nCREATE OR REPLACE FILE FORMAT FF_CSV_SEMICOLON\n  TYPE = CSV\n  FIELD_DELIMITER = ';'\n  SKIP_HEADER = 1\n  FIELD_OPTIONALLY_ENCLOSED_BY = '\"'\n  TRIM_SPACE = TRUE\n  EMPTY_FIELD_AS_NULL = TRUE\n  ERROR_ON_COLUMN_COUNT_MISMATCH = FALSE   -- lines end with trailing empty fields\n  COMMENT = 'CSV with ; delimiter and header row (provincial consumption)';\n\nCREATE OR REPLACE FILE FORMAT FF_CSV_COMMA\n  TYPE = CSV\n  FIELD_DELIMITER = ','\n  SKIP_HEADER = 1\n  FIELD_OPTIONALLY_ENCLOSED_BY = '\"'       -- names like \"Coruña, A\" contain commas\n  TRIM_SPACE = TRUE\n  EMPTY_FIELD_AS_NULL = TRUE\n  ERROR_ON_COLUMN_COUNT_MISMATCH = TRUE    -- strict: every row must have all columns\n  COMMENT = 'CSV with , delimiter and header row (DGT municipal data)';\n\n-- ---------------------------------------------------------------------\n-- One stage for the whole raw/ prefix; each dataset is a sub-path\n-- ---------------------------------------------------------------------\nCREATE OR REPLACE STAGE S3_RAW_STAGE\n  URL = 's3://igb-fuel-prices-datalake/raw/'\n  STORAGE_INTEGRATION = S3_FUEL_PRICES_INT\n  COMMENT = 'Raw landing zone in S3: raw/<source>/<dataset>/';\n\n-- CHECKPOINT: must list your files.\n-- An access error here means the IAM role / trust policy needs fixing.\nLIST @S3_RAW_STAGE;\n\n",
"lang": "sql",
"tag": "Snowsight · TRANSFORMER",
"file": "snowflake/02_bronze_ingestion_objects.sql"
},
{
"t": "table",
"head": [
"object",
"meaning"
],
"rows": [
[
"FILE FORMAT FF_JSON",
"<code>STRIP_OUTER_ARRAY = TRUE</code>: the Lambda writes <code>[ {station}, {station}, … ]</code>; each element becomes one row instead of the whole file being one huge row."
],
[
"FF_CSV_SEMICOLON / FF_CSV_COMMA",
"For the two reference CSVs (provincial consumption, DGT municipal data). <code>FIELD_OPTIONALLY_ENCLOSED_BY</code> handles names like <code>\"Coruña, A\"</code>."
],
[
"STAGE S3_RAW_STAGE",
"A named pointer to <code>s3://…/raw/</code> through the integration. Each dataset is a sub-path: <code>@S3_RAW_STAGE/geoportal/station_prices/</code>."
],
[
"LIST @S3_RAW_STAGE",
"The first real test of the S3 handshake. An access error here means the IAM role or its trust policy is wrong."
]
]
},
{
"t": "why",
"title": "A stage is like a mounted folder",
"html": [
"After <code>CREATE STAGE</code> you can treat S3 as a folder: <code>LIST</code> it, <code>SELECT $1 FROM @stage/file.json</code> to peek inside a file without loading it, or <code>COPY INTO</code> a table. The same idea is used in reverse for the web export: a stage that points at the web bucket, and <code>COPY INTO @stage</code> to write files."
],
"tone": "b"
}
]
},
{
"id": "sf-bronze--tables",
"short": "Raw tables",
"title": "Raw tables: VARIANT plus lineage",
"sub": "The Geoportal table is four columns. The CSV tables keep every column as <code>VARCHAR</code>, exactly as in the file.",
"blocks": [
{
"t": "code",
"title": "Geoportal raw table",
"code": "CREATE TABLE IF NOT EXISTS GEOPORTAL_STATION_PRICES (\n    raw               VARIANT       COMMENT 'Full station record as returned by the scraper',\n    _source_file      VARCHAR       COMMENT 'S3 file the row was loaded from',\n    _file_row_number  NUMBER        COMMENT 'Row position inside the source file',\n    _loaded_at        TIMESTAMP_TZ  DEFAULT CURRENT_TIMESTAMP() COMMENT 'When the row was loaded'\n)\nCOMMENT = 'Raw daily fuel prices per station (Geoportal). Source: raw/geoportal/station_prices/';",
"lang": "sql",
"tag": "Snowsight · TRANSFORMER",
"file": "snowflake/02_bronze_ingestion_objects.sql"
},
{
"t": "why",
"title": "Why VARIANT and not one column per field",
"html": [
"If the Ministry adds or renames a field tomorrow, a typed table would make <code>COPY INTO</code> fail and you would lose a day. A <code>VARIANT</code> accepts any JSON. Silver decides which fields matter and how to type them, and that is code you can change and replay.",
"The three underscore columns are <b>lineage</b>: which file, which row, when. They let silver pick the right scrape of the day and let you trace any price back to its file."
],
"tone": "b"
},
{
"t": "code",
"title": "Reading a VARIANT",
"code": "-- Path syntax: column:field, :: casts\nSELECT\n    raw:id::STRING          AS id,\n    raw:rotulo::STRING      AS brand,\n    raw:scraped_at::TIMESTAMP_TZ AS scraped_at,\n    raw:precios             AS prices_object,          -- still VARIANT\n    raw:precios:\"Gasoleo A\":precio::STRING AS diesel   -- nested key with a space: quotes\nFROM FUEL_PRICES.BRONZE.GEOPORTAL_STATION_PRICES\nLIMIT 5;",
"lang": "sql",
"tag": "try it",
"hint": "<code>raw:precios</code> returns a nested object. Without <code>::STRING</code> you get JSON with quotes; with it you get the plain value."
},
{
"t": "code",
"title": "Provincial consumption table (CSV)",
"code": "CREATE TABLE IF NOT EXISTS PROVINCIAL_PETROLEUM_CONSUMPTION (\n    fecha             VARCHAR       COMMENT 'Month, YYYY-MM',\n    ccaa              VARCHAR       COMMENT 'Autonomous community',\n    provincia         VARCHAR       COMMENT 'Province name',\n    tipo_producto     VARCHAR       COMMENT 'Product type (GASOLEO A, GLP...)',\n    consumo_tm        VARCHAR       COMMENT 'Consumption in tonnes, as text',\n    _source_file      VARCHAR       COMMENT 'S3 file the row was loaded from',\n    _file_row_number  NUMBER        COMMENT 'Row position inside the source file',\n    _loaded_at        TIMESTAMP_TZ  DEFAULT CURRENT_TIMESTAMP() COMMENT 'When the row was loaded'\n)\nCOMMENT = 'Raw provincial petroleum consumption. Source: raw/consumption/provincial_petroleum_consumption/';\n\n",
"lang": "sql",
"tag": "Snowsight",
"hint": "The DGT municipal table (57 columns, in file order) is in the same script; it is long, so it is not repeated here. Both CSV tables are loaded once and are not used by the web app yet.",
"file": "snowflake/02_bronze_ingestion_objects.sql"
}
]
},
{
"id": "sf-bronze--load",
"short": "COPY INTO",
"title": "Loading the files: COPY INTO",
"sub": "<code>snowflake/03_initial_load.sql</code> loaded every file that was already in S3. The same statement now runs every day.",
"blocks": [
{
"t": "code",
"title": "Geoportal load",
"code": "COPY INTO GEOPORTAL_STATION_PRICES (raw, _source_file, _file_row_number)\n  FROM (\n    SELECT $1, METADATA$FILENAME, METADATA$FILE_ROW_NUMBER\n    FROM @S3_RAW_STAGE/geoportal/station_prices/\n  )\n  FILE_FORMAT = (FORMAT_NAME = 'FUEL_PRICES.BRONZE.FF_JSON')\n  PATTERN = '.*\\\\.json';",
"lang": "sql",
"tag": "Snowsight · TRANSFORMER",
"file": "snowflake/03_initial_load.sql"
},
{
"t": "table",
"head": [
"piece",
"meaning"
],
"rows": [
[
"$1",
"The whole record of each row of the file (for JSON, the object). <code>$2, $3…</code> are CSV columns."
],
[
"METADATA$FILENAME",
"Path of the file inside the stage: becomes <code>_source_file</code>."
],
[
"METADATA$FILE_ROW_NUMBER",
"Position of the row in the file: <code>_file_row_number</code>."
],
[
"_loaded_at",
"Not listed: it takes its <code>DEFAULT CURRENT_TIMESTAMP()</code>."
],
[
"PATTERN",
"A regex: only <code>.json</code> files. (In SQL the backslash is doubled: <code>'.*\\\\.json'</code>.)"
]
]
},
{
"t": "why",
"title": "COPY INTO remembers what it loaded",
"html": [
"Snowflake keeps <b>load metadata</b> per table for 64 days: file name plus checksum. Running the same <code>COPY INTO</code> again skips files already loaded. That is why the daily task can simply run the same statement on the whole folder and only today's file comes in. No bookkeeping table, no \"last loaded date\"."
],
"tone": "b"
},
{
"t": "code",
"title": "Checks after loading",
"code": "-- A. Rows per table and per file\nSELECT 'GEOPORTAL_STATION_PRICES' AS table_name, COUNT(*) AS rows_, COUNT(DISTINCT _source_file) AS files\nFROM GEOPORTAL_STATION_PRICES\nUNION ALL\nSELECT 'PROVINCIAL_PETROLEUM_CONSUMPTION', COUNT(*), COUNT(DISTINCT _source_file)\nFROM PROVINCIAL_PETROLEUM_CONSUMPTION\nUNION ALL\nSELECT 'DGT_MUNICIPAL_DATA', COUNT(*), COUNT(DISTINCT _source_file)\nFROM DGT_MUNICIPAL_DATA;\n\n-- B. Geoportal: one row per scrape day, ~12,000 stations each\nSELECT raw:scraped_at::DATE AS scrape_day, COUNT(*) AS stations\nFROM GEOPORTAL_STATION_PRICES\nGROUP BY 1\nORDER BY 1;\n\n-- C. DGT: expected 8,184 municipalities, 52 of them \"Sin Especificar\"\nSELECT COUNT(*)                                        AS municipalities,\n       COUNT(DISTINCT codigo_ine)                      AS distinct_ine_codes,\n       COUNT_IF(municipio ILIKE '%Sin Especificar%')   AS sin_especificar\nFROM DGT_MUNICIPAL_DATA;\n\n-- D. Quick look at each table\nSELECT raw:id::STRING AS id, raw:rotulo::STRING AS rotulo, raw:provincia::STRING AS provincia,\n       raw:scraped_at::STRING AS scraped_at, _source_file\nFROM GEOPORTAL_STATION_PRICES\nLIMIT 5;\n\nSELECT * FROM PROVINCIAL_PETROLEUM_CONSUMPTION LIMIT 5;\n\nSELECT codigo_ine, municipio, provincia, comunidad_autonoma, poblacion_total, parque_turismos, _source_file\nFROM DGT_MUNICIPAL_DATA\nLIMIT 5;\n",
"lang": "sql",
"tag": "Snowsight",
"file": "snowflake/03_initial_load.sql"
}
]
},
{
"id": "sf-bronze--task",
"short": "Daily task",
"title": "The first daily task",
"sub": "<code>snowflake/04_tasks.sql</code> put the load on a schedule. It has since been <b>replaced</b> by the root task of the task graph (orchestration tab), with the same <code>COPY INTO</code>.",
"blocks": [
{
"t": "code",
"title": "04_tasks.sql (historical)",
"code": "-- =====================================================================\n-- 04_tasks.sql\n-- Daily load of new Geoportal JSON files from S3 into BRONZE.\n-- Runs in Snowflake's cloud: no local computer needed.\n--\n-- Schedule: 10:30 Europe/Madrid, after the Lambda (07:00 UTC, ~4-9 min).\n-- COPY INTO only loads files not loaded before, so each run picks up\n-- just the new day's file (and any file uploaded late).\n--\n-- Reference CSVs (DGT, provincial consumption) change rarely: load them\n-- manually with 03_initial_load.sql when a new file is uploaded to S3.\n-- =====================================================================\nUSE ROLE TRANSFORMER;\nUSE WAREHOUSE FUEL_PRICES_WH;\nUSE DATABASE FUEL_PRICES;\nUSE SCHEMA BRONZE;\n\n-- ---------------------------------------------------------------------\n-- Task: load new daily JSON files\n-- ---------------------------------------------------------------------\nCREATE OR REPLACE TASK LOAD_GEOPORTAL_STATION_PRICES\n  WAREHOUSE = FUEL_PRICES_WH\n  SCHEDULE = 'USING CRON 30 10 * * * Europe/Madrid'\n  COMMENT = 'Daily: loads new Geoportal JSON files from S3 into BRONZE.GEOPORTAL_STATION_PRICES'\nAS\n  COPY INTO FUEL_PRICES.BRONZE.GEOPORTAL_STATION_PRICES (raw, _source_file, _file_row_number)\n    FROM (\n      SELECT $1, METADATA$FILENAME, METADATA$FILE_ROW_NUMBER\n      FROM @FUEL_PRICES.BRONZE.S3_RAW_STAGE/geoportal/station_prices/\n    )\n    FILE_FORMAT = (FORMAT_NAME = 'FUEL_PRICES.BRONZE.FF_JSON')\n    PATTERN = '.*\\\\.json';\n\n-- Tasks are created suspended: start it\nALTER TASK LOAD_GEOPORTAL_STATION_PRICES RESUME;\n\n-- ---------------------------------------------------------------------\n-- Test it now instead of waiting until tomorrow (runs once, immediately).\n-- Expect SUCCEEDED; it loads nothing new if 03 already loaded every file.\n-- ---------------------------------------------------------------------\nEXECUTE TASK LOAD_GEOPORTAL_STATION_PRICES;\n\n-- ---------------------------------------------------------------------\n-- Monitoring (run these any time)\n-- ---------------------------------------------------------------------\n\n-- Task definition and state: \"state\" must be \"started\"\nSHOW TASKS IN SCHEMA FUEL_PRICES.BRONZE;\n\n-- Last runs: wait ~1 minute after EXECUTE TASK, then run this\nSELECT name, state, scheduled_time, completed_time, error_message\nFROM TABLE(FUEL_PRICES.INFORMATION_SCHEMA.TASK_HISTORY(\n    TASK_NAME => 'LOAD_GEOPORTAL_STATION_PRICES',\n    RESULT_LIMIT => 10\n))\nORDER BY scheduled_time DESC;\n\n-- Files loaded into the table in the last 7 days\nSELECT file_name, last_load_time, row_count, status, first_error_message\nFROM TABLE(FUEL_PRICES.INFORMATION_SCHEMA.COPY_HISTORY(\n    TABLE_NAME => 'FUEL_PRICES.BRONZE.GEOPORTAL_STATION_PRICES',\n    START_TIME => DATEADD('day', -7, CURRENT_TIMESTAMP())\n))\nORDER BY last_load_time DESC;\n",
"lang": "sql",
"tag": "replaced by 06",
"file": "snowflake/04_tasks.sql"
},
{
"t": "table",
"head": [
"concept",
"meaning"
],
"rows": [
[
"TASK",
"A scheduled SQL statement. Runs on a warehouse (or serverless) as the role that owns it."
],
[
"SCHEDULE = USING CRON 30 10 * * * Europe/Madrid",
"Minute 30, hour 10, every day, in Madrid time (Snowflake handles summer time)."
],
[
"ALTER TASK … RESUME",
"Tasks are created suspended. Until you resume them they never run."
],
[
"EXECUTE TASK",
"Runs it once now, to test, without waiting for the schedule."
],
[
"TASK_HISTORY()",
"Every run with state, times and error message. Your first stop when something fails."
]
]
},
{
"t": "note",
"kind": "info",
"title": "Why it moved",
"html": [
"Tasks can be chained (<code>AFTER</code>) only inside one schema. The dbt project and the rest of the chain live in <code>ORCHESTRATION</code>, so the load task was recreated there and this one in BRONZE was dropped. <button class=\"sf-golink\" type=\"button\" data-sfgo=\"sf-orchestration--graph\">See the task graph</button>."
]
}
]
}
]
};
