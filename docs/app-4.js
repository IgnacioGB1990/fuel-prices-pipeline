
// S4 targets: silver counts against the bronze profiling figures
dash.calc('silver_s4_targets', {
  inputs: ['silver_s4_check', 'profiling_overview'],
  title: 'S4 checks against bronze',
  description: 'Silver rows, days and stations compared with the bronze profiling (4.1); outlier and stale shares of all rows.',
  fn: (silverCheck, bronzeOverview) => {
    const s = silverCheck[0] || {};
    const b = bronzeOverview[0] || {};
    const fmt = (v) => (+v).toLocaleString('en-US');
    const pct = (v) => (+s.rows ? (+v / +s.rows * 100).toFixed(1) + '% of rows' : '');
    return [
      {check: 'rows', expected: fmt(b.total_rows) + ' (bronze)', got: fmt(s.rows), status: +s.rows === +b.total_rows ? 'ok' : 'check'},
      {check: 'days', expected: fmt(b.files) + ' files', got: fmt(s.days), status: +s.days === +b.files ? 'ok' : 'check'},
      {check: 'stations', expected: fmt(b.stations), got: fmt(s.stations), status: +s.stations === +b.stations ? 'ok' : 'check'},
      {check: 'outliers', expected: 'flag only', got: fmt(s.outliers) + ' · ' + pct(s.outliers), status: 'flag'},
      {check: 'stale', expected: 'flag only', got: fmt(s.stale) + ' · ' + pct(s.stale), status: 'flag'}
    ];
  }
});
