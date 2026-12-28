import { useEffect, useMemo, useRef, useState } from 'react';
import { searchPlaces } from './geoUtils.js';
import { searchAddresses, resolvePlace } from './geocoder.js';

const LOCAL_LIMIT = 4;
const DEBOUNCE_MS = 250;

// Search box: municipalities first (offline, instant), then streets and addresses from CartoCiudad
export default function PlaceSearch({ places, placeholder, onSelect, disabled }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [remote, setRemote] = useState([]);
  const [loading, setLoading] = useState(false);
  const [remoteError, setRemoteError] = useState(false);
  const [resolving, setResolving] = useState(false);
  const abortRef = useRef(null);

  const local = useMemo(
    () => (places ? searchPlaces(places, query, LOCAL_LIMIT).map((p) => ({ ...p, kind: 'Municipio' })) : []),
    [places, query]
  );

  // Ask CartoCiudad a moment after the user stops typing; cancel the previous question
  useEffect(() => {
    setRemote([]);
    setRemoteError(false);
    if (query.trim().length < 3) { setLoading(false); return undefined; }
    setLoading(true);
    const timer = setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      searchAddresses(query, controller.signal)
        .then((r) => { setRemote(r); setLoading(false); })
        .catch((e) => { if (e.name !== 'AbortError') { setRemoteError(true); setLoading(false); } });
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  const results = useMemo(() => {
    const localNames = new Set(local.map((p) => `${p.name}|${p.province}`.toLowerCase()));
    return [...local, ...remote.filter((p) => !localNames.has(`${p.name}|${p.province}`.toLowerCase()))];
  }, [local, remote]);

  const choose = async (p) => {
    setOpen(false);
    if (p.source !== 'cartociudad') { onSelect(p); setQuery(''); return; }
    setResolving(true);
    try {
      const resolved = await resolvePlace(p);
      onSelect(resolved);
      setQuery('');
    } catch {
      setRemoteError(true);
      setOpen(true);
    } finally {
      setResolving(false);
    }
  };

  return (
    <div className="place-search">
      <input
        type="search"
        value={query}
        placeholder={places ? placeholder : 'Cargando municipios…'}
        disabled={disabled || !places || resolving}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (!results.length) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
          if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          if (e.key === 'Enter') { e.preventDefault(); choose(results[active]); }
        }}
        aria-autocomplete="list"
      />
      {resolving && <small className="hint">Buscando la dirección…</small>}
      {open && query.trim().length >= 2 && (results.length > 0 || loading || remoteError) && (
        <ul className="suggestions" role="listbox">
          {results.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === active}>
              <button type="button" className={i === active ? 'on' : ''} onMouseDown={() => choose(p)}>
                <span className={`kind ${p.kind === 'Municipio' ? 'muni' : ''}`}>{p.kind}</span>
                <span className="sugg-text"><b>{p.name}</b> <small>{p.province}</small></span>
              </button>
            </li>
          ))}
          {loading && <li className="sugg-status">Buscando calles y direcciones…</li>}
          {remoteError && !loading && <li className="sugg-status">No se pudo consultar el buscador de calles. Prueba con el municipio.</li>}
          {!loading && !remoteError && !results.length && <li className="sugg-status">Sin resultados.</li>}
        </ul>
      )}
    </div>
  );
}
