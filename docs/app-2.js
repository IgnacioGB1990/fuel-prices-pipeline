
// Rebuild the station object in its original column order
window.ujStation = () => {
  const src = dash.data('estacion_ejemplo');
  if (src.status !== 'ok') return null;
  const row = src.data[0] || {};
  const cols = src.columns || Object.keys(row);
  const obj = {};
  for (const c of cols) {
    let v = row[c];
    if (c === 'precios' && typeof v === 'string') { try { v = JSON.parse(v); } catch (e) {} }
    obj[c] = v;
  }
  return obj;
};

dash.draw('rawcell', (tbody) => {
  const src = dash.data('estacion_ejemplo');
  tbody.replaceChildren();
  if (src.status !== 'ok') {
    if (src.status === 'error') {
      const td = tbody.insertRow().insertCell();
      td.className = 'uj-err'; td.textContent = 'Could not load the sample JSON.';
    }
    if (src.status !== 'loading') tbody.classList.remove('dash-skeleton');
    return;
  }
  tbody.classList.remove('dash-skeleton');
  const td = tbody.insertRow().insertCell();
  td.className = 'uj-rawcell';
  td.textContent = JSON.stringify(window.ujStation()).replace(/,"/g, ', "').replace(/":/g, '": ');
});

dash.draw('json', (el) => {
  const src = dash.data('estacion_ejemplo');
  if (src.status !== 'ok') {
    el.textContent = src.status === 'error' ? 'Could not load the sample JSON.' : '—';
    el.classList.toggle('uj-err', src.status === 'error');
    if (src.status !== 'loading') el.classList.remove('dash-skeleton');
    return;
  }
  el.classList.remove('dash-skeleton', 'uj-err');
  const lines = JSON.stringify(window.ujStation(), null, 2).split('\n');
  el.replaceChildren();
  let fuel = null;
  for (const line of lines) {
    const span = document.createElement('span');
    span.className = 'uj-line';
    span.textContent = line + '\n';
    const open = line.match(/^ {4}"(.+)": \{$/);
    if (open) fuel = open[1];
    if (/^ {2}"precios": \{$/.test(line)) span.classList.add('is-precios');
    if (fuel) span.dataset.fuel = fuel;
    const top = line.match(/^ {2}"([^"]+)": /);
    if (top && top[1] !== 'precios') span.dataset.rawkey = top[1];
    if (fuel && /^ {4}\},?$/.test(line)) fuel = null;
    el.appendChild(span);
  }
});

dash.draw('out', (tbody) => {
  const res = dash.data('paso1_unpivot');
  if (res.status !== 'ok' || !Array.isArray(res.data)) {
    tbody.replaceChildren();
    if (res.status === 'error') {
      const td = tbody.insertRow().insertCell();
      td.colSpan = 16; td.className = 'uj-err'; td.textContent = 'Could not compute the output.';
    }
    if (res.status !== 'loading') tbody.classList.remove('dash-skeleton');
    return;
  }
  tbody.classList.remove('dash-skeleton');
  const fuelCols = ['key', 'hora', 'fecha', 'precio'];
  const cols = ['id', 'lat', 'lon', 'rotulo', 'horario', ...fuelCols, 'operador', 'direccion', 'localidad', 'municipio', 'provincia', 'cod_postal', 'scraped_at'];
  tbody.replaceChildren(...res.data.map((r) => {
    const tr = document.createElement('tr');
    tr.dataset.fuel = r.key;
    for (const c of cols) {
      const td = document.createElement('td');
      td.textContent = r[c] ?? '';
      if (fuelCols.includes(c)) td.dataset.fuelcol = ''; else td.dataset.rawkey = c;
      tr.appendChild(td);
    }
    return tr;
  }));
});
