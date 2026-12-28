import { useEffect, useMemo, useRef, useState } from 'react';
import { geoPath } from 'd3-geo';
import { geoConicConformalSpain } from 'd3-composite-projections';
import { quadtree } from 'd3-quadtree';
import useZoom, { ZoomControls } from './useZoom.jsx';
import { provinces, ccaaBorders, roads, COLORS, fmtPrice, fmtPct, brandLabel } from './mapUtils.js';

const W = 960;
const H = 700;
const CONTEXT_DOT = '#d4d4d4';

// Every station as a small dot. Base map (provinces + motorways) in SVG, dots in a canvas
// so 11,000 points stay smooth while zooming. Stations hidden by the filters stay as grey context.
export default function StationMap({ stations, fuel, isShown, colorOf, diffOf, focusProvince }) {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const [hover, setHover] = useState(null);
  const [width, setWidth] = useState(W);
  const { svgRef, transform, zoomIn, zoomOut, reset, zoomToBounds } = useZoom(W, H, 40);
  const { k } = transform;

  const { projection, path, insetBorder } = useMemo(() => {
    const p = geoConicConformalSpain().fitExtent([[10, 10], [W - 10, H - 10]], provinces);
    return { projection: p, path: geoPath(p), insetBorder: p.getCompositionBorders() };
  }, []);

  // Project every station once
  const points = useMemo(
    () => stations
      .map((s) => {
        const xy = projection([s.lon, s.lat]);
        return xy ? { s, x: xy[0], y: xy[1] } : null;
      })
      .filter(Boolean),
    [stations, projection]
  );

  // Shown stations near the median first, so cheap and expensive extremes are drawn on top
  const { context, shown } = useMemo(() => {
    const ctx = [];
    const vis = [];
    for (const p of points) (isShown(p.s) ? vis : ctx).push(p);
    vis.sort((a, b) => Math.abs(diffOf(a.s)) - Math.abs(diffOf(b.s)));
    return { context: ctx, shown: vis };
  }, [points, isShown, diffOf]);

  const tree = useMemo(() => quadtree().x((d) => d.x).y((d) => d.y).addAll(shown), [shown]);

  // Zoom to the province chosen in the filters (or back to Spain)
  useEffect(() => {
    if (!focusProvince) { reset(); return; }
    const f = provinces.features.find((p) => p.id === focusProvince);
    if (f) zoomToBounds(path.bounds(f));
  }, [focusProvince, path, reset, zoomToBounds]);

  // Keep the canvas the same size as the SVG
  useEffect(() => {
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, []);

  // Dots grow a little when zooming in, but much less than the map
  const radius = Math.min(5, 1.6 * Math.pow(k, 0.45));

  useEffect(() => {
    const canvas = canvasRef.current;
    const dpr = window.devicePixelRatio || 1;
    const scale = width / W;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(H * scale * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const r = radius;
    const toScreen = (p) => [p.x * k + transform.x, p.y * k + transform.y];

    ctx.fillStyle = CONTEXT_DOT;
    for (const p of context) {
      const [x, y] = toScreen(p);
      if (x < -5 || y < -5 || x > W + 5 || y > H + 5) continue;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.8, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const p of shown) {
      const [x, y] = toScreen(p);
      if (x < -5 || y < -5 || x > W + 5 || y > H + 5) continue;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = colorOf(p.s);
      ctx.fill();
      if (k > 3) { ctx.lineWidth = 1; ctx.strokeStyle = '#ffffff'; ctx.stroke(); }
    }
    if (hover) {
      const [x, y] = toScreen(hover.p);
      ctx.beginPath();
      ctx.arc(x, y, r + 3, 0, Math.PI * 2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = COLORS.ink;
      ctx.stroke();
    }
  }, [context, shown, colorOf, transform, k, radius, width, hover]);

  // Hover: nearest shown station within ~10 px on screen
  const onMove = (e) => {
    const box = wrapRef.current.getBoundingClientRect();
    const scale = box.width / W;
    const mx = (e.clientX - box.left) / scale;
    const my = (e.clientY - box.top) / scale;
    const found = tree.find((mx - transform.x) / k, (my - transform.y) / k, 10 / k);
    setHover(found ? { p: found, x: e.clientX - box.left, y: e.clientY - box.top } : null);
  };

  return (
    <div className="map-wrap" ref={wrapRef} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="map-svg zoomable" role="img" aria-label="Mapa de gasolineras de España">
        <g transform={`translate(${transform.x},${transform.y}) scale(${k})`}>
          {provinces.features.map((f) => (
            <path
              key={f.id}
              d={path(f)}
              fill={focusProvince && f.id !== focusProvince ? COLORS.landFaded : COLORS.land}
              stroke="#ffffff"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path d={path(ccaaBorders)} fill="none" stroke={COLORS.ccaa} strokeWidth="0.9" vectorEffect="non-scaling-stroke" />
          {focusProvince && (
            <path d={path(provinces.features.find((f) => f.id === focusProvince))} fill="none"
              stroke="#9c9c9c" strokeWidth="1.4" vectorEffect="non-scaling-stroke" />
          )}
          {roads.features.map((r, i) => (
            <path key={i} d={path(r)} fill="none" stroke={COLORS.road} strokeWidth={k > 3 ? 1.8 : 1.1}
              strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          ))}
          <path d={insetBorder} fill="none" stroke={COLORS.inset} strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </g>
      </svg>
      <canvas ref={canvasRef} className="map-canvas" />

      <ZoomControls zoomIn={zoomIn} zoomOut={zoomOut} reset={reset} k={k} />

      {hover && (
        <div className="tooltip" style={{ left: hover.x + 14, top: hover.y + 14 }}>
          <b>{brandLabel(hover.p.s)}</b>
          <span>{hover.p.s.address}</span>
          <span>{hover.p.s.municipality} ({hover.p.s.province})</span>
          <span className="tooltip-price">{fmtPrice(hover.p.s.prices[fuel])} · {fmtPct(diffOf(hover.p.s))} vs mediana</span>
          {hover.p.s.days_since_report > 7 && <small className="stale">Sin actualizar desde hace {hover.p.s.days_since_report} días</small>}
        </div>
      )}
    </div>
  );
}
