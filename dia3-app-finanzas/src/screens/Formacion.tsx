import { useMemo, useState } from 'react';
import { useFinance } from '../app/store';
import { Shell } from '../app/Shell';
import { trainingFund, trainingHistory, monthsToReach } from '../lib/finance';
import { monthOf } from '../lib/dates';
import { formatEUR, formatEUR0, formatDayMonth, formatMonthShort } from '../lib/format';
import { parseAmount } from '../lib/csv';
import { uid } from '../lib/pipeline';
import { AnimatedMoney, Progress, Sheet } from '../ui/components';
import { Icon } from '../ui/Icon';
import type { TrainingGoal } from '../lib/types';

export function Formacion() {
  const { state, today, update } = useFinance();
  const f = useMemo(() => trainingFund(state, today), [state, today]);
  const hist = useMemo(() => trainingHistory(state, monthOf(today), 6), [state, today]);
  const [adding, setAdding] = useState(false);
  const p = state.profile;
  const maxHist = Math.max(1, ...hist.map((h) => h.spent));
  const goals = [...state.goals].sort((a, b) => (a.status === b.status ? a.price - b.price : a.status === 'planned' ? -1 : 1));

  const terms: Array<[string, string, string?]> = [
    ['Gastos fijos medios', formatEUR(f.fixedAvg), 'Media mensual de 3 meses de categorías fijas + cuotas de préstamos'],
    ['Colchón', formatEUR(f.cushion), `${p.emergencyMonths} meses × gastos fijos medios`],
    ['Comprometido hasta la nómina', formatEUR(f.committed), `Cargos recurrentes y cuotas previstos antes del ${formatDayMonth(f.nextPayroll)}`],
    ['Saldo total de cuentas', formatEUR(f.totalBalance)],
    ['Saldo libre', formatEUR(f.freeBalance), 'Saldo total − colchón − comprometido'],
    ['Ahorro neto medio (3 meses)', formatEUR(f.avgNetSavings)],
    ['Presupuesto del mes', formatEUR(f.monthlyBase), `${Math.round(p.trainingPct * 100)} % del ahorro neto medio`],
    ['Remanente de meses anteriores', formatEUR(f.carryOver), `Con tope de ${p.trainingCarryMonths} meses de presupuesto (${formatEUR(f.carryCap)})`],
    ['Gastado este mes en Formación', formatEUR(f.spentThisMonth)],
    ['Presupuesto disponible', formatEUR(f.budget), 'Presupuesto + remanente − gastado'],
    ['Disponible', formatEUR(f.available), 'El menor entre presupuesto y saldo libre (mínimo 0)'],
  ];

  return (
    <Shell
      route="formacion"
      title="Formación"
      actions={<button className="icon-btn" style={{ background: 'var(--fill)', color: 'var(--accent)' }} onClick={() => setAdding(true)} aria-label="Añadir objetivo de formación"><Icon name="plus" /></button>}
    >
      <div className="grid-12">
        <section className="card card-hero span-8 fade-in">
          <h2 className="section-title">Disponible este mes</h2>
          <AnimatedMoney value={f.available} className="hero-number" />
          <p style={{ margin: '10px 0 0', fontSize: 17 }}>
            {f.available > 0 ? <>Puedes invertir hasta <strong>{formatEUR(f.available)}</strong> en formación sin tocar tu colchón.</> : f.reason}
          </p>
          <details className="how">
            <summary><Icon name="help" size={16} /> ¿Cómo se calcula?</summary>
            <dl className="calc">
              {terms.map(([k, v, hint]) => (
                <div key={k}>
                  <dt>{k}{hint && <small>{hint}</small>}</dt>
                  <dd className="num">{v}</dd>
                </div>
              ))}
            </dl>
          </details>
        </section>

        <section className="card span-4 fade-in" aria-labelledby="aj">
          <h2 className="section-title" id="aj">Ajusta</h2>
          <Slider id="f-em" label="Colchón" value={p.emergencyMonths} min={0} max={12} fmt={(v) => `${v} ${v === 1 ? 'mes' : 'meses'}`} onChange={(v) => update((s) => void (s.profile.emergencyMonths = v))} />
          <Slider id="f-pct" label="Del ahorro, a formación" value={Math.round(p.trainingPct * 100)} min={0} max={50} step={5} fmt={(v) => `${v} %`} onChange={(v) => update((s) => void (s.profile.trainingPct = v / 100))} />
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>El cálculo se actualiza al momento.</p>
        </section>

        <section className="card span-8 fade-in" aria-labelledby="ob">
          <h2 className="section-title" id="ob">Objetivos</h2>
          {goals.length ? (
            <ul className="list">
              {goals.map((g) => (
                <GoalRow key={g.id} g={g} reach={monthsToReach(g.price, f)} available={f.available} onToggle={() => update((s) => { const x = s.goals.find((y) => y.id === g.id)!; x.status = x.status === 'achieved' ? 'planned' : 'achieved'; })} onDelete={() => update((s) => void (s.goals = s.goals.filter((y) => y.id !== g.id)))} />
              ))}
            </ul>
          ) : (
            <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
              <p className="muted" style={{ margin: 0 }}>Añade el curso o máster que quieres hacer y te diré cuándo lo tendrás.</p>
              <button className="btn btn-secondary btn-sm" onClick={() => setAdding(true)}><Icon name="plus" size={16} /> Añadir objetivo</button>
            </div>
          )}
        </section>

        <section className="card span-4 fade-in" aria-labelledby="hi">
          <h2 className="section-title" id="hi">Gastado en formación</h2>
          <div className="mini-bars" role="img" aria-label={hist.map((h) => `${formatMonthShort(h.month)} ${formatEUR(h.spent)}`).join(', ')}>
            {hist.map((h) => (
              <div key={h.month}>
                <span className="num">{h.spent ? formatEUR0(h.spent) : ''}</span>
                <i style={{ height: `${Math.max(2, (h.spent / maxHist) * 100)}%`, opacity: h.spent ? 1 : 0.3 }} />
                <small>{formatMonthShort(h.month)}</small>
              </div>
            ))}
          </div>
        </section>
      </div>
      <GoalSheet open={adding} onClose={() => setAdding(false)} />
    </Shell>
  );
}

