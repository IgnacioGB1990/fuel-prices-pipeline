import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Filters, { GRADES, fuelFor } from './Filters.jsx';
import StationMap from './StationMap.jsx';
import TripMap from './TripMap.jsx';
import PriceScatter from './PriceScatter.jsx';
import { SELECTED, priceStanding } from './selection.js';
import {
  DIVERGING, DIVERGING_LABELS, divergingColor, median, fmtPrice, shortName, loadMunicipalities, brandLabel, BRAND_GROUPS } from './mapUtils.js';
import {
  haversineKm, measureRoute, fetchRoute, directionsLink, buildPlaces, municipalityAt, fmtKm, fmtMinutes,
} from './geoUtils.js';

const DATA = `${import.meta.env.BASE_URL}data`;

// On the public site Snowflake writes the data gzipped (data/stations.json.gz, ~0.5 MB instead
// of ~3.8 MB). S3 serves it as binary/octet-stream, so CloudFront does not compress it and the
// browser unzips it here. Locally (npm run dev) public/data holds plain .json files.
const DATA_SUFFIX = import.meta.env.PROD ? '.gz' : '';

async function fetchJson(file) {
  const r = await fetch(`${DATA}/${file}${DATA_SUFFIX}`, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${file}: ${r.status}`);
  const bytes = new Uint8Array(await r.arrayBuffer());
  const gzipped = bytes[0] === 0x1f && bytes[1] === 0x8b;   // gzip magic number
  if (!gzipped) return JSON.parse(new TextDecoder().decode(bytes));
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).json();
}
const TANK_LITRES = 50;
const ADBLUE_LITRES = 10;
const LIST_SIZE = 10;

// The last search is kept in the browser, so a reload does not send you back to the start screen
const STORAGE_KEY = 'fuel-prices:last-search';
const saved = (() => {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}; } catch { return {}; }
})();

const fmtDate = (iso) =>
  iso ? new Date(`${iso}T00:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }) : '';
const fmtEur = (v) => (v == null ? '—' : `${v.toFixed(2).replace('.', ',')} €`);
const fmtCents = (v) => `${v > 0 ? '+' : ''}${(v * 100).toFixed(1).replace('.', ',')} cts`;

function fuelLabelOf(product, grade) {
  if (product === 'adblue') return 'AdBlue';
  const g = GRADES[product].find((x) => x.key === grade);
  return `${product === 'gasolina' ? 'Gasolina' : 'Diésel'} ${g.label.toLowerCase()} (${g.detail})`;
}

function Legend() {
  return (
    <div className="legend">
      <span className="legend-title">Precio frente a la mediana de la zona buscada</span>
      <div className="legend-swatches">{DIVERGING.map((c) => <i key={c} style={{ background: c }} />)}</div>
      <div className="legend-ticks">{DIVERGING_LABELS.map((l) => <span key={l}>{l}</span>)}</div>
      <div className="legend-ends"><span>más barato</span><span>más caro</span></div>
    </div>
  );
}

