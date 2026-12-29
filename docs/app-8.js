
// Data lineage and call graph: structure of the project, drawn as clickable graphs.
// Nodes and edges describe the pipeline we built; nothing here comes from the data.
window.ujGraphs = {
  lineage: {
    columns: [
      {title: 'source', layer: 'src', nodes: [
        {id: 'api', label: 'Geoportal API', sub: 'Ministry · daily prices'},
        {id: 's3', label: 's3 raw/geoportal/', sub: 'one JSON per day'}
      ]},
      {title: 'bronze', layer: 'b', nodes: [
        {id: 'b_raw', label: 'geoportal_station_prices', sub: 'table · raw jsonb'},
        {id: 'b_unp', label: 'geoportal_station_prices_unpivoted', sub: 'table · one row per fuel'}
      ]},
      {title: 'silver', layer: 's', nodes: [
        {id: 's_clean', label: 'v_geoportal_cleaned', sub: 'view · clean & cast'},
        {id: 's_prices', label: 'station_prices_daily', sub: 'table · day × station × fuel'},
        {id: 's_stations', label: 'stations', sub: 'table · one row per station'}
      ]},
      {title: 'gold · model', layer: 'g', nodes: [
        {id: 'g_date', label: 'dim_date', sub: 'view · calendar'},
        {id: 'g_fuel', label: 'dim_fuel', sub: 'view · 8 fuels'},
        {id: 'g_prov', label: 'dim_province', sub: 'view · 52 provinces'},
        {id: 'g_station', label: 'dim_station', sub: 'view · lifecycle'},
        {id: 'g_fact', label: 'fact_fuel_prices_daily', sub: 'view · the fact'},
        {id: 'g_obt', label: 'obt_fuel_prices_daily', sub: 'view · one big table'}
      ]},
      {title: 'gold · marts', layer: 'g', nodes: [
        {id: 'g_current', label: 'fact_current_prices', sub: 'view · feeds the map'},
        {id: 'g_agg', label: 'agg_daily_prices_by_province', sub: 'view · feeds the charts'},
        {id: 'g_comp', label: 'fact_station_reporting_compliance', sub: 'view · CNMC angle'}
      ]}
    ],
    edges: [
      ['api', 's3'], ['s3', 'b_raw'], ['b_raw', 'b_unp'], ['b_unp', 's_clean'],
      ['s_clean', 's_prices'], ['s_clean', 's_stations'], ['s_prices', 's_stations'],
      ['s_prices', 'g_date'], ['s_prices', 'g_fuel'], ['s_prices', 'g_fact'], ['s_prices', 'g_station'],
      ['s_stations', 'g_station'], ['s_stations', 'g_prov'],
      ['g_fact', 'g_obt'], ['g_date', 'g_obt'], ['g_station', 'g_obt'], ['g_prov', 'g_obt'], ['g_fuel', 'g_obt'],
      ['g_obt', 'g_current'], ['g_obt', 'g_agg'], ['g_obt', 'g_comp'],
      ['g_fact', 'g_current'], ['g_fact', 'g_comp']
    ]
  },
  calls: {
    columns: [
      {title: 'trigger', layer: 'src', nodes: [
        {id: 'eb', label: 'EventBridge schedule', sub: 'daily · 06:00 Madrid'},
        {id: 'sf_task', label: 'Snowflake task', sub: 'LOAD_GEOPORTAL · 10:30'},
        {id: 'you', label: 'You, by hand', sub: 'Terminal + pgAdmin'}
      ]},
      {title: 'ingest', layer: 'b', nodes: [
        {id: 'lambda', label: 'Lambda scraper', sub: 'writes gasolineras_<date>.json'},
        {id: 'copy', label: 'COPY INTO bronze', sub: 'Snowflake · from S3 stage'},
        {id: 'dl', label: '0.3 · download from S3', sub: 'aws s3 cp → /tmp'},
        {id: 'load', label: '0.4–0.5 · load JSON', sub: 'pg_read_file → bronze'}
      ]},
      {title: 'unpivot', layer: 'b', nodes: [
        {id: 'unp_create', label: '3.1 · create unpivoted', sub: 'run once'},
        {id: 'unp_append', label: '3.2 · add new files', sub: 'after each load'}
      ]},
      {title: 'transform', layer: 's', nodes: [
        {id: 's1', label: 'S1 · clean & cast', sub: 'CREATE VIEW'},
        {id: 's4', label: 'S4 · station_prices_daily', sub: 'DROP + CREATE TABLE'},
        {id: 's6', label: 'S6 · stations', sub: 'DROP + CREATE TABLE'},
        {id: 'gviews', label: 'G1–G7 · gold views', sub: 'refresh on their own'}
      ]},
      {title: 'test', layer: 'g', nodes: [
        {id: 's5', label: 'S5 · silver tests', sub: '8 checks = 0'},
        {id: 'g8', label: 'G8 · gold tests', sub: '8 checks = 0'}
      ]}
    ],
    edges: [
      ['eb', 'lambda'], ['sf_task', 'copy'], ['lambda', 'copy'], ['lambda', 'dl'],
      ['you', 'dl'], ['dl', 'load'], ['load', 'unp_create'], ['load', 'unp_append'],
      ['unp_create', 's1'], ['unp_append', 's1'], ['s1', 's4'], ['s4', 's6'], ['s1', 's6'],
      ['s4', 'gviews'], ['s6', 'gviews'], ['s4', 's5'], ['gviews', 'g8']
    ]
  }
};