function GoalRow({ g, reach, available, onToggle, onDelete }: { g: TrainingGoal; reach: number | null; available: number; onToggle: () => void; onDelete: () => void }) {
  const done = g.status === 'achieved';
  return (
    <li className="list-row" style={{ alignItems: 'flex-start' }}>
      <button className={`check ${done ? 'on' : ''}`} style={{ marginTop: 2, cursor: 'pointer' }} onClick={onToggle} aria-label={done ? 'Marcar como pendiente' : 'Marcar como conseguido'}>
        {done && <Icon name="check" size={14} />}
      </button>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <strong className="ellipsis" style={{ textDecoration: done ? 'line-through' : 'none' }}>
            {g.url ? <a href={g.url} target="_blank" rel="noreferrer">{g.title}</a> : g.title}
          </strong>
          <span className="num" style={{ flex: 'none' }}>{formatEUR0(g.price)}</span>
        </div>
        {!done && (
          <>
            <div style={{ margin: '8px 0 4px' }}><Progress value={available / g.price} label={`Progreso hacia ${g.title}`} /></div>
            <div className="muted" style={{ fontSize: 13 }}>
              {reach === 0 ? 'Ya te lo puedes permitir este mes' : reach === null ? 'Con tu ahorro actual no se alcanza' : `Alcanzable en ${reach} ${reach === 1 ? 'mes' : 'meses'}`}
              {g.targetDate && ` · quieres empezar el ${formatDayMonth(g.targetDate)} ${g.targetDate.slice(0, 4)}`}
            </div>
          </>
        )}
        {done && <div className="muted" style={{ fontSize: 13 }}>Conseguido</div>}
      </div>
      <button className="icon-btn" onClick={onDelete} aria-label={`Borrar ${g.title}`}><Icon name="x" size={16} /></button>
    </li>
  );
}

function GoalSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { update, toast } = useFinance();
  const [f, setF] = useState({ title: '', price: '', date: '', url: '' });
  const price = parseAmount(f.price);
  const valid = f.title.trim() && price && price > 0;
  return (
    <Sheet open={open} onClose={onClose} title="Nuevo objetivo de formación">
      <form onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return;
        update((s) => void s.goals.push({ id: uid(), title: f.title.trim(), price: price!, targetDate: f.date || null, status: 'planned', url: f.url.trim() || null }));
        toast('Objetivo añadido.');
        setF({ title: '', price: '', date: '', url: '' });
        onClose();
      }}>
        <div className="field"><label className="label" htmlFor="gt">Curso o máster</label><input id="gt" className="input" autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Máster en Data Science" /></div>
        <div className="row">
          <div className="field grow"><label className="label" htmlFor="gp">Precio (€)</label><input id="gp" className="input num" inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} placeholder="1.200" /></div>
          <div className="field grow"><label className="label" htmlFor="gd">Fecha deseada (opcional)</label><input id="gd" className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
        </div>
        <div className="field"><label className="label" htmlFor="gu">Enlace (opcional)</label><input id="gu" className="input" type="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://…" /></div>
        <button className="btn btn-primary btn-block" disabled={!valid}>Añadir</button>
      </form>
    </Sheet>
  );
}

function Slider({ id, label, value, min, max, step = 1, fmt, onChange }: { id: string; label: string; value: number; min: number; max: number; step?: number; fmt: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <div className="field">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <label className="label" htmlFor={id}>{label}</label>
        <strong className="num">{fmt(value)}</strong>
      </div>
      <input id={id} className="range" type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}
