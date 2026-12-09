import { useMemo, useState } from 'react';
import { useFinance } from '../app/store';
import { Shell } from '../app/Shell';
import { useRoute, href, navigate } from '../app/router';
import { loanStatus, simulatePrepayment, frenchPayment, prepaymentCandidates, matchLoanCharges, type PrepayMode } from '../lib/loans';
import { applyDetections, uid } from '../lib/pipeline';
import { parseAmount } from '../lib/csv';
import { formatEUR, formatEUR0, formatDayMonth } from '../lib/format';
import type { Loan } from '../lib/types';
import { AnimatedMoney, Empty, Segmented, Sheet, useCountUp } from '../ui/components';
import { Icon } from '../ui/Icon';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const monthYear = (iso: string) => `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${iso.slice(0, 4)}`;
const fmtPctNum = (n: number) => `${String(n).replace('.', ',')} %`;

export function Prestamos() {
  const { state, today } = useFinance();
  const { params } = useRoute();
  const [editing, setEditing] = useState<Loan | 'new' | null>(null);
  const id = params.get('id');
  const loan = id ? state.loans.find((l) => l.id === id) : null;

  const statuses = useMemo(() => state.loans.map((l) => ({ loan: l, st: loanStatus(l, today) })), [state.loans, today]);
  const debt = statuses.reduce((a, x) => a + x.st.pending, 0);
  const monthly = statuses.reduce((a, x) => a + (x.st.nextPayment ? x.st.currentPayment : 0), 0);

  if (loan) return <LoanDetail loan={loan} onEdit={() => setEditing(loan)} editing={editing} setEditing={setEditing} />;

  return (
    <Shell
      route="prestamos"
      title="Préstamos"
      actions={<button className="icon-btn" style={{ background: 'var(--fill)', color: 'var(--accent)' }} onClick={() => setEditing('new')} aria-label="Añadir préstamo"><Icon name="plus" /></button>}
    >
      {state.loans.length === 0 ? (
        <Empty title="Sin préstamos" text="Añade tu préstamo para ver lo que te queda, el cuadro de amortización y cuánto ahorras amortizando antes.">
          <button className="btn btn-primary" onClick={() => setEditing('new')}><Icon name="plus" size={18} /> Añadir préstamo</button>
        </Empty>
      ) : (
        <div className="grid">
          <section className="card card-hero fade-in">
            <h2 className="section-title">Deuda total</h2>
            <AnimatedMoney value={debt} className="hero-number" />
            <p className="muted" style={{ margin: '8px 0 0' }}>{formatEUR(monthly)} al mes en cuotas</p>
          </section>
          <div className="loan-grid">
            {statuses.map(({ loan: l, st }) => (
              <a key={l.id} className="card card-link fade-in" href={href('prestamos', { id: l.id })}>
                <div className="row" style={{ alignItems: 'center', gap: 16 }}>
                  <Ring value={st.pctAmortized} />
                  <div style={{ minWidth: 0 }}>
                    <div className="ellipsis" style={{ fontWeight: 600 }}>{l.name}</div>
                    <div className="muted ellipsis" style={{ fontSize: 13 }}>{l.lender}</div>
                    <div className="big-number" style={{ marginTop: 4 }}>{formatEUR(st.pending)}</div>
                    <div className="muted" style={{ fontSize: 13 }}>pendiente</div>
                  </div>
                </div>
                <dl className="facts">
                  <div><dt>Cuota</dt><dd className="num">{formatEUR(st.currentPayment)}</dd></div>
                  <div><dt>TIN</dt><dd className="num">{fmtPctNum(l.tin)}</dd></div>
                  <div><dt>Termina</dt><dd>{monthYear(st.endDate)}</dd></div>
                  <div><dt>Intereses pagados</dt><dd className="num">{formatEUR0(st.interestPaid)}</dd></div>
                  <div><dt>Intereses pendientes</dt><dd className="num">{formatEUR0(st.interestPending)}</dd></div>
                  <div><dt>Cuotas</dt><dd className="num">{st.paidCount} de {st.paidCount + st.remainingCount}</dd></div>
                </dl>
              </a>
            ))}
          </div>
        </div>
      )}
      <LoanSheet value={editing} onClose={() => setEditing(null)} />
    </Shell>
  );
}

