import PlaceSearch from './PlaceSearch.jsx';
import { fmtKm } from './geoUtils.js';
import { fmtPrice } from './mapUtils.js';

// What a driver understands: product first, then normal (cheaper) or premium (dearer)
export const PRODUCTS = [
  { key: 'gasolina', label: 'Gasolina' },
  { key: 'diesel', label: 'Diésel' },
  { key: 'adblue', label: 'AdBlue' },
];

export const GRADES = {
  gasolina: [
    { key: 'normal', label: 'Normal', detail: 'Gasolina 95', fuel: 'gasolina_95_e5' },
    { key: 'premium', label: 'Premium', detail: 'Gasolina 98', fuel: 'gasolina_98_e5' },
  ],
  diesel: [
    { key: 'normal', label: 'Normal', detail: 'Gasóleo A', fuel: 'gasoleo_a' },
    { key: 'premium', label: 'Premium', detail: 'Gasóleo Premium', fuel: 'gasoleo_premium' },
  ],
};

export function fuelFor(product, grade) {
  return product === 'adblue' ? 'adblue' : GRADES[product].find((g) => g.key === grade).fuel;
}

// Left-hand panel: who you are, fuel, where you are, how far you would drive, where you are going
export default function Filters({
  userType, setUserType,
  product, setProduct, grade, setGrade, fuelMedians,
  places, origin, onLocate, locating, locateError, setOrigin,
  radiusKm, setRadiusKm,
  destination, setDestination, detourKm, setDetourKm,
  hideStale, setHideStale,
  brandGroup, setBrandGroup, groupCounts,
}) {
  return (
    <aside className="filters" aria-label="Filtros">
      <fieldset className="first">
        <legend>¿Quién eres?</legend>
        <div className="segmented two">
          {[['particular', 'Particular'], ['empresa', 'Empresa']].map(([key, label]) => (
            <label key={key} className={userType === key ? 'on' : ''}>
              <input type="radio" name="userType" checked={userType === key} onChange={() => setUserType(key)} />
              <span>{label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {userType === 'empresa' ? (
        <p className="hint soon">La vista para empresas (flotas, consumo y costes por vehículo) llegará más adelante.</p>
      ) : (
        <>
          <fieldset>
            <legend><span><span className="step">1</span>Tu ubicación</span></legend>
            <button className="primary" onClick={onLocate} disabled={locating}>
              {locating ? 'Buscando tu ubicación…' : origin?.source === 'gps' ? '↻ Actualizar mi ubicación' : '◎ Usar mi ubicación'}
            </button>
            {locateError && <small className="hint error">{locateError}</small>}
            <div className="or"><span>o busca una calle o municipio</span></div>
            <PlaceSearch places={places} placeholder="Ej. Calle Uría 10, Oviedo" onSelect={(p) => setOrigin({ ...p, label: p.name, source: 'search' })} />
            {origin && (
              <div className="chosen">
                <span className="dot origin" />
                <span><b>{origin.label}</b>{origin.source === 'gps' && <small> · ubicación actual</small>}</span>
              </div>
            )}
          </fieldset>

          <fieldset>
            <legend><span><span className="step">2</span>¿Qué repostas?</span></legend>
            <div className="segmented three">
              {PRODUCTS.map((p) => (
                <label key={p.key} className={product === p.key ? 'on' : ''}>
                  <input type="radio" name="product" checked={product === p.key} onChange={() => setProduct(p.key)} />
                  <span>{p.label}</span>
                </label>
              ))}
            </div>

            {product !== 'adblue' && (
              <div className="grades">
                {GRADES[product].map((g) => {
                  const m = fuelMedians[g.fuel];
                  const base = fuelMedians[GRADES[product][0].fuel];
                  const extra = g.key === 'premium' && m != null && base != null ? m - base : null;
                  return (
                    <label key={g.key} className={`grade ${grade === g.key ? 'on' : ''}`}>
                      <input type="radio" name="grade" checked={grade === g.key} onChange={() => setGrade(g.key)} />
                      <span className="grade-top">
                        <b>{g.label}</b>
                        <span className={`tier ${g.key}`} aria-label={g.key === 'premium' ? 'más caro' : 'más barato'}>
                          {g.key === 'premium' ? '€€' : '€'}
                        </span>
                      </span>
                      <small>{g.detail}</small>
                      <span className="grade-price">
                        {fmtPrice(m)}
                        {extra != null && <em> +{(extra * 100).toFixed(0)} cts/L</em>}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
            {product === 'adblue' && !fuelMedians.adblue && (
              <small className="hint error">Aún no hay precios de AdBlue: vuelve a ejecutar scripts/export_gold.py.</small>
            )}
            <small className="hint">Precio mediano en España.</small>
          </fieldset>

          <fieldset disabled={!origin || !!destination}>
            <legend>
              <span><span className="step">3</span> Radio de búsqueda</span>
              <b className="value">{fmtKm(radiusKm)}</b>
            </legend>
            <input type="range" className="slider" min="1" max="50" step="1" value={radiusKm}
              onChange={(e) => setRadiusKm(Number(e.target.value))} aria-label="Radio en km" />
            <div className="slider-ends"><span>1 km</span><span>50 km</span></div>
            {destination && <small className="hint">Con destino se buscan gasolineras a lo largo de la ruta.</small>}
          </fieldset>

          <fieldset disabled={!origin}>
            <legend><span><span className="step">4</span> ¿A dónde vas? <small className="optional">opcional</small></span></legend>
            {destination ? (
              <div className="chosen">
                <span className="dot destination" />
                <span><b>{destination.name}</b> <small>{destination.province}</small></span>
                <button className="link small" onClick={() => setDestination(null)}>Quitar</button>
              </div>
            ) : (
              <PlaceSearch places={places} placeholder="Ej. Madrid o una dirección" onSelect={setDestination} disabled={!origin} />
            )}
            {destination && (
              <>
                <div className="legend-row">
                  <span>Desvío máximo de la ruta</span>
                  <b className="value">{fmtKm(detourKm)}</b>
                </div>
                <input type="range" className="slider" min="0.5" max="10" step="0.5" value={detourKm}
                  onChange={(e) => setDetourKm(Number(e.target.value))} aria-label="Desvío máximo en km" />
                <div className="slider-ends"><span>0,5 km</span><span>10 km</span></div>
              </>
            )}
          </fieldset>

          <fieldset>
            <legend>Grupo de la marca</legend>
            <div className="segmented three group-filter">
              {[['all', 'Todas'], ['repsol', 'Grupo Repsol'], ['moeve', 'Grupo Moeve']].map(([key, label]) => (
                <label key={key} className={brandGroup === key ? 'on' : ''}>
                  <input type="radio" name="brandGroup" checked={brandGroup === key} onChange={() => setBrandGroup(key)} />
                  <span>{label}</span>
                  <small>{(groupCounts?.[key] ?? 0).toLocaleString('es-ES')}</small>
                </label>
              ))}
            </div>
            <small className="hint">Repsol incluye Campsa y Petronor; Moeve incluye las Cepsa. El rótulo se muestra tal cual.</small>
          </fieldset>

          <fieldset>
            <legend>Calidad del dato</legend>
            <label className="toggle">
              <input type="checkbox" checked={hideStale} onChange={(e) => setHideStale(e.target.checked)} />
              <span>Ocultar precios sin actualizar en más de 7 días</span>
            </label>
          </fieldset>
        </>
      )}
    </aside>
  );
}
