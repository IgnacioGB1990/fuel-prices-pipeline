"""
Export the gold marts from Snowflake to static JSON files for the React app.

Reads FUEL_PRICES.GOLD (built by `dbt build`) and writes:
    app/public/data/stations.json         one object per station on the latest day, with its prices (map),
                                          road fuels plus AdBlue
    app/public/data/price_series.json     median price per day, fuel and province + Spain (charts)
    app/public/data/compliance.json       stations not reporting, per province (CNMC angle)
    app/public/data/metadata.json         when it was exported and what it contains

Usage (from the repo root):
    uv run --env-file .env python scripts/export_gold.py
"""

import json
import os
from collections import defaultdict
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path

import snowflake.connector

OUTPUT_DIR = Path(__file__).resolve().parent.parent / "app" / "public" / "data"


def connect():
    return snowflake.connector.connect(
        account=os.environ["SNOWFLAKE_ACCOUNT"],
        user=os.environ["SNOWFLAKE_USER"],
        authenticator="SNOWFLAKE_JWT",
        private_key_file=os.environ["SNOWFLAKE_PRIVATE_KEY_PATH"],
        role="TRANSFORMER",
        warehouse="FUEL_PRICES_WH",
        database="FUEL_PRICES",
        schema="GOLD",
    )


def plain(value):
    """Convert Snowflake types that json.dumps cannot handle."""
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    return value


def fetch(cursor, query: str) -> list[dict]:
    cursor.execute(query)
    return [{k.lower(): plain(v) for k, v in row.items()} for row in cursor.fetchall()]


def write_json(filename: str, data) -> None:
    path = OUTPUT_DIR / filename
    with path.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"  wrote {filename:22s} {path.stat().st_size / 1024:>8,.0f} KB")


def export_stations(cursor) -> list[dict]:
    rows = fetch(cursor, """
        SELECT station_id, brand, brand_group, address, municipality, province_code, province_name,
               latitude, longitude, fuel_type, price_eur_per_litre, is_price_outlier,
               days_since_report, price_updated_at, observed_on
        FROM fact_current_prices
        WHERE is_latest_day
          AND has_valid_coordinates
          AND (is_road_fuel OR fuel_type = 'adblue')   -- AdBlue is not a fuel, but drivers of diesel cars need it
        ORDER BY station_id, fuel_type
    """)
    stations = {}
    for r in rows:
        s = stations.setdefault(r["station_id"], {
            "id": r["station_id"],
            "brand": r["brand"],
            "group": r["brand_group"],         # repsol | moeve | other
            "address": r["address"],
            "municipality": r["municipality"],
            "province_code": r["province_code"],
            "province": r["province_name"],
            "lat": round(r["latitude"], 6),
            "lon": round(r["longitude"], 6),
            "prices": {},
            "outliers": [],
            "days_since_report": r["days_since_report"],
        })
        s["prices"][r["fuel_type"]] = r["price_eur_per_litre"]
        if r["is_price_outlier"]:
            s["outliers"].append(r["fuel_type"])
        s["days_since_report"] = min(s["days_since_report"], r["days_since_report"])
    return list(stations.values())


def export_series(cursor) -> dict:
    by_province = fetch(cursor, """
        SELECT date, province_code, fuel_type, median_price, stations
        FROM agg_daily_prices_by_province
        ORDER BY date
    """)
    spain = fetch(cursor, """
        SELECT date, fuel_type,
               ROUND(MEDIAN(price_eur_per_litre), 3) AS median_price,
               COUNT(*)                              AS stations
        FROM obt_fuel_prices_daily
        WHERE is_road_fuel AND NOT is_price_outlier
        GROUP BY date, fuel_type
        ORDER BY date
    """)
    series = defaultdict(list)
    for r in spain:
        series[f"ES|{r['fuel_type']}"].append([r["date"], r["median_price"], r["stations"]])
    for r in by_province:
        series[f"{r['province_code']}|{r['fuel_type']}"].append([r["date"], r["median_price"], r["stations"]])
    return {"columns": ["date", "median_price", "stations"], "series": series}


def export_compliance(cursor) -> list[dict]:
    return fetch(cursor, """
        SELECT province_code, province_name,
               COUNT(*)                                AS stations,
               COUNT_IF(is_not_reporting)              AS not_reporting
        FROM fact_station_reporting_compliance
        GROUP BY province_code, province_name
        ORDER BY province_code
    """)


def export_provinces(cursor) -> list[dict]:
    return fetch(cursor, """
        SELECT province_code, province_name, autonomous_community, tax_zone, stations
        FROM dim_province
        ORDER BY province_name
    """)


def export_fuels(cursor) -> list[dict]:
    return fetch(cursor, """
        SELECT fuel_type, fuel_name, fuel_category
        FROM dim_fuel
        WHERE is_road_fuel OR fuel_type = 'adblue'
        ORDER BY fuel_category, fuel_type
    """)


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    print(f"Exporting gold to {OUTPUT_DIR}")

    with connect() as conn:
        cursor = conn.cursor(snowflake.connector.DictCursor)

        stations = export_stations(cursor)
        series = export_series(cursor)
        compliance = export_compliance(cursor)
        provinces = export_provinces(cursor)
        fuels = export_fuels(cursor)
        latest = fetch(cursor, "SELECT MAX(date) AS d, MIN(date) AS f FROM fact_fuel_prices_daily")[0]

    write_json("stations.json", stations)
    write_json("price_series.json", series)
    write_json("compliance.json", compliance)
    write_json("metadata.json", {
        "exported_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "first_date": latest["f"],
        "latest_date": latest["d"],
        "stations": len(stations),
        "provinces": provinces,
        "fuels": fuels,
    })
    print("Export finished")


if __name__ == "__main__":
    main()
