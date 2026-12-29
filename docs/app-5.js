
// Profiling results pasted from pgAdmin
const ujFmt = (v) => (v === null || v === undefined || v === '' || isNaN(+v)) ? (v ?? '') : (+v).toLocaleString('en-US');
const ujResult = (id, cols, numeric) => (tbody) => {
  const src = dash.data(id);
  tbody.replaceChildren();
  if (src.status !== 'ok') {
    if (src.status === 'error') { const td = tbody.insertRow().insertCell(); td.colSpan = cols.length; td.className = 'uj-err'; td.textContent = 'Could not load this result.'; }
    if (src.status !== 'loading') tbody.classList.remove('dash-skeleton');
    return;
  }
  tbody.classList.remove('dash-skeleton');
  for (const r of src.data) {
    const tr = tbody.insertRow();
    for (const c of cols) { const td = tr.insertCell(); td.textContent = numeric.includes(c) ? ujFmt(r[c]) : (r[c] ?? ''); if (numeric.includes(c)) td.className = 'n'; }
  }
};
dash.draw('p41', ujResult('profiling_overview', ['total_rows', 'files', 'stations', 'fuels'], ['total_rows', 'files', 'stations', 'fuels']));
dash.draw('p43', ujResult('profiling_empty', ['empty_precio', 'empty_fecha', 'empty_hora', 'empty_lat', 'empty_lon', 'empty_provincia', 'empty_rotulo'], ['empty_precio', 'empty_fecha', 'empty_hora', 'empty_lat', 'empty_lon', 'empty_provincia', 'empty_rotulo']));
dash.draw('p44', ujResult('profiling_price_format', ['dot_decimal', 'comma_decimal', 'other_format'], ['dot_decimal', 'comma_decimal', 'other_format']));
dash.draw('p45', ujResult('profiling_price_range', ['key', 'min_price', 'avg_price', 'max_price'], ['min_price', 'avg_price', 'max_price']));
dash.draw('p45b', ujResult('profiling_outliers', ['id', 'rotulo', 'provincia', 'key', 'price', 'max_pct_vs_median'], ['price', 'max_pct_vs_median']));
dash.draw('p45bc', (tbody) => {
  const src = dash.data('outlier_share');
  tbody.replaceChildren();
  if (src.status !== 'ok' || !Array.isArray(src.data)) { if (src.status !== 'loading') tbody.classList.remove('dash-skeleton'); return; }
  tbody.classList.remove('dash-skeleton');
  for (const r of src.data) {
    const tr = tbody.insertRow();
    tr.insertCell().textContent = r.key;
    for (const v of [r.outliers_25pct.toLocaleString('en-US'), r.rows.toLocaleString('en-US'), r.pct_outliers.toFixed(2) + '%']) { const td = tr.insertCell(); td.className = 'n'; td.textContent = v; }
  }
});
dash.draw('p46', ujResult('profiling_provinces', ['provincia', 'stations'], ['stations']));
dash.draw('p46b', ujResult('profiling_postal_prefix', ['postal_prefix', 'province_names', 'provincia', 'stations'], ['province_names', 'stations']));
dash.draw('p45c', ujResult('profiling_road_outliers', ['id', 'rotulo', 'provincia', 'key', 'min_price', 'max_price', 'max_pct_vs_median', 'days_flagged'], ['min_price', 'max_price', 'max_pct_vs_median', 'days_flagged']));
dash.draw('p47', ujResult('profiling_stations_per_file', ['_source_file', 'stations', 'rows'], ['stations', 'rows']));
dash.draw('p48', (tbody) => {
  const src = dash.data('profiling_missing_days');
  tbody.replaceChildren();
  if (src.status !== 'ok') { if (src.status !== 'loading') tbody.classList.remove('dash-skeleton'); return; }
  tbody.classList.remove('dash-skeleton');
  for (const r of src.data) {
    const tr = tbody.insertRow();
    tr.insertCell().textContent = r.file_date ?? '';
    tr.insertCell().textContent = r._source_file ?? '';
    const td = tr.insertCell(); td.textContent = r.status ?? '';
    td.style.color = r.status === 'MISSING' ? 'var(--red)' : 'var(--green)';
  }
});
dash.draw('p410', ujResult('profiling_date_formats', ['fecha_dd_mm_yyyy', 'fecha_other', 'hora_hh_mm', 'hora_other', 'scraped_at_iso_tz', 'scraped_at_other'], ['fecha_dd_mm_yyyy', 'fecha_other', 'hora_hh_mm', 'hora_other', 'scraped_at_iso_tz', 'scraped_at_other']));
dash.draw('p411', ujResult('profiling_freshness', ['days_since_report', 'rows', 'stations'], ['rows', 'stations']));
dash.draw('p412', ujResult('profiling_coordinates', ['dot_decimal', 'comma_decimal', 'outside_spain'], ['dot_decimal', 'comma_decimal', 'outside_spain']));
dash.draw('p47b', (tbody) => {
  const src = dash.data('profiling_provinces_latest');
  tbody.replaceChildren();
  if (src.status !== 'ok') { if (src.status !== 'loading') tbody.classList.remove('dash-skeleton'); return; }
  tbody.classList.remove('dash-skeleton');
  for (const r of src.data) {
    const tr = tbody.insertRow();
    tr.insertCell().textContent = r.provincia;
    for (const v of [r.previous_file, r.latest_file]) { const td = tr.insertCell(); td.className = 'n'; td.textContent = (+v).toLocaleString('en-US'); }
    const lost = (+r.previous_file) - (+r.latest_file);
    const td = tr.insertCell(); td.className = 'n'; td.textContent = lost ? '−' + lost.toLocaleString('en-US') : '0';
    if (lost > 0) td.style.color = 'var(--red)';
  }
});
dash.draw('p412b', ujResult('profiling_bad_coordinates', ['id', 'rotulo', 'municipio', 'provincia', 'lat', 'lon', 'rows', 'files'], ['rows', 'files']));
dash.draw('p47c', (tbody) => {
  const src = dash.data('profiling_fuels_latest');
  tbody.replaceChildren();
  if (src.status !== 'ok') { if (src.status !== 'loading') tbody.classList.remove('dash-skeleton'); return; }
  tbody.classList.remove('dash-skeleton');
  for (const r of src.data) {
    const tr = tbody.insertRow();
    tr.insertCell().textContent = r.key;
    for (const v of [r.previous_file, r.latest_file]) { const td = tr.insertCell(); td.className = 'n'; td.textContent = (+v).toLocaleString('en-US'); }
    const lost = (+r.previous_file) - (+r.latest_file);
    const td = tr.insertCell(); td.className = 'n'; td.textContent = lost ? '−' + lost.toLocaleString('en-US') : '0';
    if (lost > 100) td.style.color = 'var(--red)';
  }
});
dash.draw('r-s1', (tbody) => {
  const src = dash.data('silver_s1_check');
  tbody.replaceChildren();
  if (src.status !== 'ok') { if (src.status !== 'loading') tbody.classList.remove('dash-skeleton'); return; }
  tbody.classList.remove('dash-skeleton');
  const cols = ['station_id', 'fuel_type', 'price_eur_per_litre', 'price_updated_at', 'brand', 'province_code', 'latitude', 'longitude', 'has_valid_coordinates'];
  for (const r of src.data) {
    const tr = tbody.insertRow();
    for (const c of cols) {
      const td = tr.insertCell();
      const v = r[c];
      td.textContent = v === null || v === undefined || v === '' ? 'NULL' : String(v);
      if (v === null || v === undefined || v === '') td.style.color = 'var(--ink-2)';
      if (c === 'has_valid_coordinates') td.style.color = String(v) === 'true' ? 'var(--green)' : 'var(--red)';
      if (['price_eur_per_litre', 'latitude', 'longitude'].includes(c)) td.className = 'n';
    }
  }
});
dash.draw('r-s2', ujResult('silver_s2_days', ['scrape_date', '_source_file', 'scraped_at', 'files_that_day'], ['files_that_day']));
dash.draw('r-s4', ujResult('silver_s4_check', ['rows', 'days', 'stations', 'outliers', 'stale'], ['rows', 'days', 'stations', 'outliers', 'stale']));
dash.draw('r-s4t', (tbody) => {
  const src = dash.data('silver_s4_targets');
  tbody.replaceChildren();
  if (src.status !== 'ok' || !Array.isArray(src.data)) { if (src.status !== 'loading') tbody.classList.remove('dash-skeleton'); return; }
  tbody.classList.remove('dash-skeleton');
  for (const r of src.data) {
    const tr = tbody.insertRow();
    for (const c of ['check', 'expected', 'got', 'status']) {
      const td = tr.insertCell(); td.textContent = r[c];
      if (c === 'status') td.style.color = r.status === 'ok' ? 'var(--green)' : r.status === 'flag' ? 'var(--orange)' : 'var(--red)';
    }
  }
});
dash.draw('r-s3', ujResult('silver_s3_flags', ['fuel_type', 'fuel_category', 'is_road_fuel', 'rows', 'outliers', 'stale', 'canary_rows'], ['rows', 'outliers', 'stale', 'canary_rows']));
dash.draw('r-s5', (tbody) => {
  const src = dash.data('silver_s5_tests');
  tbody.replaceChildren();
  if (src.status !== 'ok') { if (src.status !== 'loading') tbody.classList.remove('dash-skeleton'); return; }
  tbody.classList.remove('dash-skeleton');
  for (const r of src.data) {
    const tr = tbody.insertRow();
    tr.insertCell().textContent = r.test;
    const td = tr.insertCell(); td.className = 'n';
    const ok = +r.failures === 0;
    td.textContent = (ok ? '✓ ' : '✗ ') + (+r.failures).toLocaleString('en-US');
    td.style.color = ok ? 'var(--green)' : 'var(--red)';
  }
});
dash.draw('r-s6', ujResult('silver_s6_stations', ['stations', 'invalid_coordinates', 'no_brand', 'not_in_latest_day', 'first_day', 'last_day'], ['stations', 'invalid_coordinates', 'no_brand', 'not_in_latest_day']));
dash.draw('r-g1', ujResult('gold_g1_dim_date', ['days', 'days_with_data'], ['days', 'days_with_data']));
dash.draw('r-g2', ujResult('gold_g2_dim_fuel', ['fuel_type', 'fuel_name', 'fuel_category', 'is_road_fuel'], []));
dash.draw('r-g3', ujResult('gold_g3_dim_province', ['provinces', 'without_stations', 'communities'], ['provinces', 'without_stations', 'communities']));
dash.draw('r-g4', ujResult('gold_g4_lifecycle', ['lifecycle_status', 'stations', 'avg_presence_pct', 'earliest_first_seen', 'latest_last_seen'], ['stations', 'avg_presence_pct']));
dash.draw('r-g5', ujResult('gold_g5_fact', ['fact_rows'], ['fact_rows']));
dash.draw('r-g6', ujResult('gold_g6_obt', ['obt_rows'], ['obt_rows']));
dash.draw('r-g7', ujResult('gold_g7_marts', ['view', 'rows'], ['rows']));
dash.draw('r-g8', (tbody) => {
  const src = dash.data('gold_g8_tests');
  tbody.replaceChildren();
  if (src.status !== 'ok') { if (src.status !== 'loading') tbody.classList.remove('dash-skeleton'); return; }
  tbody.classList.remove('dash-skeleton');
  for (const r of src.data) {
    const tr = tbody.insertRow();
    tr.insertCell().textContent = r.test;
    const td = tr.insertCell(); td.className = 'n';
    const ok = +r.failures === 0;
    td.textContent = (ok ? '✓ ' : '✗ ') + (+r.failures).toLocaleString('en-US');
    td.style.color = ok ? 'var(--green)' : 'var(--red)';
  }
});
dash.draw('p42', ujResult('profiling_fuels', ['key', 'rows', 'stations'], ['rows', 'stations']));
