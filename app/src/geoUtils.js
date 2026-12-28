import { geoCentroid, geoBounds, geoContains } from 'd3-geo';
import { normalizeName } from './mapUtils.js';

const EARTH_KM = 6371;
const rad = (d) => (d * Math.PI) / 180;

// Straight-line distance between two points, in km
export function haversineKm(a, b) {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.sqrt(h));
}

// For a route [[lon, lat], ...]: how far a point is from it (offKm) and how far along it (alongKm).
// Uses a local flat projection per segment, accurate enough at the scale of a detour.
export function measureRoute(route) {
  const segs = [];
  let acc = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const [lon1, lat1] = route[i];
    const [lon2, lat2] = route[i + 1];
    const len = haversineKm({ lat: lat1, lon: lon1 }, { lat: lat2, lon: lon2 });
    segs.push({ lon1, lat1, lon2, lat2, len, start: acc });
    acc += len;
  }
  const totalKm = acc;

  const lons = route.map((p) => p[0]);
  const lats = route.map((p) => p[1]);
  const bbox = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];

  function locate(point, maxOffKm = Infinity) {
    // Quick reject: outside the route's box plus the allowed detour
    const padLat = maxOffKm / 111;
    const padLon = maxOffKm / (111 * Math.cos(rad(point.lat)));
    if (point.lon < bbox[0] - padLon || point.lon > bbox[2] + padLon || point.lat < bbox[1] - padLat || point.lat > bbox[3] + padLat) return null;

    let best = null;
    for (const s of segs) {
      const kx = 111.32 * Math.cos(rad((s.lat1 + s.lat2) / 2));
      const ky = 110.57;
      const ax = s.lon1 * kx; const ay = s.lat1 * ky;
      const bx = s.lon2 * kx; const by = s.lat2 * ky;
      const px = point.lon * kx; const py = point.lat * ky;
      const dx = bx - ax; const dy = by - ay;
      const l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
      const off = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (!best || off < best.offKm) best = { offKm: off, alongKm: s.start + t * s.len };
    }
    return best && best.offKm <= maxOffKm ? best : null;
  }

  return { totalKm, locate };
}

// Driving route from the public OSRM server; falls back to a straight line if it does not answer
export async function fetchRoute(origin, destination) {
  const url = `https://router.project-osrm.org/route/v1/driving/${origin.lon},${origin.lat};${destination.lon},${destination.lat}?overview=simplified&geometries=geojson`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) throw new Error(res.status);
    const data = await res.json();
    const r = data.routes?.[0];
    if (!r) throw new Error('sin ruta');
    return { coords: r.geometry.coordinates, km: r.distance / 1000, minutes: r.duration / 60, approximate: false };
  } catch {
    const coords = [[origin.lon, origin.lat], [destination.lon, destination.lat]];
    return { coords, km: haversineKm(origin, destination) * 1.25, minutes: null, approximate: true };
  }
}

// Google Maps directions to a station (optionally as a stop on the way to the destination)
export function directionsLink(station, origin, destination) {
  const p = new URLSearchParams({ api: '1', travelmode: 'driving' });
  if (origin) p.set('origin', `${origin.lat},${origin.lon}`);
  if (destination) {
    p.set('destination', `${destination.lat},${destination.lon}`);
    p.set('waypoints', `${station.lat},${station.lon}`);
  } else {
    p.set('destination', `${station.lat},${station.lon}`);
  }
  return `https://www.google.com/maps/dir/?${p.toString()}`;
}

// Searchable list of municipalities: name, province and centre point
export function buildPlaces(municipalities, provinceNames) {
  return municipalities.map((m) => {
    const [lon, lat] = geoCentroid(m);
    return {
      id: m.id,
      name: m.properties.name,
      province: provinceNames[m.id.slice(0, 2)] ?? '',
      key: normalizeName(m.properties.name),
      lat,
      lon,
    };
  });
}

export function searchPlaces(places, query, limit = 8) {
  const q = normalizeName(query);
  if (q.length < 2) return [];
  // Exact name first, then names that start with the text (shortest first), then the rest
  const exact = [];
  const starts = [];
  const contains = [];
  for (const p of places) {
    if (p.key === q) exact.push(p);
    else if (p.key.startsWith(q)) starts.push(p);
    else if (p.key.includes(q)) contains.push(p);
  }
  const byLength = (a, b) => a.key.length - b.key.length || a.name.localeCompare(b.name, 'es');
  return [...exact, ...starts.sort(byLength), ...contains.sort(byLength)].slice(0, limit);
}

// Name of the municipality that contains a point (for "Tu ubicación")
export function municipalityAt(municipalities, point) {
  for (const m of municipalities) {
    const b = geoBounds(m);
    if (point.lon < b[0][0] || point.lon > b[1][0] || point.lat < b[0][1] || point.lat > b[1][1]) continue;
    if (geoContains(m, [point.lon, point.lat])) return m.properties.name;
  }
  return null;
}

export const fmtKm = (km) => (km == null ? '—' : km < 10 ? `${km.toFixed(1).replace('.', ',')} km` : `${Math.round(km)} km`);
export const fmtMinutes = (min) => {
  if (min == null) return null;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? `${h} h ${m} min` : `${m} min`;
};
