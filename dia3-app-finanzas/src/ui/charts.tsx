import { useEffect, useRef, useState } from 'react';
import type { MonthSummary } from '../lib/finance';
import { formatEUR, formatEUR0, formatMonthShort, formatMonthLong, formatPct } from '../lib/format';
import type { CategoryBreakdownRow } from '../lib/finance';

/** Ingresos vs gastos por mes: barras finas, sin rejilla, detalle al tocar/pasar. */
export function FlowChart({ data, selected, onSelect }: { data: MonthSummary[]; selected: string; onSelect?: (m: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const H = 200;
  const top = 8;
  const bottom = 24;
  const max = Math.max(1, ...data.flatMap((d) => [d.income, d.expenses]));
  const slot = w / Math.max(1, data.length);
  const bw = Math.max(6, Math.min(18, slot / 5));
  const y = (v: number) => top + (H - top - bottom) * (1 - v / max);
  const active = hover ?? data.findIndex((d) => d.month === selected);
  const a = data[active] ?? data[data.length - 1];

  return (
    <div>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 8 }}>
        <div className="legend">
          <span><i style={{ background: 'var(--accent)' }} />Ingresos</span>
          <span><i style={{ background: 'var(--text-2)' }} />Gastos</span>
        </div>
        {a && (
          <div className="num" style={{ fontSize: 13 }}>
            <strong>{formatMonthLong(a.month)}</strong>
            <span className="muted"> · +{formatEUR0(a.income)} · −{formatEUR0(a.expenses)} · </span>
            <span className={a.net >= 0 ? 'pos' : 'neg'}>{a.net >= 0 ? '+' : '−'}{formatEUR0(Math.abs(a.net))}</span>
          </div>
        )}
      </div>
      <div className="flow" ref={box} onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${w} ${H}`} role="img" aria-label="Ingresos y gastos de los últimos meses">
          <line x1={0} x2={w} y1={H - bottom} y2={H - bottom} stroke="var(--border-strong)" />
          {data.map((d, i) => {
            const cx = slot * i + slot / 2;
            const on = i === active;
            return (
              <g key={d.month} style={{ cursor: onSelect ? 'pointer' : 'default' }} onMouseEnter={() => setHover(i)} onClick={() => onSelect?.(d.month)}>
                <rect x={slot * i} y={0} width={slot} height={H} fill={on ? 'var(--fill)' : 'transparent'} rx={8} />
                <rect className="bar" x={cx - bw - 2} y={y(d.income)} width={bw} height={Math.max(0, H - bottom - y(d.income))} rx={bw / 2} fill="var(--accent)" opacity={on ? 1 : 0.75} />
                <rect className="bar" x={cx + 2} y={y(d.expenses)} width={bw} height={Math.max(0, H - bottom - y(d.expenses))} rx={bw / 2} fill="var(--text-2)" opacity={on ? 1 : 0.6} />
                <text x={cx} y={H - 6} textAnchor="middle" fontSize={12} fill={on ? 'var(--text)' : 'var(--text-2)'} fontWeight={on ? 600 : 400}>
                  {formatMonthShort(d.month)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <table className="sr-only">
        <caption>Ingresos y gastos por mes</caption>
        <tbody>
          {data.map((d) => (
            <tr key={d.month}><th>{formatMonthLong(d.month)}</th><td>Ingresos {formatEUR(d.income)}</td><td>Gastos {formatEUR(d.expenses)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Top de categorías como barras horizontales con color, importe y %. */
export function TopCategories({ rows }: { rows: CategoryBreakdownRow[] }) {
  if (!rows.length) return <p className="muted" style={{ margin: 0 }}>Sin gastos este mes.</p>;
  const max = rows[0].amount;
  return (
    <ul className="list">
      {rows.map((r) => (
        <li key={r.category?.id ?? 'none'} style={{ padding: '8px 0' }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <span className="ellipsis">{r.category?.name ?? 'Sin categoría'}</span>
            <span className="num" style={{ flex: 'none' }}>
              {formatEUR0(r.amount)} <span className="muted">· {formatPct(r.share)}</span>
            </span>
          </div>
          <div className="hbar">
            <span style={{ width: `${(r.amount / max) * 100}%`, background: r.category?.color ?? 'var(--text-2)' }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