function Ring({ value, size = 64 }: { value: number; size?: number }) {
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div style={{ position: 'relative', width: size, height: size, flex: 'none' }} role="img" aria-label={`${Math.round(v * 100)} % amortizado`}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--fill-2)" strokeWidth={6} />
        <circle className="ring-fg" cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--accent)" strokeWidth={6} strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - v)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </svg>
      <span className="num" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 13, fontWeight: 600 }}>{Math.round(v * 100)} %</span>
    </div>
  );
}

// ---------- Detalle ----------

function LoanDetail({ loan, onEdit, editing, setEditing }: { loan: Loan; onEdit: () => void; editing: Loan | 'new' | null; setEditing: (v: Loan | 'new' | null) => void }) {
  const { state, today, update, toast } = useFinance();
  const st = useMemo(() => loanStatus(loan, today), [loan, today]);
  const [extra, setExtra] = useState('2.000');
  const [mode, setMode] = useState<PrepayMode>('term');
  const [addingPre, setAddingPre] = useState(false);
  const extraN = parseAmount(extra) ?? 0;
  const sim = useMemo(() => simulatePrepayment(loan, today, extraN, mode), [loan, today, extraN, mode]);
  const savedShown = useCountUp(sim.interestSaved, 400);
  const candidates = useMemo(() => prepaymentCandidates(loan, state.transactions), [loan, state.transactions]);
  const charges = useMemo(() => matchLoanCharges(loan, state.transactions).sort((a, b) => b.date.localeCompare(a.date)), [loan, state.transactions]);
  const [showAll, setShowAll] = useState(false);
  const curIdx = st.paidCount; // próxima cuota

  const addPrepayment = (p: { date: string; amount: number; mode: PrepayMode; transactionId?: string | null }) =>
    update((s) => {
      const l = s.loans.find((x) => x.id === loan.id)!;
      l.prepayments.push({ id: uid(), ...p });
      l.prepayments.sort((a, b) => a.date.localeCompare(b.date));
    });

  const rows = showAll ? st.schedule : st.schedule.slice(Math.max(0, curIdx - 3), curIdx + 9);

  return (
    <Shell route="prestamos" title={loan.name} actions={<button className="btn btn-ghost btn-sm" onClick={onEdit}>Editar</button>}>
      <a className="back-link" href={href('prestamos')}><Icon name="chevron-left" size={18} /> Préstamos</a>
      <div className="grid-12">
        <section className="card card-hero span-8 fade-in">
          <div className="row" style={{ gap: 20 }}>
            <Ring value={st.pctAmortized} size={88} />
            <div>
              <h2 className="section-title" style={{ marginBottom: 4 }}>Pendiente · {loan.lender}</h2>
              <AnimatedMoney value={st.pending} className="hero-number hero-fit" />
            </div>
          </div>
          <dl className="facts" style={{ marginTop: 20 }}>
            <div><dt>Próxima cuota</dt><dd className="num">{st.nextPayment ? `${formatEUR(st.currentPayment)} · ${formatDayMonth(st.nextPayment.date)}` : '—'}</dd></div>
            <div><dt>Termina</dt><dd>{monthYear(st.endDate)} · {st.remainingCount} cuotas</dd></div>
            <div><dt>TIN</dt><dd className="num">{fmtPctNum(loan.tin)}</dd></div>
            <div><dt>Intereses pagados</dt><dd className="num">{formatEUR(st.interestPaid)}</dd></div>
            <div><dt>Intereses pendientes</dt><dd className="num">{formatEUR(st.interestPending)}</dd></div>
            <div><dt>Ahorrado amortizando</dt><dd className="num pos">{formatEUR(st.interestSavedByPrepayments)}</dd></div>
          </dl>
        </section>

        <section className="card span-4 fade-in" aria-labelledby="sim">
          <h2 className="section-title" id="sim">Simulador de amortización</h2>
          <div className="field">
            <label className="label" htmlFor="extra">Si amortizas hoy (€)</label>
            <input id="extra" className="input num" inputMode="decimal" value={extra} onChange={(e) => setExtra(e.target.value)} />
          </div>
          <Segmented<PrepayMode> label="Modo" value={mode} onChange={setMode} options={[{ value: 'term', label: 'Reducir plazo' }, { value: 'payment', label: 'Reducir cuota' }]} />
          <div className="sim-out">
            <div className="metric-label">Te ahorras en intereses</div>
            <div className="big-number pos num">{formatEUR(savedShown)}</div>
            {mode === 'term' ? (
              <p className="muted" style={{ margin: '6px 0 0' }}>
                Terminas en <strong>{monthYear(sim.newEndDate)}</strong>, {sim.monthsSaved} {sim.monthsSaved === 1 ? 'mes' : 'meses'} antes, con la misma cuota.
              </p>
            ) : (
              <p className="muted" style={{ margin: '6px 0 0' }}>
                Tu cuota baja a <strong className="num">{formatEUR(sim.newPayment)}</strong> ({formatEUR(st.currentPayment - sim.newPayment)} menos al mes).
              </p>
            )}
          </div>
        </section>

        <section className="card span-6 fade-in" aria-labelledby="hist">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2 className="section-title" id="hist" style={{ margin: 0 }}>Amortizaciones anticipadas</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => setAddingPre(true)}><Icon name="plus" size={16} /> Añadir</button>
          </div>
          {loan.prepayments.length ? (
            <ul className="list">
              {loan.prepayments.map((p) => (
                <li key={p.id} className="list-row">
                  <span className="muted num" style={{ width: 84, flex: 'none', whiteSpace: 'nowrap' }}>{formatDayMonth(p.date)} {p.date.slice(2, 4)}</span>
                  <span style={{ flex: 1 }}>{p.mode === 'term' ? 'Reducir plazo' : 'Reducir cuota'}</span>
                  <span className="num">{formatEUR(p.amount)}</span>
                  <button className="icon-btn" aria-label="Quitar amortización" onClick={() => update((s) => { const l = s.loans.find((x) => x.id === loan.id)!; l.prepayments = l.prepayments.filter((x) => x.id !== p.id); })}>
                    <Icon name="x" size={16} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Ninguna todavía.</p>
          )}
          {candidates.length > 0 && (
            <div className="note" style={{ display: 'block' }}>
              <strong>En tus movimientos hay {candidates.length} amortización{candidates.length === 1 ? '' : 'es'} sin añadir:</strong>
              <ul className="list">
                {candidates.map((t) => (
                  <li key={t.id} className="list-row" style={{ flexWrap: 'wrap' }}>
                    <span className="num" style={{ flex: 1 }}>{formatDayMonth(t.date)} · {formatEUR(-t.amount)}</span>
                    <button className="btn btn-secondary btn-sm" onClick={() => { addPrepayment({ date: t.date, amount: -t.amount, mode: 'term', transactionId: t.id }); toast('Añadida: reducir plazo.'); }}>Redujo plazo</button>
                    <button className="btn btn-secondary btn-sm" onClick={() => { addPrepayment({ date: t.date, amount: -t.amount, mode: 'payment', transactionId: t.id }); toast('Añadida: reducir cuota.'); }}>Redujo cuota</button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="card span-6 fade-in" aria-labelledby="ch">
          <h2 className="section-title" id="ch">Cargos vinculados</h2>
          {charges.length ? (
            <ul className="list">
              {charges.slice(0, 8).map((t) => (
                <li key={t.id} className="list-row">
                  <span className="muted num" style={{ width: 84, flex: 'none', whiteSpace: 'nowrap' }}>{formatDayMonth(t.date)} {t.date.slice(2, 4)}</span>
                  <span className="ellipsis" style={{ flex: 1 }}>{t.descriptionRaw}</span>
                  <span className="num">{formatEUR(t.amount)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted">Ningún movimiento contiene «{loan.matchKeyword}». Cambia la palabra clave en Editar.</p>
          )}
        </section>

        <section className="card span-12 fade-in" aria-labelledby="tab">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h2 className="section-title" id="tab" style={{ margin: 0 }}>Cuadro de amortización</h2>
            <button className="btn btn-ghost btn-sm" onClick={() => setShowAll((x) => !x)}>{showAll ? 'Ver menos' : `Ver las ${st.schedule.length}`}</button>
          </div>
          <div className="scroll">
            <table className="amort">
              <thead><tr><th>Mes</th><th>Cuota</th><th>Intereses</th><th>Capital</th><th>Pendiente</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.n} className={r.n === curIdx + 1 ? 'current' : r.n <= curIdx ? 'paid' : ''}>
                    <td>
                      {r.n}. {monthYear(r.date)}
                      {r.prepaid.length > 0 && <span className="pre-tag" title="Amortización anticipada antes de esta cuota">−{formatEUR0(r.prepaid.reduce((a, x) => a + x.amount, 0))}</span>}
                    </td>
                    <td>{formatEUR(r.payment)}</td>
                    <td>{formatEUR(r.interest)}</td>
                    <td>{formatEUR(r.principal)}</td>
                    <td>{formatEUR(r.balance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <PrepaySheet open={addingPre} onClose={() => setAddingPre(false)} onSave={(p) => { addPrepayment(p); setAddingPre(false); }} />
      <LoanSheet value={editing} onClose={() => setEditing(null)} />
    </Shell>
  );
}

function PrepaySheet({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: (p: { date: string; amount: number; mode: PrepayMode }) => void }) {
  const { today } = useFinance();
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState<PrepayMode>('payment');
  const a = parseAmount(amount);
  return (
    <Sheet open={open} onClose={onClose} title="Amortización anticipada">
      <div className="row">
        <div className="field grow"><label className="label" htmlFor="pa">Importe (€)</label><input id="pa" className="input num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1.000" /></div>
        <div className="field grow"><label className="label" htmlFor="pd">Fecha</label><input id="pd" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      </div>
      <div className="field"><span className="label">Modo</span><Segmented<PrepayMode> label="Modo" value={mode} onChange={setMode} options={[{ value: 'term', label: 'Reducir plazo' }, { value: 'payment', label: 'Reducir cuota' }]} /></div>
      <button className="btn btn-primary btn-block" disabled={!a || a <= 0} onClick={() => onSave({ date, amount: Math.abs(a!), mode })}>Añadir</button>
    </Sheet>
  );
}

// ---------- Alta y edición ----------

function LoanSheet({ value, onClose }: { value: Loan | 'new' | null; onClose: () => void }) {
  if (!value) return null;
  return <LoanForm key={value === 'new' ? 'new' : value.id} loan={value === 'new' ? null : value} onClose={onClose} />;
}

function LoanForm({ loan, onClose }: { loan: Loan | null; onClose: () => void }) {
  const { state, update, toast, today } = useFinance();
  const es = (n: number) => String(n).replace('.', ',');
  const [f, setF] = useState({
    name: loan?.name ?? '',
    lender: loan?.lender ?? '',
    principal: loan ? es(loan.principal) : '',
    tin: loan ? es(loan.tin) : '',
    term: loan ? String(loan.termMonths) : '',
    start: loan?.startDate ?? today,
    payment: loan ? es(loan.monthlyPayment) : '',
    accountId: loan?.accountId ?? state.accounts[0]?.id ?? '',
    keyword: loan?.matchKeyword ?? 'prestamo',
  });
  const [confirmDel, setConfirmDel] = useState(false);
  const P = parseAmount(f.principal);
  const tin = parseAmount(f.tin);
  const n = Number(f.term);
  const calc = P && tin !== null && n > 0 ? frenchPayment(P, tin, n) : null;
  const payment = parseAmount(f.payment) ?? calc;
  const valid = f.name.trim() && P && P > 0 && tin !== null && n > 0 && payment && payment > 0;
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));

  const save = () => {
    if (!valid) return;
    update((s) => {
      const data = {
        name: f.name.trim(), lender: f.lender.trim(), principal: P!, tin: tin!, termMonths: n, startDate: f.start,
        monthlyPayment: payment!, accountId: f.accountId || null, matchKeyword: f.keyword.trim(),
      };
      if (loan) Object.assign(s.loans.find((l) => l.id === loan.id)!, data);
      else s.loans.push({ id: uid(), prepayments: [], createdAt: new Date().toISOString(), ...data });
      applyDetections(s);
    });
    toast(loan ? 'Préstamo actualizado.' : 'Préstamo añadido.');
    onClose();
  };

  return (
    <Sheet open onClose={onClose} title={loan ? 'Editar préstamo' : 'Nuevo préstamo'}>
      <form onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="row">
          <div className="field grow"><label className="label" htmlFor="ln">Nombre</label><input id="ln" className="input" value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Préstamo coche" /></div>
          <div className="field grow"><label className="label" htmlFor="ll">Entidad</label><input id="ll" className="input" value={f.lender} onChange={(e) => set({ lender: e.target.value })} placeholder="Banco" /></div>
        </div>
        <div className="row">
          <div className="field grow"><label className="label" htmlFor="lp">Capital (€)</label><input id="lp" className="input num" inputMode="decimal" value={f.principal} onChange={(e) => set({ principal: e.target.value })} placeholder="15.000" /></div>
          <div className="field grow"><label className="label" htmlFor="lt">TIN (%)</label><input id="lt" className="input num" inputMode="decimal" value={f.tin} onChange={(e) => set({ tin: e.target.value })} placeholder="5,9" /></div>
        </div>
        <div className="row">
          <div className="field grow"><label className="label" htmlFor="lm">Plazo (meses)</label><input id="lm" className="input num" inputMode="numeric" value={f.term} onChange={(e) => set({ term: e.target.value.replace(/\D/g, '') })} placeholder="60" /></div>
          <div className="field grow"><label className="label" htmlFor="ls">Fecha de firma</label><input id="ls" className="input" type="date" value={f.start} onChange={(e) => set({ start: e.target.value })} /></div>
        </div>
        <div className="field">
          <label className="label" htmlFor="lq">Cuota inicial (€){calc !== null && <span> · calculada: {formatEUR(calc)}</span>}</label>
          <input id="lq" className="input num" inputMode="decimal" value={f.payment} onChange={(e) => set({ payment: e.target.value })} placeholder={calc !== null ? es(calc) : ''} />
        </div>
        <div className="row">
          <div className="field grow">
            <label className="label" htmlFor="la">Cuenta de cargo</label>
            <select id="la" className="select" value={f.accountId} onChange={(e) => set({ accountId: e.target.value })}>
              <option value="">Cualquiera</option>
              {state.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div className="field grow"><label className="label" htmlFor="lk">Palabra clave del cargo</label><input id="lk" className="input" value={f.keyword} onChange={(e) => set({ keyword: e.target.value })} placeholder="prestamo" /></div>
        </div>
        <p className="muted" style={{ fontSize: 13, marginTop: 0 }}>La primera cuota se cobra un mes después de la firma. Las amortizaciones anticipadas se añaden en el detalle del préstamo.</p>
        <button className="btn btn-primary btn-block" disabled={!valid}>{loan ? 'Guardar' : 'Añadir préstamo'}</button>
        {loan && (confirmDel ? (
          <div className="row" style={{ marginTop: 12 }}>
            <button type="button" className="btn btn-ghost grow" onClick={() => setConfirmDel(false)}>Cancelar</button>
            <button type="button" className="btn btn-primary grow" style={{ background: 'var(--neg)' }} onClick={() => {
              update((s) => { s.loans = s.loans.filter((l) => l.id !== loan.id); for (const t of s.transactions) if (t.loanId === loan.id) t.loanId = null; });
              onClose(); navigate('prestamos');
            }}>Sí, borrar</button>
          </div>
        ) : (
          <button type="button" className="btn btn-danger btn-sm" style={{ marginTop: 12 }} onClick={() => setConfirmDel(true)}><Icon name="trash" size={16} /> Borrar préstamo</button>
        ))}
      </form>
    </Sheet>
  );
}

