import { useCallback, useEffect, useRef, useState } from 'react';
import { zoom as d3zoom, zoomIdentity } from 'd3-zoom';
import { select } from 'd3-selection';
import 'd3-transition'; // adds .transition() to selections (used by the buttons)

// Zoom and pan for an SVG map: mouse wheel / trackpad, drag, double click and buttons.
// Returns the current transform {k, x, y} so marks can keep a constant on-screen size.
export default function useZoom(width, height, maxZoom = 12) {
  const svgRef = useRef(null);
  const behaviour = useRef(null);
  const [transform, setTransform] = useState({ k: 1, x: 0, y: 0 });

  useEffect(() => {
    const svg = select(svgRef.current);
    behaviour.current = d3zoom()
      .scaleExtent([1, maxZoom])
      .translateExtent([[0, 0], [width, height]])
      .extent([[0, 0], [width, height]])
      .on('zoom', (event) => {
        const { k, x, y } = event.transform;
        setTransform({ k, x, y });
      });
    svg.call(behaviour.current);
    return () => svg.on('.zoom', null);
  }, [width, height, maxZoom]);

  const zoomBy = useCallback((factor) => {
    select(svgRef.current).transition().duration(250).call(behaviour.current.scaleBy, factor);
  }, []);

  const reset = useCallback(() => {
    select(svgRef.current).transition().duration(400).call(behaviour.current.transform, zoomIdentity);
  }, []);

  // Fit a box [[x0, y0], [x1, y1]] (in map coordinates) into the view
  const zoomToBounds = useCallback(([[x0, y0], [x1, y1]], padding = 0.85) => {
    const k = Math.min(maxZoom, padding / Math.max((x1 - x0) / width, (y1 - y0) / height));
    const t = zoomIdentity
      .translate(width / 2, height / 2)
      .scale(k)
      .translate(-(x0 + x1) / 2, -(y0 + y1) / 2);
    select(svgRef.current).transition().duration(600).call(behaviour.current.transform, t);
  }, [width, height, maxZoom]);

  return { svgRef, transform, zoomIn: () => zoomBy(1.6), zoomOut: () => zoomBy(1 / 1.6), reset, zoomToBounds };
}

export function ZoomControls({ zoomIn, zoomOut, reset, k }) {
  return (
    <div className="zoom-controls">
      <button onClick={zoomIn} aria-label="Acercar">+</button>
      <button onClick={zoomOut} aria-label="Alejar" disabled={k <= 1}>−</button>
      <button onClick={reset} aria-label="Ver toda España" disabled={k <= 1} className="reset">⟲</button>
    </div>
  );
}
