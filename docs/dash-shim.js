// Static stand-in for the Claude artifact runtime, so this documentation runs as a
// plain website (Vercel or GitHub Pages). It implements only what the page uses:
// dash.data / dash.calc (from the files in data/), dash.draw, dash.onData and
// dash.setLink. Nothing is sent anywhere; the result files are bundled with the site.
(() => {
  const state = {};        // dataset id -> {status, data, columns}
  const calcs = {};        // calc id -> {inputs, fn}
  const draws = new Map(); // drawing name -> fn | {mount, update, unmount}
  const onDataFns = [];
  let manifest = null;
  let version = 0;
  const calcCache = {};

  const empty = (status, extra) => Object.assign({status, data: [], columns: [], message: '', refreshing: false, truncated: false, meta: null}, extra || {});

  // CSV: split at the comma, semicolon or tab the header has most of; empty cell -> null
  const parseCSV = (text) => {
    const head = text.split(/\r?\n/, 1)[0] || '';
    const delim = [',', ';', '\t'].map((d) => [d, head.split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
    const rows = [];
    let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') q = false;
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    const cols = rows.shift() || [];
    const data = rows.filter((r) => r.length > 1 || r[0] !== '').map((r) => Object.fromEntries(cols.map((k, j) => [k, r[j] === '' || r[j] === undefined ? null : r[j]])));
    return {data, columns: cols};
  };

  const load = (id) => {
    if (state[id]) return;
    if (!manifest) { state[id] = empty('loading'); return; }
    const m = manifest[id];
    if (!m) { state[id] = empty('missing'); return; }
    state[id] = empty('loading');
    fetch('data/' + m.file).then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }).then((t) => {
      let out;
      if (m.format === 'csv' || m.format === 'tsv') out = parseCSV(t);
      else if (m.format === 'json') {
        let j = JSON.parse(t);
        if (!Array.isArray(j)) j = j.rows || j.data || j.results || j;
        out = {data: j, columns: Array.isArray(j) && j[0] && typeof j[0] === 'object' ? Object.keys(j[0]) : []};
      } else out = {data: t, columns: []};
      state[id] = empty('ok', out);
    }).catch((e) => { state[id] = empty('error', {message: String(e)}); }).finally(() => { version++; schedule(); });
  };

  const data = (id) => {
    if (calcs[id]) {
      const c = calcs[id];
      const ins = c.inputs.map((i) => data(i));
      const bad = ins.find((r) => r.status !== 'ok');
      if (bad) return Object.assign(empty(bad.status), {data: null});
      const key = version;
      if (!calcCache[id] || calcCache[id].v !== key) {
        try { calcCache[id] = {v: key, r: empty('ok', {data: c.fn(...ins.map((r) => r.data))})}; }
        catch (e) { calcCache[id] = {v: key, r: Object.assign(empty('error', {message: String(e)}), {data: null})}; }
      }
      return calcCache[id].r;
    }
    load(id);
    return state[id];
  };

  // ---------- drawings ----------
  let pending = false, running = false, observer = null;
  const isShown = (el) => el.isConnected && !el.closest('[hidden]');
  const run = () => {
    pending = false;
    if (running) return;
    running = true;
    if (observer) observer.disconnect();
    try {
      for (const fn of onDataFns) { try { fn(); } catch (e) { console.error(e); } }
      for (const [name, spec] of draws) {
        for (const el of document.querySelectorAll('[data-draw="' + CSS.escape(name) + '"]')) {
          if (!isShown(el)) continue;
          if (el.parentElement && el.parentElement.closest('[data-draw]')) continue; // a drawing inside another is never called
          try {
            if (typeof spec === 'function') spec(el);
            else {
              if (!el.__dashMade) { el.replaceChildren(); el.__dashMade = {v: spec.mount ? spec.mount(el) : null}; }
              if (spec.update) spec.update(el, el.__dashMade.v);
            }
          } catch (e) { console.error('drawing ' + name, e); }
        }
      }
    } finally {
      running = false;
      if (observer) observer.observe(document.body, {attributes: true, attributeFilter: ['hidden'], subtree: true});
    }
  };
  const schedule = () => { if (!pending) { pending = true; setTimeout(run, 16); } };

  window.dash = {
    data,
    calc: (id, spec) => { calcs[id] = {inputs: spec.inputs || [], fn: spec.fn}; },
    loader: () => {},
    draw: (name, spec) => {
      if (spec === undefined) { schedule(); return; }
      draws.set(name, spec);
    },
    onData: (fn) => { onDataFns.push(fn); },
    setLink: (name) => { try { history.replaceState(null, '', name ? '#' + name : location.pathname); } catch (e) {} },
    params: () => ({}),
    setParams: () => {},
    resetParams: () => {},
    refresh: () => {},
    colors: ['#c9b8ff', '#8a63f2', '#ffd23f', '#5fe3a1', '#ffa657', '#5ec8f2']
  };

  fetch('data/datasets.json').then((r) => r.json()).then((m) => {
    manifest = m;
    for (const id of Object.keys(state)) if (state[id].status === 'loading') delete state[id];
    version++; schedule();
  }).catch(() => { manifest = {}; schedule(); });

  document.addEventListener('DOMContentLoaded', () => {
    observer = new MutationObserver(schedule);
    observer.observe(document.body, {attributes: true, attributeFilter: ['hidden'], subtree: true});
    let t;
    window.addEventListener('resize', () => { clearTimeout(t); t = setTimeout(schedule, 120); });
    schedule();
  });
})();