export default function App() {
  const [meta, setMeta] = useState(null);
  const [stations, setStations] = useState([]);
  const [places, setPlaces] = useState(null);
  const [error, setError] = useState(null);

  // ---------- Filters ----------
  const [userType, setUserType] = useState('particular');
  const [product, setProduct] = useState(() => saved.product ?? 'gasolina');
  const [grade, setGrade] = useState(() => saved.grade ?? 'normal');
  const [origin, setOrigin] = useState(() => saved.origin ?? null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState(null);
  const [radiusKm, setRadiusKm] = useState(() => saved.radiusKm ?? 10);
  const [destination, setDestination] = useState(() => saved.destination ?? null);
  const [detourKm, setDetourKm] = useState(() => saved.detourKm ?? 3);
  const [hideStale, setHideStale] = useState(true);
  const [brandGroup, setBrandGroup] = useState(() => saved.brandGroup ?? 'all');
  const [route, setRoute] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  // Phones: the filters open as a full-screen sheet over the results
  const [filtersOpen, setFiltersOpen] = useState(false);
  const listRef = useRef(null);

  const fuel = fuelFor(product, grade);
  const fuelLabel = fuelLabelOf(product, grade);
  const litres = product === 'adblue' ? ADBLUE_LITRES : TANK_LITRES;

  useEffect(() => {
    Promise.all([fetchJson('metadata.json'), fetchJson('stations.json')])
      .then(([m, s]) => { setMeta(m); setStations(s); })
      .catch((e) => setError(e.message));
  }, []);

  // Municipalities: for searching a place and naming your GPS position
  const [municipalities, setMunicipalities] = useState(null);
  useEffect(() => { loadMunicipalities().then(setMunicipalities); }, []);
  useEffect(() => {
    if (!municipalities || !meta) return;
    const names = Object.fromEntries(meta.provinces.map((p) => [p.province_code, shortName(p.province_name)]));
    setPlaces(buildPlaces(municipalities, names));
  }, [municipalities, meta]);

  const locate = useCallback(() => {
    if (!navigator.geolocation) { setLocateError('Tu navegador no permite obtener la ubicación. Busca tu municipio.'); return; }
    setLocating(true);
    setLocateError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const point = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        const name = municipalities ? municipalityAt(municipalities, point) : null;
        setOrigin({ ...point, label: name ?? 'Tu ubicación', source: 'gps' });
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setLocateError(err.code === 1
          ? 'Has bloqueado el permiso de ubicación. Actívalo en el navegador o busca tu municipio.'
          : 'No hemos podido obtener tu ubicación. Busca tu municipio.');
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  }, [municipalities]);

  // Route by road once origin and destination are set
  useEffect(() => {
    if (!origin || !destination) { setRoute(null); return; }
    let cancelled = false;
    setRouteLoading(true);
    fetchRoute(origin, destination).then((r) => {
      if (!cancelled) { setRoute(r); setRouteLoading(false); }
    });
    return () => { cancelled = true; };
  }, [origin, destination]);

  // National median per fuel, shown on the normal / premium buttons
  const fuelMedians = useMemo(() => {
    const g = {};
    for (const s of stations) {
      for (const [f, p] of Object.entries(s.prices)) if (!s.outliers.includes(f)) (g[f] ??= []).push(p);
    }
    return Object.fromEntries(Object.entries(g).map(([f, v]) => [f, median(v)]));
  }, [stations]);

  // How many stations of each group sell this fuel (shown on the filter buttons)
  const groupCounts = useMemo(() => {
    const c = { all: 0, repsol: 0, moeve: 0 };
    for (const s of stations) {
      if (s.prices[fuel] == null || s.outliers.includes(fuel)) continue;
      c.all += 1;
      if (c[s.group] != null) c[s.group] += 1;
    }
    return c;
  }, [stations, fuel]);

  // Stations that sell this fuel with a trustworthy price
  const base = useMemo(
    () => stations.filter((s) =>
      s.prices[fuel] != null && !s.outliers.includes(fuel) && !(hideStale && s.days_since_report > 7)
      && (brandGroup === 'all' || s.group === brandGroup)),
    [stations, fuel, hideStale, brandGroup]
  );

  // ---------- Candidates: in the radius, or along the route ----------
  const trip = useMemo(() => {
    if (!origin) return null;
    const candidates = [];
    const context = [];

    if (destination && route) {
      const m = measureRoute(route.coords);
      const contextKm = Math.max(10, detourKm * 4);
      for (const s of base) {
        const loc = m.locate(s, contextKm);
        if (!loc) continue;
        if (loc.offKm <= detourKm) candidates.push({ s, price: s.prices[fuel], ...loc });
        else context.push(s);
      }
      candidates.sort((a, b) => a.price - b.price || a.offKm - b.offKm);
      return { mode: 'route', candidates, context };
    }

    for (const s of base) {
      const d = haversineKm(origin, s);
      if (d <= radiusKm) candidates.push({ s, price: s.prices[fuel], distKm: d });
      else if (d <= radiusKm * 1.8) context.push(s);
    }
    candidates.sort((a, b) => a.price - b.price || a.distKm - b.distKm);
    return { mode: 'near', candidates, context };
  }, [origin, destination, route, base, fuel, radiusKm, detourKm]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ product, grade, origin, radiusKm, destination, detourKm, brandGroup }));
    } catch { /* private mode: nothing to keep */ }
  }, [product, grade, origin, radiusKm, destination, detourKm, brandGroup]);

  // A new search clears the selected station
  useEffect(() => { setSelectedId(null); }, [origin, destination, fuel, radiusKm, detourKm, hideStale, brandGroup]);
  useEffect(() => {
    if (!filtersOpen) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setFiltersOpen(false); };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('sheet-open');
    return () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('sheet-open'); };
  }, [filtersOpen]);

  // Bring the selected station into view inside the top 10 list (only the list scrolls, not the page)
  useEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector('li.selected');
    if (!list || !item) return;
    const top = item.getBoundingClientRect().top - list.getBoundingClientRect().top + list.scrollTop;
    if (top < list.scrollTop || top + item.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTo({ top: top - list.clientHeight / 2 + item.offsetHeight / 2, behavior: 'smooth' });
    }
  }, [selectedId]);

  const stats = useMemo(() => {
    if (!trip?.candidates.length) return null;
    const med = median(trip.candidates.map((c) => c.price));
    const best = trip.candidates[0];
    return { median: med, best, saving: (med - best.price) * litres };
  }, [trip, litres]);

  // Spain overview before a location is chosen
  const zoneOf = useMemo(() => Object.fromEntries((meta?.provinces ?? []).map((p) => [p.province_code, p.tax_zone])), [meta]);
  const zoneMedians = useMemo(() => {
    const g = {};
    for (const s of base) (g[zoneOf[s.province_code]] ??= []).push(s.prices[fuel]);
    return Object.fromEntries(Object.entries(g).map(([z, v]) => [z, median(v)]));
  }, [base, zoneOf, fuel]);
  const diffOf = useCallback((s) => s.prices[fuel] / zoneMedians[zoneOf[s.province_code]] - 1, [fuel, zoneMedians, zoneOf]);
  const colorOf = useCallback((s) => divergingColor(diffOf(s)), [diffOf]);
  const showAll = useCallback(() => true, []);

  // Start screen: cheapest stations in mainland Spain and the Balearics
  const spainTop = useMemo(
    () => base
      .filter((s) => zoneOf[s.province_code] === 'mainland_balearics')
      .sort((a, b) => a.prices[fuel] - b.prices[fuel])
      .slice(0, LIST_SIZE),
    [base, zoneOf, fuel]
  );

  if (error) return <div className="state">No se pudieron cargar los datos ({error}). Prueba a recargar la página en unos minutos.</div>;
  if (!meta) return <div className="state">Cargando…</div>;

  const top3 = trip?.candidates.slice(0, 3) ?? [];
  const list = trip?.candidates.slice(0, LIST_SIZE) ?? [];
  const isRoute = trip?.mode === 'route';
  const selected = trip?.candidates.find((c) => c.s.id === selectedId) ?? null;
  const standing = selected ? priceStanding(trip.candidates, selected) : null;
  const toggleSelect = (id) => setSelectedId((cur) => (cur === id ? null : id));
  const resultCount = origin ? (trip?.candidates.length ?? 0) : base.length;
  const shortFuel = fuelLabel.match(/\(([^)]+)\)/)?.[1] ?? fuelLabel;   // "Gasolina normal (Gasolina 95)" -> "Gasolina 95"
  const mobileSummary = userType === 'empresa'
    ? 'Empresas'
    : !origin
      ? `${shortFuel} · sin ubicación`
      : isRoute
        ? `${origin.label} → ${destination.name} · ${shortFuel}`
        : `${origin.label} · ${fmtKm(radiusKm)} · ${shortFuel}`;

  return (
    <div className="layout">
      <div className={`filters-sheet ${filtersOpen ? 'open' : ''}`} role={filtersOpen ? 'dialog' : undefined} aria-modal={filtersOpen ? 'true' : undefined} aria-label="Filtros">
      <Filters
        userType={userType} setUserType={setUserType}
        product={product} setProduct={setProduct} grade={grade} setGrade={setGrade} fuelMedians={fuelMedians}
        places={places} origin={origin} onLocate={locate} locating={locating} locateError={locateError} setOrigin={setOrigin}
        radiusKm={radiusKm} setRadiusKm={setRadiusKm}
        destination={destination} setDestination={setDestination} detourKm={detourKm} setDetourKm={setDetourKm}
        hideStale={hideStale} setHideStale={setHideStale}
        brandGroup={brandGroup} setBrandGroup={setBrandGroup} groupCounts={groupCounts}
      />
        <div className="sheet-actions">
          <button className="primary" onClick={() => { setFiltersOpen(false); window.scrollTo({ top: 0 }); }}>
            {userType === 'empresa' ? 'Cerrar' : origin ? `Ver ${resultCount.toLocaleString('es-ES')} gasolineras` : 'Ver el mapa de España'}
          </button>
        </div>
      </div>

      <div className="content">
        {/* Phones only: what is selected, and a button that opens the filters */}
        <div className="mobile-bar">
          <span className="mobile-summary">{mobileSummary}</span>
          <button className={`mobile-filters-btn ${!origin && userType === 'particular' ? 'cta' : ''}`} onClick={() => setFiltersOpen(true)}>
            {!origin && userType === 'particular' ? '◎ Elige ubicación' : 'Filtros'}
          </button>
        </div>
        <header>
          <div>
            <h1>
              {userType === 'empresa'
                ? 'Empresas'
                : !origin
                  ? '¿Dónde repostar más barato?'
                  : isRoute
                    ? `De ${origin.label} a ${destination.name}`
                    : `A menos de ${fmtKm(radiusKm)} de ${origin.label}`}
            </h1>
            <p className="sub">{fuelLabel}{brandGroup !== 'all' ? ` · solo ${BRAND_GROUPS[brandGroup]}` : ''} · precios oficiales del Geoportal del Ministerio · {base.length.toLocaleString('es-ES')} gasolineras con precio</p>
          </div>
          <span className="fresh">Precios del {fmtDate(meta.latest_date)}</span>
        </header>

        {userType === 'empresa' && (
          <div className="card empty-hero">
            <h2>Próximamente</h2>
            <p className="note">Aquí irá la vista para empresas. Mientras tanto, cambia a «Particular» en los filtros.</p>
          </div>
        )}

        {userType === 'particular' && !origin && (
          <>
            {/* Location is chosen only in the left panel (step 1): no duplicate box here */}
            <main className="grid start-grid">
              <div className="card map-card">
                <div className="card-head">
                  <h2>Todas las gasolineras de España · {fuelLabel}</h2>
                  <p className="note">Cada punto, coloreado frente a la mediana de su zona fiscal (Canarias se compara con Canarias).</p>
                </div>
                <StationMap stations={base} fuel={fuel} isShown={showAll} colorOf={colorOf} diffOf={diffOf} focusProvince="" />
                <div className="map-foot"><Legend /></div>
              </div>

              <div className="side split">
                <div className="card">
                  <h2>Todos los precios de tu zona</h2>
                  <p className="note">Precio de cada gasolinera frente a la distancia a ti.</p>
                  <div className="empty-state scatter-empty">
                    <span>Elige tu ubicación en los filtros<br />y aquí verás todos los precios de tu zona.</span>
                  </div>
                </div>

                <div className="card list-card">
                  <h2>Top {LIST_SIZE} · las más baratas de España</h2>
                  <p className="note">Península y Baleares. Elige tu ubicación para ver las de tu zona.</p>
                  <ol className="cheapest trip scroll">
                    {spainTop.map((s, i) => (
                      <li key={s.id} className={i < 3 ? 'top' : ''}>
                        <span className="rank">{i + 1}</span>
                        <span className="who">
                          <b>{brandLabel(s)}</b>
                          <small>{s.address}, {s.municipality}</small>
                          <small className="meta">{s.province}</small>
                        </span>
                        <span className="right">
                          <b className="price">{fmtPrice(s.prices[fuel])}</b>
                          <a className="go" href={directionsLink(s, null, null)} target="_blank" rel="noreferrer">Cómo llegar ↗</a>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              </div>
            </main>
          </>
        )}

        {userType === 'particular' && origin && (
          <>
            <section className="kpis">
              {isRoute ? (
                <div className="kpi">
                  <span>Tu ruta</span>
                  <b>{route ? fmtKm(route.km) : '—'}</b>
                  <small>{route?.approximate ? 'aproximada, en línea recta' : fmtMinutes(route?.minutes) ?? ''}</small>
                </div>
              ) : (
                <div className="kpi">
                  <span>Gasolineras en tu radio</span>
                  <b>{(trip?.candidates.length ?? 0).toLocaleString('es-ES')}</b>
                  <small>a menos de {fmtKm(radiusKm)}</small>
                </div>
              )}
              <div className="kpi highlight">
                <span>La más barata</span>
                <b>{fmtPrice(stats?.best.price)}</b>
                <small>
                  {stats ? `${brandLabel(stats.best.s)} · ${isRoute ? `km ${Math.round(stats.best.alongKm)} de la ruta` : `a ${fmtKm(stats.best.distKm)}`}` : 'Amplía el radio'}
                </small>
              </div>
              <div className="kpi">
                <span>Ahorro con {litres} L</span>
                <b>{fmtEur(stats?.saving)}</b>
                <small>en la más barata frente a la mediana</small>
              </div>
              <div className="kpi">
                <span>Precio mediano de la zona</span>
                <b>{fmtPrice(stats?.median)}</b>
                <small>{isRoute ? `${trip.candidates.length} gasolineras en la ruta` : `${fmtKm(radiusKm)} a tu alrededor`}</small>
              </div>
            </section>

            <main className="grid">
              <div className="card map-card">
                <div className="card-head">
                  <h2>{isRoute ? 'Gasolineras en tu ruta' : 'Gasolineras a tu alrededor'}</h2>
                  <p className="note">
                    {routeLoading
                      ? 'Calculando la ruta…'
                      : isRoute
                        ? `A menos de ${fmtKm(detourKm)} de la ruta${route?.approximate ? '. No se pudo calcular la ruta por carretera; se usa la línea recta (discontinua)' : ''}. Los números 1, 2 y 3 son las más baratas.`
                        : 'Los números 1, 2 y 3 son las más baratas dentro del círculo.'}
                  </p>
                </div>
                {trip && (!destination || route) && (
                  <TripMap
                    origin={origin}
                    destination={isRoute ? destination : null}
                    route={isRoute ? route : null}
                    radiusKm={radiusKm}
                    candidates={trip.candidates}
                    context={trip.context}
                    top3={top3}
                    fuel={fuel}
                    localMedian={stats?.median ?? 1}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                  />
                )}
                <div className="map-foot">
                  <Legend />
                  <span className="note">● Azul: tu ubicación{isRoute ? ' · ● Negro: destino' : ''} · puntos grises: fuera {isRoute ? 'del desvío' : 'del radio'}. Mapa: OpenFreeMap (datos de OpenStreetMap).</span>
                </div>
              </div>

              <div className="side split">
                <div className="card">
                  <h2>Todos los precios {isRoute ? 'de la ruta' : 'de tu zona'}</h2>
                  <p className="note">
                    Cada punto es una gasolinera: precio frente a {isRoute ? 'el km de la ruta en el que está' : 'la distancia a ti'}.
                    Abajo a la izquierda, lo barato y cerca. Línea discontinua: mediana{stats ? ` (${fmtPrice(stats.median)})` : ''}.
                  </p>
                  {selected ? (
                    <div className="selected-card" style={{ '--sel': SELECTED }}>
                      <span className="sel-dot" />
                      <div className="sel-body">
                        <b>{brandLabel(selected.s)}</b>
                        <small>{selected.s.address}, {selected.s.municipality}</small>
                        <span className="sel-verdict">
                          <b>{fmtPrice(selected.price)}</b>
                          <span className={selected.price <= stats.median ? 'cheap' : 'dear'}>{fmtCents(selected.price - stats.median)}/L vs mediana</span>
                        </span>
                        <small>
                          Puesto {standing.position} de {standing.total} · más barata que el {standing.dearerPct} % de la zona ·{' '}
                          {isRoute ? `km ${Math.round(selected.alongKm)}, desvío ${fmtKm(selected.offKm)}` : `a ${fmtKm(selected.distKm)}`}
                        </small>
                      </div>
                      <button className="sel-close" onClick={() => setSelectedId(null)} aria-label="Quitar selección">×</button>
                    </div>
                  ) : (
                    <p className="hint pick">Pulsa una gasolinera en el mapa, aquí o en la lista para marcarla en amarillo.</p>
                  )}
                  {stats
                    ? <PriceScatter candidates={trip.candidates} top3={top3} median={stats.median} isRoute={isRoute}
                        selectedId={selectedId} onSelect={setSelectedId} />
                    : <div className="empty-state">Sin gasolineras en la zona.</div>}
                </div>

                <div className="card list-card">
                  <h2>Top {LIST_SIZE} · dónde repostar</h2>
                  <p className="note">Ordenadas por precio{isRoute ? '; a igual precio, la de menor desvío' : '; a igual precio, la más cercana'}.</p>
                  <ol className="cheapest trip scroll" ref={listRef}>
                    {list.map((c, i) => (
                      <li
                      key={c.s.id}
                      className={`${i < 3 ? 'top' : ''} ${c.s.id === selectedId ? 'selected' : ''}`}
                      onClick={() => toggleSelect(c.s.id)}
                    >
                        <span className="rank">{i + 1}</span>
                        <span className="who">
                          <b>{brandLabel(c.s)}</b>
                          <small>{c.s.address}, {c.s.municipality}</small>
                          <small className="meta">
                            {isRoute ? `km ${Math.round(c.alongKm)} de la ruta · desvío ${fmtKm(c.offKm)}` : `a ${fmtKm(c.distKm)} en línea recta`}
                          </small>
                        </span>
                        <span className="right">
                          <b className="price">{fmtPrice(c.price)}</b>
                          {stats && <small className={`vs ${c.price <= stats.median ? 'cheap' : 'dear'}`}>{fmtCents(c.price - stats.median)}/L</small>}
                          <a className="go" href={directionsLink(c.s, origin, isRoute ? destination : null)} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                            {isRoute ? 'Ruta con parada ↗' : 'Cómo llegar ↗'}
                          </a>
                        </span>
                      </li>
                    ))}
                    {trip && !list.length && (
                      <li className="empty">No hay gasolineras con {fuelLabel} {isRoute ? 'tan cerca de la ruta. Aumenta el desvío.' : 'en este radio. Amplíalo con el slider.'}</li>
                    )}
                  </ol>
                </div>
              </div>
            </main>
          </>
        )}

        <footer>
          Fuente: Geoportal de Hidrocarburos (Ministerio para la Transición Ecológica). Distancias en línea recta salvo en la ruta.
          Mapa base: OpenFreeMap · © OpenStreetMap. Búsqueda de calles: CartoCiudad (IGN/CNIG), CC BY 4.0; el texto que escribes en el buscador se envía a CartoCiudad. Rutas: OSRM. Municipios: es-atlas (IGN). Autovías (vista de España): Natural Earth.
        </footer>
      </div>
    </div>
  );
}
