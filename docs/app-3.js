
dash.calc('outlier_share', {
  inputs: ['profiling_outliers_per_fuel'],
  title: 'Share of outliers per fuel',
  description: 'Rows more than 25% away from the fuel median, as a percentage of all rows of that fuel.',
  fn: (perFuel) => perFuel.map((r) => ({
    key: r.key,
    outliers_25pct: +r.outliers_25pct,
    rows: +r.rows,
    pct_outliers: +r.rows ? Math.round(+r.outliers_25pct / +r.rows * 10000) / 100 : 0
  }))
});
