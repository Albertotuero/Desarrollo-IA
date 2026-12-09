import { useEffect, useRef, useState, type ReactNode } from 'react';
import { formatEUR, formatEUR0, formatPct } from '../lib/format';
import { Icon } from './Icon';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Cuenta hasta el valor con ease-out (600 ms). Sin animación si el usuario lo pide. */
export function useCountUp(value: number, duration = 600) {
  const [shown, setShown] = useState(reduced() ? value : 0);
  const from = useRef(shown);
  useEffect(() => {
    if (reduced()) {
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      const e = 1 - Math.pow(1 - p, 3);
      const v = a + (value - a) * e;
      setShown(v);
      from.current = v;
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  return shown;
}

export function AnimatedMoney({ value, decimals = true, className }: { value: number; decimals?: boolean; className?: string }) {
  const v = useCountUp(value);
  return (
    <span className={`num ${className ?? ''}`} aria-label={formatEUR(value)}>
      {decimals ? formatEUR(v) : formatEUR0(v)}
    </span>
  );
}

/** Variación con flecha y signo (no depende solo del color). `goodWhenUp` invierte el color para gastos. */
export function Delta({ value, goodWhenUp = true, points = false }: { value: number | null; goodWhenUp?: boolean; points?: boolean }) {
  if (value === null || !Number.isFinite(value)) return <span className="delta muted">—</span>;
  if (Math.abs(value) < 0.005) return <span className="delta muted">{points ? '0 pp' : '0 %'}</span>;
  const up = value > 0;
  const good = up === goodWhenUp;
  const text = points
    ? `${up ? '+' : '−'}${Math.abs(value * 100).toFixed(1).replace('.', ',')} pp`
    : `${up ? '+' : '−'}${formatPct(Math.abs(value))}`;
  return (
    <span className={`delta ${Math.abs(value) < 0.005 ? 'muted' : good ? 'pos' : 'neg'}`}>
      <Icon name={up ? 'arrow-up-right' : 'arrow-down-right'} size={14} />
      {text}
    </span>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <>
      <div className="overlay" onClick={onClose} />
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="sheet-grip" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <Icon name="x" />
          </button>
        </div>
        {children}
      </div>
    </>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: Array<{ value: T; label: string }>; onChange: (v: T) => void; label: string }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title, text, children }: { title: string; text: string; children?: ReactNode }) {
  return (
    <div className="card empty fade-in">
      <h2>{title}</h2>
      <p>{text}</p>
      <div className="row" style={{ justifyContent: 'center', flexWrap: 'wrap' }}>
        {children}
      </div>
    </div>
  );
}

export function Skeleton({ h = 16, w = '100%' }: { h?: number; w?: number | string }) {
  return <div className="skeleton" style={{ height: h, width: w }} />;
}

export function Progress({ value, label }: { value: number; label: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <div className="progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}