window.ujGraphWalk = (graph, start, dir) => {
  const seen = new Set();
  const stack = [start];
  while (stack.length) {
    const cur = stack.pop();
    for (const [a, b] of graph.edges) {
      const next = dir === 'up' ? (b === cur ? a : null) : (a === cur ? b : null);
      if (next && !seen.has(next)) { seen.add(next); stack.push(next); }
    }
  }
  return seen;
};

window.ujDrawGraph = (name) => ({
  mount(el) {
    el.replaceChildren();
    const state = {picked: null};
    const wrap = document.createElement('div'); wrap.className = 'uj-graph-scroll';
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', name === 'lineage'
      ? 'Data lineage: each table or view and the objects it feeds, from the Geoportal to the gold marts'
      : 'Call graph: which trigger or step runs which, from the schedules to the tests');
    wrap.appendChild(svg);
    const panel = document.createElement('div'); panel.className = 'uj-graph-panel';
    el.append(wrap, panel);
    return {state, svg, panel, wrap};
  },
  update(el, made) {
    const g = window.ujGraphs[name];
    const {svg, panel, state, wrap} = made;
    const svgNS = 'http://www.w3.org/2000/svg';
    const W = Math.max(wrap.clientWidth || el.clientWidth || 1000, 1100);
    const cols = g.columns.length;
    const padX = 8, gapX = 46, headH = 34, nodeH = 44, gapY = 12;
    const colW = (W - padX * 2 - gapX * (cols - 1)) / cols;
    const maxRows = Math.max(...g.columns.map((c) => c.nodes.length));
    const H = headH + maxRows * (nodeH + gapY) + 10;
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('width', W); svg.setAttribute('height', H);
    svg.replaceChildren();
    const pos = {};
    const layerOf = {};
    g.columns.forEach((c, ci) => {
      const x = padX + ci * (colW + gapX);
      const t = document.createElementNS(svgNS, 'text');
      t.setAttribute('x', x); t.setAttribute('y', 18); t.setAttribute('class', 'uj-g-col ' + c.layer);
      t.textContent = c.title;
      svg.appendChild(t);
      const offset = (maxRows - c.nodes.length) * (nodeH + gapY) / 2;
      c.nodes.forEach((n, ni) => {
        pos[n.id] = {x, y: headH + offset + ni * (nodeH + gapY), w: colW, h: nodeH, n};
        layerOf[n.id] = c.layer;
      });
    });
    const up = state.picked ? window.ujGraphWalk(g, state.picked, 'up') : null;
    const down = state.picked ? window.ujGraphWalk(g, state.picked, 'down') : null;
    const lit = (id) => !state.picked || id === state.picked || up.has(id) || down.has(id);
    const edgeG = document.createElementNS(svgNS, 'g');
    svg.appendChild(edgeG);
    for (const [a, b] of g.edges) {
      const p = pos[a], q = pos[b];
      if (!p || !q) continue;
      const x1 = p.x + p.w, y1 = p.y + p.h / 2;
      const sameCol = Math.abs(p.x - q.x) < 1;
      const path = document.createElementNS(svgNS, 'path');
      let d;
      if (sameCol) {
        const xr = p.x + p.w + 14;
        d = `M${x1},${y1} C${xr},${y1} ${xr},${q.y + q.h / 2} ${q.x + q.w},${q.y + q.h / 2}`;
      } else {
        const x2 = q.x, y2 = q.y + q.h / 2, mx = (x1 + x2) / 2;
        d = `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
      }
      path.setAttribute('d', d);
      const on = state.picked && lit(a) && lit(b) && (a === state.picked || b === state.picked || (up.has(a) && (up.has(b) || b === state.picked)) || (down.has(b) && (down.has(a) || a === state.picked)));
      path.setAttribute('class', 'uj-g-edge' + (on ? ' on' : '') + (state.picked && !on ? ' dim' : ''));
      edgeG.appendChild(path);
    }
    for (const id of Object.keys(pos)) {
      const {x, y, w, h, n} = pos[id];
      const grp = document.createElementNS(svgNS, 'g');
      grp.setAttribute('class', 'uj-g-node ' + layerOf[id] + (state.picked === id ? ' picked' : '') + (lit(id) ? '' : ' dim') + (state.picked && up.has(id) ? ' up' : '') + (state.picked && down.has(id) ? ' down' : ''));
      grp.setAttribute('tabindex', '0');
      grp.setAttribute('role', 'button');
      grp.setAttribute('aria-label', n.label + ', ' + n.sub);
      const r = document.createElementNS(svgNS, 'rect');
      r.setAttribute('x', x); r.setAttribute('y', y); r.setAttribute('width', w); r.setAttribute('height', h); r.setAttribute('rx', 8);
      const t1 = document.createElementNS(svgNS, 'text');
      t1.setAttribute('x', x + 10); t1.setAttribute('y', y + 18); t1.setAttribute('class', 'uj-g-label'); t1.textContent = n.label;
      const t2 = document.createElementNS(svgNS, 'text');
      t2.setAttribute('x', x + 10); t2.setAttribute('y', y + 34); t2.setAttribute('class', 'uj-g-sub'); t2.textContent = n.sub;
      grp.append(r, t1, t2);
      const pick = () => { state.picked = state.picked === id ? null : id; dash.draw(name === 'lineage' ? 'lineage-graph' : 'calls-graph'); };
      grp.addEventListener('click', pick);
      grp.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      svg.appendChild(grp);
    }
    panel.replaceChildren();
    const labelOf = (id) => pos[id] ? pos[id].n.label : id;
    if (!state.picked) {
      const p = document.createElement('p'); p.className = 'uj-hint';
      p.textContent = name === 'lineage'
        ? 'Click a table or view to light up everything it is built from (upstream) and everything built from it (downstream). Click it again to clear.'
        : 'Click a step to light up what has to run before it and what it triggers next. Click it again to clear.';
      panel.appendChild(p);
      return;
    }
    const h = document.createElement('h3');
    h.textContent = labelOf(state.picked);
    const mk = (title, set, cls) => {
      const box = document.createElement('div'); box.className = 'uj-g-list ' + cls;
      const t = document.createElement('b'); t.textContent = `${title} · ${set.size}`;
      box.appendChild(t);
      const ul = document.createElement('ul');
      for (const id of set) { const li = document.createElement('li'); const c = document.createElement('code'); c.textContent = labelOf(id); li.appendChild(c); ul.appendChild(li); }
      if (!set.size) { const li = document.createElement('li'); li.textContent = 'nothing'; ul.appendChild(li); }
      box.appendChild(ul);
      return box;
    };
    const lists = document.createElement('div'); lists.className = 'uj-g-lists';
    lists.append(
      mk(name === 'lineage' ? 'built from (upstream)' : 'runs after', up, 'up'),
      mk(name === 'lineage' ? 'feeds (downstream)' : 'triggers next', down, 'down')
    );
    panel.append(h, lists);
  }
});

window.ujReach = (name) => (tbody) => {
  const g = window.ujGraphs[name];
  const rows = [];
  for (const c of g.columns) for (const n of c.nodes) {
    const direct = g.edges.filter(([a]) => a === n.id).length;
    const inputs = g.edges.filter(([, b]) => b === n.id).length;
    rows.push({label: n.label, layer: c.title, inputs, direct, reach: window.ujGraphWalk(g, n.id, 'down').size});
  }
  rows.sort((a, b) => b.reach - a.reach || b.direct - a.direct);
  tbody.replaceChildren(...rows.map((r) => {
    const tr = document.createElement('tr');
    const c0 = document.createElement('td'); const code = document.createElement('code'); code.textContent = r.label; c0.appendChild(code);
    const c1 = document.createElement('td'); c1.textContent = r.layer;
    const c2 = document.createElement('td'); c2.className = 'n'; c2.textContent = r.inputs;
    const c3 = document.createElement('td'); c3.className = 'n'; c3.textContent = r.direct;
    const c4 = document.createElement('td'); c4.className = 'n'; c4.textContent = r.reach;
    tr.append(c0, c1, c2, c3, c4);
    return tr;
  }));
};

dash.draw('lineage-graph', window.ujDrawGraph('lineage'));
dash.draw('calls-graph', window.ujDrawGraph('calls'));
dash.draw('lineage-reach', window.ujReach('lineage'));
dash.draw('calls-reach', window.ujReach('calls'));
