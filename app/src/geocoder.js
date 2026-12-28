// Street and address search with CartoCiudad (IGN / CNIG), the official geocoder for Spain.
// Free, no API key, licence CC BY 4.0. Only what the user types is sent; nothing is stored here.
const BASE = 'https://www.cartociudad.es/geocoder/api/geocoder';

// What each CartoCiudad result type means for a driver
const TYPE_LABELS = {
  portal: 'Dirección',
  callejero: 'Calle',
  carretera: 'Carretera',
  poblacion: 'Localidad',
  toponimo: 'Lugar',
  ngbe: 'Lugar',
  codpost: 'Código postal',
};

// Municipalities and provinces already come from the local list, so they are not repeated
const SKIP_TYPES = new Set(['Municipio', 'municipio', 'provincia', 'comunidad autonoma', 'Comunidad Autonoma']);

const titleCase = (s) =>
  s.toLowerCase().replace(/(^|[\s(/-])([a-záéíóúüñ])/g, (_, sep, ch) => sep + ch.toUpperCase())
    .replace(/\b(De|Del|La|Las|Los|El|Y|A)\b/g, (w) => w.toLowerCase())
    .replace(/^./, (c) => c.toUpperCase());

// "CALLE URIA 10, Oviedo/Uviéu (Oviedo)" -> "Calle Uria 10"; "CALLE VITORIA (Burgos)" -> "Calle Vitoria"
function streetPart(address) {
  return titleCase((address ?? '').split(',')[0].replace(/\s*\([^)]*\)\s*$/, '').trim());
}

function toPlace(c) {
  const hasCoords = c.lat && c.lng;
  const muni = c.muni ?? '';
  const main = c.type === 'poblacion' ? (c.poblacion ?? streetPart(c.address)) : streetPart(c.address);
  return {
    id: `cc:${c.type}:${c.id}`,
    source: 'cartociudad',
    ccId: c.id,
    ccType: c.type,
    ccAddress: c.address,
    ccStreet: (c.address ?? '').split(',')[0].trim(),
    ccMuni: muni,
    kind: TYPE_LABELS[c.type] ?? 'Lugar',
    name: main && muni && main !== muni ? `${main}, ${muni}` : main || muni,
    province: c.province ?? '',
    lat: hasCoords ? c.lat : null,
    lon: hasCoords ? c.lng : null,
  };
}

// Suggestions for the text typed so far (call it debounced; pass an AbortSignal to cancel old ones)
export async function searchAddresses(query, signal, limit = 6) {
  const q = query.trim();
  if (q.length < 3) return [];
  const res = await fetch(`${BASE}/candidates?q=${encodeURIComponent(q)}&limit=${limit + 4}`, { signal });
  if (!res.ok) throw new Error(`CartoCiudad ${res.status}`);
  const data = await res.json();
  const seen = new Set();
  return (Array.isArray(data) ? data : [])
    .filter((c) => !SKIP_TYPES.has(c.type))
    // Shops and other points of interest come as "Name [street 4]": noise for a driver
    .filter((c) => !(c.address ?? '').includes('['))
    .map(toPlace)
    .filter((p) => {
      const key = `${p.kind}|${p.name}|${p.province}`.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, limit);
}

// Streets and towns come without coordinates in the suggestions: ask for them once chosen.
// Several quick questions are tried in order; looking up by id returns the whole street geometry and
// can take ~20 s, so it is only the last resort.
async function getJson(url, signal) {
  const res = await fetch(url, { signal });
  if (!res.ok) return null;
  const text = await res.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch { return null; }
}

const hasCoords = (d) => d && d.lat && d.lng;

export async function resolvePlace(place, timeoutMs = 10000) {
  if (place.lat != null && place.lon != null) return place;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const { signal } = controller;
  const done = (d) => ({ ...place, lat: d.lat, lon: d.lng });
  try {
    // 1. The address text exactly as CartoCiudad wrote it
    let d = await getJson(`${BASE}/find?q=${encodeURIComponent(place.ccAddress)}`, signal);
    if (hasCoords(d)) return done(d);

    // 2. "CALLE URIA, Oviedo"
    if (place.ccMuni) {
      d = await getJson(`${BASE}/find?q=${encodeURIComponent(`${place.ccStreet}, ${place.ccMuni}`)}`, signal);
      if (hasCoords(d)) return done(d);
    }

    // 3. Streets: the first numbered address of that street in that municipality
    if (place.ccType === 'callejero') {
      const list = await getJson(`${BASE}/candidates?q=${encodeURIComponent(`${place.ccStreet} 1, ${place.ccMuni}`)}&limit=5`, signal);
      const hit = (Array.isArray(list) ? list : []).find((c) => hasCoords(c) && c.muni === place.ccMuni);
      if (hit) return done(hit);
    }

    // 4. Last resort: by id (slow)
    d = await getJson(`${BASE}/find?id=${encodeURIComponent(place.ccId)}&type=${encodeURIComponent(place.ccType)}`, signal);
    if (hasCoords(d)) return done(d);
    throw new Error('sin coordenadas');
  } finally {
    clearTimeout(timer);
  }
}
