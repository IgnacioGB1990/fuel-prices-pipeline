
// Unpivot in JS: the same as jsonb_each in Postgres, keeping the original JSON field names
dash.calc('paso1_unpivot', {
  inputs: ['estacion_ejemplo'],
  title: 'Bronze · precios unpivot',
  description: 'One row per station and fuel, with the original field names (same as jsonb_each).',
  fn: (estaciones) => estaciones.flatMap((estacion) => {
    const precios = typeof estacion.precios === 'string' ? JSON.parse(estacion.precios) : (estacion.precios || {});
    return Object.entries(precios).map(([key, value]) => ({
      id: estacion.id,
      lat: estacion.lat,
      lon: estacion.lon,
      rotulo: estacion.rotulo,
      horario: estacion.horario,
      key: key,
      hora: value.hora,
      fecha: value.fecha,
      precio: value.precio,
      operador: estacion.operador,
      direccion: estacion.direccion,
      localidad: estacion.localidad,
      municipio: estacion.municipio,
      provincia: estacion.provincia,
      cod_postal: estacion.cod_postal,
      scraped_at: estacion.scraped_at
    }));
  }).sort((a, b) => a.key.localeCompare(b.key))
});
