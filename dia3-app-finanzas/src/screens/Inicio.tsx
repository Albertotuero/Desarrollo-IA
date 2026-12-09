import { useMemo, useState, type ReactNode } from 'react';
import { useFinance } from '../app/store';
import { Shell } from '../app/Shell';
import { dashboard } from '../lib/finance';
import { formatEUR, formatDayMonth, formatMonthLong, formatPct } from '../lib/format';
import { AnimatedMoney, Delta, Empty, Progress } from '../ui/components';
import { Icon } from '../ui/Icon';
import { href } from '../app/router';
import { buildDemoState } from '../lib/demo';
import { monthOf, addMonthKey } from '../lib/dates';
import { firstDataMonth } from '../lib/finance';
import { FlowChart, TopCategories } from '../ui/charts';

export function Inicio() {
  const { state, today, replace, toast } = useFinance();
  // Mes por defecto: el actual si ya tiene movimientos; si no, el último con datos.
  const defaultMonth = useMemo(() => {
    const cur = monthOf(today);
    if (state.transactions.some((t) => t.date.startsWith(cur))) return cur;
    const last = state.transactions.reduce((m, t) => (t.date > m ? t.date : m), '');
    return last ? monthOf(last) : cur;
  }, [state.transactions, today]);
  const [picked, setPicked] = useState<string | null>(null);
  const month = picked ?? defaultMonth;
  const first = useMemo(() => firstDataMonth(state.transactions) ?? monthOf(today), [state.transactions, today]);
  const d = useMemo(() => dashboard(state, today, month), [state, today, month]);
  const canPrev = month > first;
  const canNext = month < monthOf(today);
  const monthNav = (
    <div className="month-nav" role="group" aria-label="Mes">
      <button className="icon-btn" disabled={!canPrev} onClick={() => setPicked(addMonthKey(month, -1))} aria-label="Mes anterior"><Icon name="chevron-left" /></button>
      <strong>{formatMonthLong(month).replace(/^./, (c) => c.toUpperCase())}</strong>
      <button className="icon-btn" disabled={!canNext} onClick={() => setPicked(addMonthKey(month, 1))} aria-label="Mes siguiente"><Icon name="chevron-right" /></button>
    </div>
  );
  const hasData = state.transactions.length > 0;

  const loadDemo = async () => {
    replace(await buildDemoState(today, { ...state.profile }));
    toast('Datos de ejemplo cargados.');
  };

  if (!hasData) {
    return (
      <Shell route="inicio" title={`Hola, ${state.profile.displayName || 'de nuevo'}`}>
        <Empty title="Empieza importando un CSV" text="Descarga los movimientos de tu banco en CSV y suéltalos aquí. En menos de un minuto verás en qué gastas y cuánto ahorras.">
          <a className="btn btn-primary" href={href('importar')}>
            <Icon name="upload" size={18} /> Importar CSV
          </a>
          <button className="btn btn-secondary" onClick={loadDemo}>Probar con datos de ejemplo</button>
        </Empty>
      </Shell>
    );
  }

  const m = d.month;
  const t = d.training;
  const trainingProgress = t.budget > 0 ? t.available / Math.max(t.budget, t.available) : 0;

  return (
    <Shell route="inicio" title="Inicio" actions={<span className="desktop-only">{monthNav}</span>}>
      <div className="mobile-only" style={{ display: 'flex', justifyContent: 'center', marginTop: -8, marginBottom: 12 }}>{monthNav}</div>
      <div className="grid-12">
        <section className="card card-hero span-8 fade-in" aria-labelledby="pn">
          <h2 className="section-title" id="pn">Patrimonio neto</h2>
          <AnimatedMoney value={d.netWorth} className="hero-number" />
          <div style={{ marginTop: 8 }} className="muted">
            <span className={d.netWorthDelta >= 0 ? 'pos' : 'neg'}>
              {d.netWorthDelta >= 0 ? '+' : '−'}
              {formatEUR(Math.abs(d.netWorthDelta))}
            </span>{' '}
            este mes · deuda pendiente {formatEUR(d.debt)}
          </div>
        </section>

        <a className="card card-link span-4 fade-in" href={href('formacion')} aria-labelledby="fd">
          <h2 className="section-title" id="fd">Disponible para formación</h2>
          <AnimatedMoney value={t.available} decimals={false} className="big-number" />
          <div style={{ margin: '12px 0 10px' }}>
            <Progress value={trainingProgress} label="Presupuesto de formación disponible" />
          </div>
          <p style={{ margin: 0, fontSize: 14 }} className="muted">
            {t.available > 0 ? `Puedes invertir hasta ${formatEUR(t.available)} este mes sin tocar tu colchón.` : t.reason}
          </p>
        </a>

        <section className="span-12" aria-label={`Resumen de ${formatMonthLong(m.month)}`}>
          <h2 className="section-title">
            {formatMonthLong(m.month)}
            <span style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 400 }}>
              {d.partial ? ' · comparado con el mismo tramo del mes anterior' : ' · comparado con el mes anterior'}
            </span>
          </h2>
          <div className="metrics">
            <Metric label="Ingresos" value={m.income} delta={<Delta value={d.deltas.income} />} />
            <Metric label="Gastos" value={m.expenses} delta={<Delta value={d.deltas.expenses} goodWhenUp={false} />} />
            <Metric label="Ahorro" value={m.net} delta={<Delta value={d.deltas.net} />} />
            <div className="card fade-in">
              <div className="metric-label">Tasa de ahorro</div>
              <div className="metric-value">{m.rate === null ? '—' : formatPct(m.rate)}</div>
              <Delta value={d.deltas.rate} points />
            </div>
          </div>
        </section>

        <section className="card span-8 fade-in" aria-labelledby="fl">
          <h2 className="section-title" id="fl">Últimos 6 meses</h2>
          <FlowChart data={d.flow} selected={month} onSelect={(m) => m >= first && setPicked(m)} />
        </section>

        <section className="card span-4 fade-in" aria-labelledby="tc">
          <h2 className="section-title" id="tc">Top categorías</h2>
          <TopCategories rows={d.topCategories} />
        </section>

        <section className="card span-6 fade-in" aria-labelledby="ins">
          <h2 className="section-title" id="ins">Lo que destaca</h2>
          {d.insights.length ? (
            <ul className="list">
              {d.insights.map((i) => (
                <li key={i.id} className="list-row">
                  <span className={`icon-circle ${i.tone === 'positive' ? 'pos' : i.tone === 'negative' ? 'neg' : 'muted'}`} style={{ background: 'var(--fill)' }}>
                    <Icon name={i.icon} size={18} />
                  </span>
                  <span>{i.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted" style={{ margin: 0 }}>Nada fuera de lo normal este mes.</p>
          )}
        </section>

        <section className="card span-6 fade-in" aria-labelledby="pc">
          <h2 className="section-title" id="pc">Próximos 7 días</h2>
          {d.upcoming.length ? (
            <ul className="list">
              {d.upcoming.map((u, i) => (
                <li key={i} className="list-row">
                  <span className="muted num" style={{ width: 56 }}>{formatDayMonth(u.date)}</span>
                  <span className="grow" style={{ flex: 1 }}>{u.label}</span>
                  <span className="num">{formatEUR(u.amount)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted" style={{ margin: 0 }}>Ningún cargo previsto.</p>
          )}
        </section>

        <section className="card span-12 fade-in" aria-labelledby="cu">
          <h2 className="section-title" id="cu">Saldo por cuenta</h2>
          <ul className="list">
            {d.accounts.map(({ account, balance }) => (
              <li key={account.id} className="list-row">
                <span className="dot" style={{ background: account.color }} />
                <span style={{ flex: 1 }}>
                  {account.name} <span className="muted">· {account.bank}</span>
                </span>
                <span className="num">{formatEUR(balance)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </Shell>
  );
}

function Metric({ label, value, delta }: { label: string; value: number; delta: ReactNode }) {
  return (
    <div className="card fade-in">
      <div className="metric-label">{label}</div>
      <div className="metric-value">
        <AnimatedMoney value={value} decimals={false} />
      </div>
      {delta}
    </div>
  );
}
