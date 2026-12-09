import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useFinance } from '../app/store';
import { Shell } from '../app/Shell';
import { categoryBreakdown, firstDataMonth, savingsStats, whereYouSaved, type CategoryBreakdownRow } from '../lib/finance';
import { fixedAndSubscriptions, payrollList } from '../lib/settings';
import { monthOf } from '../lib/dates';
import { formatEUR, formatEUR0, formatPct, formatDayMonth, formatMonthShort, formatMonthLong, round2 } from '../lib/format';
import { parseAmount } from '../lib/csv';
import { uid } from '../lib/pipeline';
import type { Transaction } from '../lib/types';
import { Delta, Empty, Segmented, Sheet } from '../ui/components';
import { MonthNav, defaultMonth } from '../ui/MonthNav';
import { Icon } from '../ui/Icon';
import { href } from '../app/router';

type Tab = 'gastos' | 'ingresos' | 'ahorro';

export function Analisis() {
  const { state, today } = useFinance();
  const [tab, setTab] = useState<Tab>('gastos');
  const dates = useMemo(() => state.transactions.map((t) => t.date), [state.transactions]);
  const [month, setMonth] = useState(() => defaultMonth(dates, today));
  const first = firstDataMonth(state.transactions) ?? monthOf(today);

  if (!state.transactions.length) {
    return (
      <Shell route="analisis" title="Análisis">
        <Empty title="Sin datos que analizar" text="Importa el CSV de tu banco o prueba con los datos de ejemplo.">
          <a className="btn btn-primary" href={href('importar')}><Icon name="upload" size={18} /> Importar CSV</a>
        </Empty>
      </Shell>
    );
  }

  return (
    <Shell route="analisis" title="Análisis" actions={tab !== 'ingresos' ? <span className="desktop-only"><MonthNav month={month} min={first} max={monthOf(today)} onChange={setMonth} /></span> : undefined}>
      <div className="row" style={{ marginBottom: 16, flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <Segmented<Tab> label="Sección" value={tab} onChange={setTab} options={[{ value: 'gastos', label: 'Gastos' }, { value: 'ingresos', label: 'Ingresos y nóminas' }, { value: 'ahorro', label: 'Ahorro' }]} />
        {tab !== 'ingresos' && <span className="mobile-only"><MonthNav month={month} min={first} max={monthOf(today)} onChange={setMonth} /></span>}
      </div>
      {tab === 'gastos' && <Gastos month={month} />}
      {tab === 'ingresos' && <Ingresos />}
      {tab === 'ahorro' && <Ahorro month={month} />}
    </Shell>
  );
}

// ---------- Gastos ----------

function Gastos({ month }: { month: string }) {
  const { state, today } = useFinance();
  const [scope, setScope] = useState<'all' | 'fixed' | 'variable'>('all');
  const rows = useMemo(() => categoryBreakdown(state, month, scope === 'all' ? {} : { fixed: scope === 'fixed' }), [state, month, scope]);
  const total = rows.reduce((a, r) => a + r.amount, 0);
  const fixed = useMemo(() => fixedAndSubscriptions(state), [state]);
  // El mes en curso aún no ha terminado: compararlo con meses completos engaña.
  const partial = month === monthOf(today);

  return (
    <div className="grid-12">
      <section className="card span-6 fade-in" aria-labelledby="g-cat">
        <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', marginBottom: 12 }}>
          <h2 className="section-title" id="g-cat" style={{ margin: 0 }}>Por categoría</h2>
          <Segmented label="Tipo de gasto" value={scope} onChange={setScope} options={[{ value: 'all', label: 'Todos' }, { value: 'fixed', label: 'Fijos' }, { value: 'variable', label: 'Variables' }]} />
        </div>
        {rows.length ? (
          <>
            <Donut rows={rows} total={total} />
            <ul className="list" style={{ marginTop: 12 }}>
              {rows.map((r) => (
                <li key={r.category?.id ?? 'none'} className="list-row">
                  <span className="dot" style={{ background: r.category?.color ?? 'var(--text-2)' }} />
                  <span style={{ flex: 1, minWidth: 0 }} className="ellipsis">{r.category?.name ?? 'Sin categoría'}</span>
                  <span className="muted num hide-sm" style={{ fontSize: 13 }}>{formatPct(r.share)}</span>
                  <span className="num" style={{ width: 80, textAlign: 'right', flex: 'none' }}>{formatEUR0(r.amount)}</span>
                  {!partial && <span style={{ width: 68, textAlign: 'right', flex: 'none' }}><Delta value={r.vsAvg} goodWhenUp={false} /></span>}
                </li>
              ))}
            </ul>
            <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>
              {partial ? 'Mes en curso: la comparación con tu media aparece cuando termine.' : 'Variación frente a la media de los 3 meses anteriores.'}
            </p>
          </>
        ) : (
          <p className="muted">Sin gastos {scope === 'fixed' ? 'fijos ' : scope === 'variable' ? 'variables ' : ''}en {formatMonthLong(month)}.</p>
        )}
      </section>

      <section className="card span-6 fade-in" aria-labelledby="g-fix">
        <h2 className="section-title" id="g-fix">Gastos fijos y suscripciones</h2>
        {fixed.subscriptionsCount > 0 && (
          <p className="callout">Tus suscripciones te cuestan <strong className="num">{formatEUR0(fixed.subscriptionsAnnual)}</strong> al año.</p>
        )}
        {fixed.items.length ? (
          <ul className="list">
            {fixed.items.map((c) => (
              <li key={c.key} className="list-row">
                <span className="icon-circle" style={{ background: c.category ? `color-mix(in srgb, ${c.category.color} 16%, transparent)` : 'var(--fill)', color: c.category?.color }}>
                  <Icon name={c.category?.icon ?? 'repeat'} size={16} />
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span className="ellipsis" style={{ display: 'block' }}>{c.merchant}</span>
                  <span className="muted" style={{ fontSize: 13 }}>
                    Próximo: {formatDayMonth(c.nextDate < today ? today : c.nextDate)}
                    {c.previousAmount !== null && Math.abs(c.lastAmount) > Math.abs(c.previousAmount) + 0.005 && <span className="neg"> · ha subido</span>}
                  </span>
                </span>
                <span className="num">{formatEUR(Math.abs(c.lastAmount))}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Se detectan cuando un mismo cargo se repite al menos 3 meses seguidos.</p>
        )}
      </section>
    </div>
  );
}

function Donut({ rows, total }: { rows: CategoryBreakdownRow[]; total: number }) {
  const size = 180;
  const r = 74;
  const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="donut">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={rows.map((x) => `${x.category?.name ?? 'Sin categoría'} ${formatPct(x.share)}`).join(', ')}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--fill)" strokeWidth={14} />
        {rows.map((x) => {
          const len = x.share * c;
          const gap = rows.length > 1 ? Math.min(3, len / 2) : 0;
          const el = (
            <circle key={x.category?.id ?? 'none'} className="donut-seg" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={x.category?.color ?? 'var(--text-2)'} strokeWidth={14}
              strokeDasharray={`${Math.max(0, len - gap)} ${c}`} strokeDashoffset={-acc} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
          );
          acc += len;
          return el;
        })}
      </svg>
      <div className="donut-center">
        <span className="muted" style={{ fontSize: 12 }}>Total</span>
        <strong className="num" style={{ fontSize: 20 }}>{formatEUR0(total)}</strong>
      </div>
    </div>
  );
}

// ---------- Ingresos y nóminas ----------

function Ingresos() {
  const { state } = useFinance();
  const p = useMemo(() => payrollList(state), [state]);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = p.items.find((i) => i.tx.id === openId) ?? null;

  if (!p.items.length) {
    return <div className="card empty"><h2>Sin nóminas detectadas</h2><p>Se detectan por el concepto (NÓMINA, PAYROLL) o por un ingreso mensual del mismo pagador. También puedes asignar la categoría Nómina a mano en Movimientos.</p></div>;
  }

  return (
    <div className="grid-12">
      <section className="card card-hero span-12 fade-in">
        <div className="metrics">
          <div><div className="metric-label">Último neto</div><div className="big-number num">{formatEUR(p.lastNet ?? 0)}</div><Delta value={p.variation} /></div>
          <div><div className="metric-label">Media 12 meses</div><div className="big-number num">{formatEUR(p.avg12 ?? 0)}</div><span className="muted" style={{ fontSize: 13 }}>sin pagas extra</span></div>
          <div><div className="metric-label">Pagas extra</div><div className="big-number num">{p.extraIds.size}</div><span className="muted" style={{ fontSize: 13 }}>detectadas</span></div>
          <div><div className="metric-label">Total cobrado</div><div className="big-number num">{formatEUR0(p.items.reduce((a, i) => a + i.tx.amount, 0))}</div><span className="muted" style={{ fontSize: 13 }}>{p.items.length} ingresos</span></div>
        </div>
      </section>
      <section className="card span-8 fade-in" aria-labelledby="n-ev">
        <h2 className="section-title" id="n-ev">Evolución</h2>
        <PayrollLine items={p.items} />
      </section>
      <section className="card span-4 fade-in" aria-labelledby="n-list">
        <h2 className="section-title" id="n-list">Nóminas</h2>
        <ul className="list">
          {[...p.items].reverse().map((i) => (
            <li key={i.tx.id}>
              <button className="tx-row" style={{ padding: '8px 0' }} onClick={() => setOpenId(i.tx.id)}>
                <span className="tx-main">
                  <span className="tx-title">{formatMonthLong(i.tx.date.slice(0, 7))}{i.extra && <span className="pre-tag">paga extra</span>}</span>
                  <span className="tx-sub">{i.slip?.gross ? `Bruto ${formatEUR0(i.slip.gross)}` : 'Añadir bruto, IRPF y SS'}</span>
                </span>
                <span className="num tx-amount pos">{formatEUR(i.tx.amount)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {open && <PayslipSheet tx={open.tx} extra={open.extra} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function PayrollLine({ items }: { items: Array<{ tx: Transaction; extra: boolean }> }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(600);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 200, top = 16, bottom = 28, pad = 16;
  const pts = items.map((i) => i.tx);
  const max = Math.max(...pts.map((t) => t.amount)) * 1.08;
  const min = Math.min(...pts.map((t) => t.amount)) * 0.85;
  const x = (k: number) => pad + (pts.length === 1 ? (w - 2 * pad) / 2 : (k * (w - 2 * pad)) / (pts.length - 1));
  const y = (v: number) => top + (H - top - bottom) * (1 - (v - min) / Math.max(1, max - min));
  const regular = items.map((i, k) => ({ ...i, k })).filter((i) => !i.extra);
  const path = regular.map((i, n) => `${n ? 'L' : 'M'}${x(i.k).toFixed(1)},${y(i.tx.amount).toFixed(1)}`).join(' ');
  return (
    <div className="flow" ref={box}>
      <svg viewBox={`0 0 ${w} ${H}`} role="img" aria-label={items.map((i) => `${formatMonthShort(i.tx.date.slice(0, 7))} ${formatEUR(i.tx.amount)}${i.extra ? ' (extra)' : ''}`).join(', ')}>
        <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" className="line-draw" />
        {items.map((i, k) => (
          <g key={i.tx.id}>
            <circle cx={x(k)} cy={y(i.tx.amount)} r={i.extra ? 6 : 3.5} fill={i.extra ? 'var(--card)' : 'var(--accent)'} stroke="var(--accent)" strokeWidth={2} />
            {i.extra && <text x={x(k)} y={y(i.tx.amount) - 12} textAnchor="middle" fontSize={11} fill="var(--text-2)">extra</text>}
            {(k === items.length - 1 || items.length <= 12) && !i.extra && (
              <text x={x(k)} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--text-2)">{formatMonthShort(i.tx.date.slice(0, 7))}</text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}

function PayslipSheet({ tx, extra, onClose }: { tx: Transaction; extra: boolean; onClose: () => void }) {
  const { state, update, toast } = useFinance();
  const slip = state.payslips.find((p) => p.transactionId === tx.id);
  const es = (n: number | null | undefined) => (n == null ? '' : String(n).replace('.', ','));
  const [f, setF] = useState({ gross: es(slip?.gross), irpf: es(slip?.irpf), ss: es(slip?.socialSecurity) });
  const g = parseAmount(f.gross), irpf = parseAmount(f.irpf), ss = parseAmount(f.ss);
  return (
    <Sheet open onClose={onClose} title={`Nómina de ${formatMonthLong(tx.date.slice(0, 7))}`}>
      <div className="big-number pos num">{formatEUR(tx.amount)} <span className="muted" style={{ fontSize: 15, fontWeight: 400 }}>neto{extra ? ' · paga extra' : ''}</span></div>
      <p className="muted" style={{ fontSize: 14 }}>Opcional: copia los datos de tu nómina para ver tu retención real.</p>
      <div className="row">
        <div className="field grow"><label className="label" htmlFor="pg">Bruto (€)</label><input id="pg" className="input num" inputMode="decimal" value={f.gross} onChange={(e) => setF({ ...f, gross: e.target.value })} /></div>
        <div className="field grow"><label className="label" htmlFor="pi">IRPF (€)</label><input id="pi" className="input num" inputMode="decimal" value={f.irpf} onChange={(e) => setF({ ...f, irpf: e.target.value })} /></div>
        <div className="field grow"><label className="label" htmlFor="ps">Seg. Social (€)</label><input id="ps" className="input num" inputMode="decimal" value={f.ss} onChange={(e) => setF({ ...f, ss: e.target.value })} /></div>
      </div>
      {g && irpf !== null && <p className="callout">Retención de IRPF: <strong className="num">{formatPct(irpf / g)}</strong>{ss !== null && <> · Seguridad Social: <strong className="num">{formatPct(ss / g)}</strong></>}</p>}
      <button className="btn btn-primary btn-block" onClick={() => {
        update((s) => {
          const data = { gross: g, irpf, socialSecurity: ss, isExtra: extra };
          const ex = s.payslips.find((p) => p.transactionId === tx.id);
          if (ex) Object.assign(ex, data);
          else s.payslips.push({ id: uid(), transactionId: tx.id, ...data });
        });
        toast('Nómina guardada.');
        onClose();
      }}>Guardar</button>
    </Sheet>
  );
}

// ---------- Ahorro ----------

function Ahorro({ month }: { month: string }) {
  const { state, today } = useFinance();
  const stats = useMemo(() => savingsStats(state, month, 12), [state, month]);
  const saved = useMemo(() => whereYouSaved(state, month), [state, month]);
  const cur = stats.series.find((s) => s.month === month);
  const max = Math.max(1, ...stats.series.map((s) => Math.abs(s.net)));
  const rates = stats.series.filter((s) => s.rate !== null);
  const avgRate = rates.length ? rates.reduce((a, s) => a + s.rate!, 0) / rates.length : null;

  return (
    <div className="grid-12">
      <section className="card card-hero span-12 fade-in">
        <div className="metrics">
          <div><div className="metric-label">Ahorro neto de {formatMonthLong(month)}{month === monthOf(today) && ' (en curso)'}</div><div className={`big-number num ${cur && cur.net < 0 ? 'neg' : ''}`}>{formatEUR0(cur?.net ?? 0)}</div></div>
          <div><div className="metric-label">Tasa de ahorro</div><div className="big-number num">{cur?.rate == null ? '—' : formatPct(cur.rate)}</div></div>
          <div><div className="metric-label">Media mensual</div><div className="big-number num">{formatEUR0(stats.avg)}</div>{avgRate !== null && <span className="muted" style={{ fontSize: 13 }}>tasa media {formatPct(avgRate)}</span>}</div>
          <div><div className="metric-label">Mejor mes</div><div className="big-number num">{stats.best ? formatEUR0(stats.best.net) : '—'}</div>{stats.best && <span className="muted" style={{ fontSize: 13 }}>{formatMonthLong(stats.best.month)}</span>}</div>
        </div>
      </section>
      <section className="card span-8 fade-in" aria-labelledby="a-ev">
        <h2 className="section-title" id="a-ev">Ahorro neto por mes</h2>
        <div className="save-bars" style={{ gridTemplateColumns: `repeat(${Math.max(6, stats.series.length)}, minmax(0, 1fr))` }} role="img" aria-label={stats.series.map((s) => `${formatMonthShort(s.month)} ${formatEUR0(s.net)}`).join(', ')}>
          {stats.series.map((s) => (
            <div key={s.month} className={s.month === month ? 'on' : ''}>
              <span className="num">{s.rate === null ? '' : formatPct(s.rate)}</span>
              <div className="sb-track">
                <i style={{ height: `${(Math.abs(s.net) / max) * 50}%`, [s.net >= 0 ? 'bottom' : 'top']: '50%', background: s.net >= 0 ? 'var(--accent)' : 'var(--neg)' } as CSSProperties} />
              </div>
              <small>{formatMonthShort(s.month)}</small>
            </div>
          ))}
        </div>
        <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Ingresos − gastos, sin transferencias internas ni movimientos a ahorro/inversión. Arriba, la tasa de ahorro.</p>
      </section>
      <section className="card span-4 fade-in" aria-labelledby="a-dh">
        <h2 className="section-title" id="a-dh">Dónde has ahorrado</h2>
        {saved.length ? (
          <ul className="list">
            {saved.map((r) => (
              <li key={r.category.id} className="list-row">
                <span className="dot" style={{ background: r.category.color }} />
                <span style={{ flex: 1 }}>{r.category.name}</span>
                <span className="num pos">+{formatEUR0(r.saved)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted" style={{ margin: 0 }}>Este mes no has gastado menos que tu media en ninguna categoría variable.</p>
        )}
        {saved.length > 0 && <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Frente a tu media de los 3 meses anteriores · total {formatEUR0(round2(saved.reduce((a, r) => a + r.saved, 0)))}</p>}
      </section>
    </div>
  );
}
