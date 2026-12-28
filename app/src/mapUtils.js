import { feature, mesh } from 'topojson-client';
import { geoBounds, geoContains } from 'd3-geo';
import provincesTopo from 'es-atlas/es/provinces.json';
import autovias from './geo/autovias.json';

// ---------- Geography (Spain only: no Portugal, France or Morocco) ----------
export const provinces = feature(provincesTopo, provincesTopo.objects.provinces);
export const ccaaBorders = mesh(provincesTopo, provincesTopo.objects.autonomous_regions, (a, b) => a !== b);
export const roads = autovias;

// Canarias, Ceuta and Melilla have a different tax regime, so they are kept out of the national reference
export const OTHER_TAX_ZONES = ['35', '38', '51', '52'];

// Municipalities (8,000+ shapes, ~1.8 MB) are loaded only when the user opens a province.
// Their id is the INE code: the first 2 digits are the province code.
let municipalitiesCache = null;
export async function loadMunicipalities() {
  if (!municipalitiesCache) {
    const topo = (await import('es-atlas/es/municipalities.json')).default;
    municipalitiesCache = feature(topo, topo.objects.municipalities).features;
  }
  return municipalitiesCache;
}

// Names as written by the Geoportal and by the atlas differ ("Rozas de Madrid (Las)" vs "Las Rozas de Madrid")
export function normalizeName(name) {
  return (name ?? '')
    .split('/')[0]
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\(([^)]*)\)/g, ' $1 ')
    .replace(/,\s*(el|la|los|las|l'|els|les|o|a|os|as)\s*$/, ' $1')
    .replace(/\b(el|la|los|las|l|els|les|o|a|os|as)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Station -> municipality: point-in-polygon on its coordinates, falling back to the name
// when the coordinates fall just outside (coast, border) or are missing.
export function assignMunicipalities(stations, municipalities) {
  const withBounds = municipalities.map((m) => ({ m, b: geoBounds(m) }));
  const byName = new Map(municipalities.map((m) => [normalizeName(m.properties.name), m.id]));
  const result = {};
  for (const s of stations) {
    let id = null;
    if (s.lat != null && s.lon != null) {
      for (const { m, b } of withBounds) {
        if (s.lon < b[0][0] || s.lon > b[1][0] || s.lat < b[0][1] || s.lat > b[1][1]) continue;
        if (geoContains(m, [s.lon, s.lat])) { id = m.id; break; }
      }
    }
    result[s.id] = id ?? byName.get(normalizeName(s.municipality)) ?? null;
  }
  return result;
}

// ---------- Colours (diverging blue <-> red, grey midpoint) ----------
export const COLORS = {
  ink: '#191919',
  ink2: '#666666',
  surface: '#ffffff',
  land: '#f2f2f2',
  landFaded: '#fafafa',
  landEdge: '#ffffff',
  noData: '#ffffff',
  noDataEdge: '#e3e3e3',
  ccaa: '#c9c9c9',
  road: '#a3a3a3',
  inset: '#d6d6d6',
};

export const DIVERGING = ['#1757ac', '#519ced', '#b6d5f8', '#efefef', '#f6b8b8', '#ec6a6b', '#b8282a'];
export const DIVERGING_BREAKS = [-0.06, -0.03, -0.01, 0.01, 0.03, 0.06];
export const DIVERGING_LABELS = ['−6 %', '−3 %', '−1 %', '+1 %', '+3 %', '+6 %'];

export function divergingColor(diff) {
  if (diff == null || Number.isNaN(diff)) return COLORS.land;
  let i = 0;
  while (i < DIVERGING_BREAKS.length && diff > DIVERGING_BREAKS[i]) i++;
  return DIVERGING[i];
}

// ---------- Numbers ----------
export function median(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const fmtPrice = (v) => (v == null ? '—' : `${v.toFixed(3).replace('.', ',')} €`);
export const fmtPct = (v) => (v == null ? '—' : `${v > 0 ? '+' : ''}${(v * 100).toFixed(1).replace('.', ',')} %`);
export const shortName = (name) => (name ?? '').split('/')[0];

// Simple label placement: push a label down while it overlaps one already placed
export function placeLabels(items, charWidth = 7.5, lineHeight = 17) {
  const placed = [];
  return items.map((it) => {
    const w = it.text.length * charWidth;
    let y = it.y;
    while (placed.some((p) => Math.abs(p.x - it.x) < (p.w + w) / 2 && Math.abs(p.y - y) < lineHeight)) y += lineHeight;
    placed.push({ x: it.x, y, w });
    return { ...it, y0: it.y, y };
  });
}

// ---------- Brand groups (computed in dbt: silver_stations.brand_group) ----------
export const BRAND_GROUPS = {
  repsol: 'Grupo Repsol',
  moeve: 'Grupo Moeve',
};

// The sign exactly as the Geoportal has it, plus its group when the sign does not already say it:
// "CAMPSA (Grupo Repsol)", "CEPSA (Grupo Moeve)", but just "REPSOL" or "MOEVE"
export function brandLabel(s) {
  const brand = s.brand ?? 'Sin marca';
  const group = BRAND_GROUPS[s.group];
  if (!group) return brand;
  return brand.toUpperCase().includes(s.group.toUpperCase()) ? brand : `${brand} (${group})`;
}
