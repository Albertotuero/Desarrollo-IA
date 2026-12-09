import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from './store';
import { navigate, type Route } from './router';
import { Icon } from '../ui/Icon';
import { normalizeForMatch } from '../lib/normalize';
import { formatSigned, formatDayMonth } from '../lib/format';

const SCREENS: Array<{ route: Route; label: string; icon: string }> = [
  { route: 'inicio', label: 'Inicio', icon: 'house' },
  { route: 'movimientos', label: 'Movimientos', icon: 'list' },
  { route: 'importar', label: 'Importar CSV', icon: 'upload' },
  { route: 'analisis', label: 'Análisis', icon: 'chart-pie' },
  { route: 'prestamos', label: 'Préstamos', icon: 'landmark' },
  { route: 'formacion', label: 'Formación', icon: 'graduation-cap' },
  { route: 'ajustes', label: 'Ajustes', icon: 'settings' },
];

export const openPalette = () => window.dispatchEvent(new Event('open-palette'));

/** ⌘K / Ctrl+K: navegar y buscar movimientos. */
export function CommandPalette() {
  const { state } = useStore();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === 'Escape') setOpen(false);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('open-palette', onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('open-palette', onOpen);
    };
  }, []);

  useEffect(() => {
    if (open) {
      setQ('');
      setSel(0);
      setTimeout(() => input.current?.focus(), 0);
    }
  }, [open]);

  const results = useMemo(() => {
    const n = normalizeForMatch(q);
    const screens = SCREENS.filter((s) => !n || normalizeForMatch(s.label).includes(n)).map((s) => ({ kind: 'screen' as const, ...s }));
    const txs = n && state
      ? state.transactions
          .filter((t) => normalizeForMatch(`${t.merchant} ${t.descriptionRaw}`).includes(n))
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 6)
          .map((t) => ({ kind: 'tx' as const, t }))
      : [];
    const all = n ? [...screens, ...txs, { kind: 'search' as const }] : screens;
    return all;
  }, [q, state]);

  if (!open) return null;

  const go = (i: number) => {
    const r = results[i];
    if (!r) return;
    if (r.kind === 'screen') navigate(r.route);
    else if (r.kind === 'tx') navigate('movimientos', { q: r.t.merchant || r.t.descriptionRaw });
    else navigate('movimientos', { q });
    setOpen(false);
  };

  return (
    <>
      <div className="overlay" onClick={() => setOpen(false)} />
      <div className="palette" role="dialog" aria-modal="true" aria-label="Buscar y navegar">
        <div className="search" style={{ margin: 0 }}>
          <Icon name="search" size={18} className="muted" />
          <input
            ref={input}
            className="input"
            placeholder="Ir a… o buscar un movimiento"
            value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              if (e.key === 'Enter') go(sel);
            }}
            aria-activedescendant={`pal-${sel}`}
            aria-controls="pal-list"
          />
        </div>
        <ul className="palette-list" id="pal-list" role="listbox">
          {results.map((r, i) => (
            <li key={i} id={`pal-${i}`} role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => go(i)}>
              {r.kind === 'screen' && (<><Icon name={r.icon} size={18} /> <span>{r.label}</span></>)}
              {r.kind === 'tx' && (<><span className="muted num" style={{ width: 56 }}>{formatDayMonth(r.t.date)}</span><span className="ellipsis" style={{ flex: 1 }}>{r.t.merchant || r.t.descriptionRaw}</span><span className="num">{formatSigned(r.t.amount)}</span></>)}
              {r.kind === 'search' && (<><Icon name="search" size={18} /> <span>Buscar «{q}» en Movimientos</span></>)}
            </li>
          ))}
        </ul>
        <div className="palette-foot muted">↑↓ para moverte · Enter para abrir · Esc para cerrar</div>
      </div>
    </>
  );
}
