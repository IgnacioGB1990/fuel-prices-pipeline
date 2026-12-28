import { useEffect, useMemo, useRef, useState } from 'react';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { divergingColor, fmtPrice, fmtPct, brandLabel } from './mapUtils.js';
import { fmtKm } from './geoUtils.js';
import { SELECTED } from './selection.js';

// Base map with streets: OpenFreeMap "Bright" (OpenStreetMap data, free, no API key)
const BASEMAP = 'https://tiles.openfreemap.org/styles/bright';
const ACCENT = '#257de0';
const INK = '#191919';

const EMPTY = { type: 'FeatureCollection', features: [] };
const point = (s, props = {}) => ({ type: 'Feature', properties: { id: s.id, ...props }, geometry: { type: 'Point', coordinates: [s.lon, s.lat] } });

// Polygon approximating a circle of radiusKm around a point
function circlePolygon(center, radiusKm, steps = 96) {
  const coords = [];
  const kx = 111.32 * Math.cos((center.lat * Math.PI) / 180);
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    coords.push([center.lon + (radiusKm / kx) * Math.cos(a), center.lat + (radiusKm / 110.57) * Math.sin(a)]);
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [coords] } };
}

function boundsOf(coords) {
  const b = new maplibregl.LngLatBounds(coords[0], coords[0]);
  for (const c of coords) b.extend(c);
  return b;
}

