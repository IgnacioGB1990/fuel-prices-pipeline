import {
  ScatterChart, Scatter, XAxis, YAxis, Tooltip, ReferenceLine, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import { divergingColor, fmtPrice, brandLabel } from './mapUtils.js';
import { fmtKm } from './geoUtils.js';
import { SELECTED } from './selection.js';

// Every candidate station: price (y) against distance or km along the route (x).
// The 3 cheapest are drawn as the same numbered markers as on the map;
// the selected station (clicked anywhere) is drawn last, big and in yellow.
export default function PriceScatter({ candidates, top3, median, isRoute, selectedId, onSelect }) {
  const xOf = (c) => (isRoute ? c.alongKm : c.distKm);
  const rank = Object.fromEntries(top3.map((c, i) => [c.s.id, i + 1]));

  const points = candidates
    .filter((c) => !rank[c.s.id])
    .map((c) => ({ x: xOf(c), y: c.price, c }));
  // Drawn 3, 2, 1 so number 1 stays on top when they overlap
  const best = top3.map((c, i) => ({ x: xOf(c), y: c.price, c, n: i + 1 })).reverse();
  const sel = candidates.find((c) => c.s.id === selectedId);
  const selected = sel ? [{ x: xOf(sel), y: sel.price, c: sel, n: rank[sel.s.id] }] : [];

  const click = (payload) => () => onSelect(payload.c.s.id === selectedId ? null : payload.c.s.id);

  const dot = ({ cx, cy, payload }) => (
    <g onClick={click(payload)} className="clickable">
      <circle cx={cx} cy={cy} r={9} fill="transparent" />
      <circle cx={cx} cy={cy} r={4.5} fill={divergingColor(payload.y / median - 1)} stroke="#ffffff" strokeWidth={1.2} />
    </g>
  );
  const numbered = ({ cx, cy, payload }) => (
    <g onClick={click(payload)} className="clickable">
      <circle cx={cx} cy={cy} r={10} fill="#191919" stroke="#ffffff" strokeWidth={2} />
      <text x={cx} y={cy + 4} textAnchor="middle" fontSize={11} fontWeight={800} fill="#ffffff">{payload.n}</text>
    </g>
  );
  const highlighted = ({ cx, cy, payload }) => (
    <g onClick={click(payload)} className="clickable">
      <circle cx={cx} cy={cy} r={18} fill={SELECTED} fillOpacity={0.25} />
      <circle cx={cx} cy={cy} r={10} fill={SELECTED} stroke="#191919" strokeWidth={2.5} />
      {payload.n && <text x={cx} y={cy + 4} textAnchor="middle" fontSize={11} fontWeight={800} fill="#191919">{payload.n}</text>}
    </g>
  );

  return (
    <div className="scatter">
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 16, right: 18, left: 0, bottom: 4 }}>
          <CartesianGrid stroke="#efefef" />
          <XAxis
            type="number" dataKey="x" name={isRoute ? 'Km de la ruta' : 'Distancia'}
            domain={[0, 'dataMax']} tickFormatter={(v) => `${Math.round(v)} km`}
            stroke="#666666" fontSize={11} tickLine={false}
          />
          <YAxis
            type="number" dataKey="y" name="Precio" domain={['auto', 'auto']}
            tickFormatter={(v) => v.toFixed(2).replace('.', ',')}
            stroke="#666666" fontSize={11} tickLine={false} axisLine={false} width={42}
          />
          <ReferenceLine y={median} stroke="#191919" strokeDasharray="4 4" />
          {sel && <ReferenceLine x={xOf(sel)} stroke={SELECTED} strokeWidth={2} />}
          {sel && <ReferenceLine y={sel.price} stroke={SELECTED} strokeWidth={2} />}
          <Tooltip
            cursor={{ strokeDasharray: '3 3' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const { c, n } = payload[0].payload;
              return (
                <div className="tooltip static">
                  <b>{n ? `${n}. ` : ''}{brandLabel(c.s)}</b>
                  <span>{c.s.municipality}</span>
                  <span className="tooltip-price">{fmtPrice(c.price)}</span>
                  <span>{isRoute ? `km ${Math.round(c.alongKm)} · desvío ${fmtKm(c.offKm)}` : `a ${fmtKm(c.distKm)}`}</span>
                  <small>Pulsa para marcarla</small>
                </div>
              );
            }}
          />
          <Scatter data={points} shape={dot} isAnimationActive={false} />
          <Scatter data={best} shape={numbered} isAnimationActive={false} />
          <Scatter data={selected} shape={highlighted} isAnimationActive={false} />
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}
