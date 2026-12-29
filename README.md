# Fuel prices pipeline · Spain

An end-to-end data engineering project: the daily fuel prices of ~12,000 Spanish petrol stations, from the Ministry's Geoportal to a public web app, refreshed every day with no server of my own.

- 🗺️ **Live app:** [gasolineras.igbdata.com](https://gasolineras.igbdata.com) — find the cheapest station near you or along your route.
- 📘 **Documentation:** [gasolineras.docs.igbdata.com](https://gasolineras.docs.igbdata.com) — the Postgres lab (bronze, silver and gold, step by step) and the production pipeline on S3, Snowflake, dbt and Vercel, with the code behind every step.

## Architecture

```mermaid
flowchart LR
    API[Geoportal API] --> L[AWS Lambda<br/>05:00 UTC]
    L --> S3[(S3 data lake<br/>raw/)]
    S3 --> B[Snowflake BRONZE<br/>COPY INTO]
    B --> S[dbt SILVER<br/>clean, typed]
    S --> G[dbt GOLD<br/>star schema, OBT, marts]
    G --> W[(S3 web bucket<br/>data/*.json.gz)]
    W --> V[Vercel<br/>React app]
```

Every day at 10:30 (Madrid) a Snowflake task graph loads the new file, pulls this repo from GitHub, runs `dbt build` (models and tests) and writes the web documents to S3. A finalizer task emails me only if something failed or no new data arrived.

| Layer | What it holds |
|---|---|
| Bronze | Raw JSON as it arrives (`VARIANT`) plus lineage columns |
| Silver | One price per station × fuel × day, one scrape per day, every cleaning rule documented |
| Gold | Star schema, a One Big Table, marts for the app, and the two JSON documents the web reads |

## Stack

AWS (Lambda, S3, IAM) · Snowflake (stages, tasks, dbt Projects on Snowflake, email notifications) · dbt Core 1.12 · React + Vite + MapLibre · Vercel · GitHub

## Repository

| Folder | Contents |
|---|---|
| `snowflake/` | SQL run once, in order (00 → 07): roles, warehouse, S3 integration, stages, web export, task graph, alerts |
| `dbt/` | The dbt project Snowflake runs every day: models, macros, tests |
| `aws/` | IAM and bucket policies (no account IDs) |
| `app/` | The React web app, deployed by Vercel |
| `docs/` | The documentation site (static), deployed by Vercel |

## Run dbt locally

```bash
cd dbt
uv run --env-file ../.env dbt build
```

`.env` (not in git) holds `SNOWFLAKE_ACCOUNT`, `SNOWFLAKE_USER` and `SNOWFLAKE_PRIVATE_KEY_PATH`; the connection uses a key pair. Inside Snowflake, dbt needs no credentials (`dbt/dbt_projects_profiles.yml`).

## Data

Fuel prices: [Geoportal de Hidrocarburos](https://geoportalgasolineras.es), Ministerio para la Transición Ecológica y el Reto Demográfico. Maps: OpenFreeMap / OpenStreetMap. Geocoding: CartoCiudad (IGN, CC BY 4.0).