// Map for one trip: your position, the search radius or the route, every candidate station
// coloured vs the local median, the 3 cheapest marked 1, 2, 3 and the selected one in yellow.
export default function TripMap({ origin, destination, route, radiusKm, candidates, context, top3, fuel, localMedian, selectedId, onSelect }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef([]);
  const onSelectRef = useRef(onSelect);
  const selectedRef = useRef(selectedId);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hover, setHover] = useState(null);
  onSelectRef.current = onSelect;
  selectedRef.current = selectedId;

  // Clicking the station that is already selected (yellow) deselects it
  const toggle = (id) => onSelectRef.current(id === selectedRef.current ? null : id);

  const byId = useMemo(() => new Map(candidates.map((c) => [c.s.id, c])), [candidates]);
  const rankOf = useMemo(() => Object.fromEntries(top3.map((c, i) => [c.s.id, i + 1])), [top3]);

  // ---------- Create the map once ----------
  useEffect(() => {
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: BASEMAP,
      center: [origin.lon, origin.lat],
      zoom: 11,
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
    });
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    mapRef.current = map;

    map.on('error', (e) => { if (!map.isStyleLoaded() && /style|fetch/i.test(String(e.error?.message))) setFailed(true); });

    map.on('load', () => {
      map.addSource('focus', { type: 'geojson', data: EMPTY });
      map.addSource('context', { type: 'geojson', data: EMPTY });
      map.addSource('stations', { type: 'geojson', data: EMPTY });
      map.addSource('selected', { type: 'geojson', data: EMPTY });

      // Search radius (polygon) or route (line)
      map.addLayer({ id: 'radius-fill', type: 'fill', source: 'focus', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ACCENT, 'fill-opacity': 0.06 } });
      map.addLayer({ id: 'radius-line', type: 'line', source: 'focus', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'line-color': ACCENT, 'line-width': 1.5, 'line-dasharray': [3, 2] } });
      map.addLayer({ id: 'route-casing', type: 'line', source: 'focus', filter: ['==', ['geometry-type'], 'LineString'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9 } });
      map.addLayer({ id: 'route-line', type: 'line', source: 'focus', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['!', ['get', 'approximate']]], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ACCENT, 'line-width': 5 } });
      map.addLayer({ id: 'route-line-approx', type: 'line', source: 'focus', filter: ['all', ['==', ['geometry-type'], 'LineString'], ['get', 'approximate']], paint: { 'line-color': ACCENT, 'line-width': 4, 'line-dasharray': [2, 1.5] } });

      // Stations outside the radius / detour: small grey context
      map.addLayer({ id: 'context', type: 'circle', source: 'context', paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 2, 14, 4], 'circle-color': '#9c9c9c', 'circle-opacity': 0.55 } });

      // Candidate stations coloured by price, with a thin black border so even the pale ones
      // (close to the median) stand out on the base map; cheap and dear drawn on top
      map.addLayer({
        id: 'stations', type: 'circle', source: 'stations',
        layout: { 'circle-sort-key': ['get', 'order'] },
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, 4, 12, 6, 16, 9],
          'circle-color': ['get', 'color'],
          'circle-stroke-color': INK,
          'circle-stroke-width': ['case', ['boolean', ['feature-state', 'hover'], false], 3, 1.5],
        },
      });

      // Selected station: bright yellow with halo
      map.addLayer({ id: 'selected-halo', type: 'circle', source: 'selected', paint: { 'circle-radius': 22, 'circle-color': SELECTED, 'circle-opacity': 0.35 } });
      map.addLayer({ id: 'selected-dot', type: 'circle', source: 'selected', paint: { 'circle-radius': 11, 'circle-color': SELECTED, 'circle-stroke-color': INK, 'circle-stroke-width': 2.5 } });

      // Hover and click on stations
      let hoveredId = null;
      map.on('mousemove', 'stations', (e) => {
        const f = e.features[0];
        if (hoveredId !== null) map.setFeatureState({ source: 'stations', id: hoveredId }, { hover: false });
        hoveredId = f.id;
        map.setFeatureState({ source: 'stations', id: hoveredId }, { hover: true });
        map.getCanvas().style.cursor = 'pointer';
        setHover({ id: f.properties.id, x: e.point.x, y: e.point.y });
      });
      map.on('mouseleave', 'stations', () => {
        if (hoveredId !== null) map.setFeatureState({ source: 'stations', id: hoveredId }, { hover: false });
        hoveredId = null;
        map.getCanvas().style.cursor = '';
        setHover(null);
      });
      // One click handler for both layers, so a click on the yellow dot is not also read as a click on the station below it
      map.on('click', (e) => {
        const hit = map.queryRenderedFeatures(e.point, { layers: ['selected-dot', 'stations'] })[0];
        if (hit) toggle(hit.properties.id);
      });
      map.on('mouseenter', 'selected-dot', () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', 'selected-dot', () => { map.getCanvas().style.cursor = ''; });

      setReady(true);
    });

    return () => { markersRef.current.forEach((m) => m.remove()); map.remove(); mapRef.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- Radius or route, and fit the view to it ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready) return;
    let feature;
    let coords;
    if (route && destination) {
      feature = { type: 'Feature', properties: { approximate: !!route.approximate }, geometry: { type: 'LineString', coordinates: route.coords } };
      coords = route.coords;
    } else {
      feature = circlePolygon(origin, radiusKm);
      coords = feature.geometry.coordinates[0];
    }
    map.getSource('focus').setData(feature);
    map.fitBounds(boundsOf(coords), { padding: 40, duration: 600, maxZoom: 15 });
  }, [ready, origin, destination, route, radiusKm]);

  // ---------- Stations ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready) return;
    map.getSource('context').setData({ type: 'FeatureCollection', features: context.map((s) => point(s)) });
    map.getSource('stations').setData({
      type: 'FeatureCollection',
      features: candidates
        .filter((c) => !rankOf[c.s.id])
        .map((c, i) => {
          const diff = c.price / localMedian - 1;
          return { ...point(c.s, { color: divergingColor(diff), order: Math.abs(diff) }), id: i };
        }),
    });
  }, [ready, candidates, context, rankOf, localMedian]);

  // ---------- HTML markers: you, destination, and the 1-2-3 ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready) return;
    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const add = (el, lngLat, anchor = 'center') => {
      const m = new maplibregl.Marker({ element: el, anchor }).setLngLat(lngLat).addTo(map);
      markersRef.current.push(m);
      return m;
    };

    const me = document.createElement('div');
    me.className = 'mk-origin';
    me.title = origin.label;
    add(me, [origin.lon, origin.lat]);

    if (destination) {
      const d = document.createElement('div');
      d.className = 'mk-destination';
      d.innerHTML = `<span class="mk-dest-dot"></span><b>${destination.name}</b>`;
      add(d, [destination.lon, destination.lat], 'left');
    }

    // Number 3 first so number 1 ends up on top
    [...top3].reverse().forEach((c) => {
      const n = rankOf[c.s.id];
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `mk-rank${c.s.id === selectedId ? ' is-selected' : ''}`;
      el.innerHTML = `<span class="mk-num">${n}</span><span class="mk-price">${fmtPrice(c.price)}</span>`;
      el.addEventListener('click', (e) => { e.stopPropagation(); toggle(c.s.id); });
      el.addEventListener('mouseenter', () => {
        const p = map.project([c.s.lon, c.s.lat]);
        setHover({ id: c.s.id, x: p.x, y: p.y });
      });
      el.addEventListener('mouseleave', () => setHover(null));
      add(el, [c.s.lon, c.s.lat], 'left');
    });
  }, [ready, origin, destination, top3, rankOf, selectedId]);

  // ---------- Selected station (yellow) ----------
  useEffect(() => {
    const map = mapRef.current;
    if (!ready) return;
    const sel = byId.get(selectedId);
    map.getSource('selected').setData(sel && !rankOf[sel.s.id] ? { type: 'FeatureCollection', features: [point(sel.s)] } : EMPTY);
    if (sel && !map.getBounds().contains([sel.s.lon, sel.s.lat])) map.easeTo({ center: [sel.s.lon, sel.s.lat], duration: 500 });
  }, [ready, selectedId, byId, rankOf]);

  const hovered = hover ? byId.get(hover.id) : null;

  return (
    <div className="map-wrap trip-map">
      <div ref={containerRef} className="trip-map-canvas" />
      {failed && <div className="map-error">No se pudo cargar el mapa base. Comprueba tu conexión y recarga la página.</div>}
      {hovered && (
        <div className="tooltip" style={{ left: hover.x + 16, top: hover.y + 16 }}>
          <b>{rankOf[hovered.s.id] ? `${rankOf[hovered.s.id]}. ` : ''}{brandLabel(hovered.s)}</b>
          <span>{hovered.s.address}, {hovered.s.municipality}</span>
          <span className="tooltip-price">{fmtPrice(hovered.price)} · {fmtPct(hovered.price / localMedian - 1)} vs la zona</span>
          <span>
            {destination
              ? `En el km ${Math.round(hovered.alongKm)} de la ruta · desvío ${fmtKm(hovered.offKm)}`
              : `A ${fmtKm(hovered.distKm)} en línea recta`}
          </span>
          {hovered.s.days_since_report > 7 && <small className="stale">Sin actualizar desde hace {hovered.s.days_since_report} días</small>}
          <small>{hovered.s.id === selectedId ? 'Pulsa otra vez para desmarcarla' : 'Pulsa para marcarla'}</small>
        </div>
      )}
    </div>
  );
}
