import { useEffect, useMemo, useState } from 'react';
import { useFinance } from '../app/store';
import { Shell } from '../app/Shell';
import { useRoute } from '../app/router';
import { categoryMap } from '../lib/finance';
import {
  filterTransactions, groupByDay, filterTotals, needsAttention, setCategory, ruleProposal, createRuleAndApply,
  deleteTransactions, buildManualTransaction, insertManual, newCategory, type TxFilter,
} from '../lib/movements';
import { formatEUR, formatSigned, formatDayMonth, formatMonthLong } from '../lib/format';
import { parseAmount } from '../lib/csv';
import type { Category, CategoryKind, Transaction } from '../lib/types';
import { Icon } from '../ui/Icon';
import { Sheet, Empty } from '../ui/components';
import { CategoryPicker } from '../ui/CategoryPicker';
import { href } from '../app/router';

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const weekday = (iso: string) => WEEKDAYS[new Date(iso + 'T12:00:00').getDay()];
const PAGE = 150;

const BY_LABEL: Record<Transaction['categorizedBy'], string> = {
  rule: 'Por una regla',
  dictionary: 'Por el diccionario de comercios',
  bank: 'Por la categoría del banco',
  ai: 'Por Claude',
  user: 'Corregido por ti',
  none: 'Sin categorizar',
};

type Proposal = NonNullable<ReturnType<typeof ruleProposal>>;

export function Movimientos() {
  const { state, update, toast } = useFinance();
  const { params } = useRoute();
  const cats = useMemo(() => categoryMap(state.categories), [state.categories]);

  const [f, setF] = useState<TxFilter>(() => ({ review: params.get('filtro') === 'revisar' || undefined, q: params.get('q') || undefined }));
  const qParam = params.get('q');
  useEffect(() => {
    if (qParam) setF((x) => ({ ...x, q: qParam }));
  }, [qParam]);
  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<null | 'category' | 'delete'>(null);
  const [adding, setAdding] = useState(false);

  const list = useMemo(() => filterTransactions(state.transactions, f, cats), [state.transactions, f, cats]);
  const groups = useMemo(() => groupByDay(list.slice(0, limit)), [list, limit]);
  const totals = useMemo(() => filterTotals(list), [list]);
  const reviewCount = useMemo(() => state.transactions.filter(needsAttention).length, [state.transactions]);
  const months = useMemo(() => [...new Set(state.transactions.map((t) => t.date.slice(0, 7)))].sort().reverse(), [state.transactions]);
  const open = state.transactions.find((t) => t.id === openId) ?? null;
  const setFilter = (patch: Partial<TxFilter>) => {
    setF((x) => ({ ...x, ...patch }));
    setLimit(PAGE);
  };
  const anyFilter = !!(f.q || f.accountId || f.categoryId || f.month || f.kind || f.review);

  // ---- Acciones ----

  const pickCategory = (t: Transaction, categoryId: string) => {
    // La propuesta se calcula con el estado actual (el propio movimiento queda fuera del recuento).
    setProposal(ruleProposal(state, t.id, categoryId));
    update((s) => setCategory(s, [t.id], categoryId));
  };

  const applyRule = () => {
    if (!proposal) return;
    let n = 0;
    update((s) => {
      n = createRuleAndApply(s, proposal.rule);
    });
    toast(n ? `Regla creada y aplicada a ${n} movimiento${n === 1 ? '' : 's'}.` : 'Regla creada para las próximas importaciones.');
    setProposal(null);
    setOpenId(null);
  };

  const createCategory = (name: string, kind: CategoryKind, then: (c: Category) => void) => {
    const c = newCategory(state.categories.length, name, kind);
    update((s) => void s.categories.push(c));
    then(c);
  };

  const toggle = (id: string) =>
    setSelected((x) => {
      const n = new Set(x);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const endSelect = () => {
    setSelecting(false);
    setSelected(new Set());
    setBulk(null);
  };

  // ---- Render ----

  if (!state.transactions.length) {
    return (
      <Shell route="movimientos" title="Movimientos" actions={<AddButton onClick={() => setAdding(true)} />}>
        <Empty title="Aún no hay movimientos" text="Importa el CSV de tu banco o añade uno a mano.">
          <a className="btn btn-primary" href={href('importar')}><Icon name="upload" size={18} /> Importar CSV</a>
        </Empty>
        <AddSheet open={adding} onClose={() => setAdding(false)} />
      </Shell>
    );
  }

  return (
    <Shell
      route="movimientos"
      title="Movimientos"
      actions={
        <>
          <button className="btn btn-ghost btn-sm" onClick={() => (selecting ? endSelect() : setSelecting(true))}>
            {selecting ? 'Cancelar' : 'Seleccionar'}
          </button>
          <AddButton onClick={() => setAdding(true)} />
        </>
      }
    >
      <div className="search">
        <Icon name="search" size={18} className="muted" />
        <input className="input" type="search" placeholder="Buscar comercio, categoría o importe" aria-label="Buscar movimientos" value={f.q ?? ''} onChange={(e) => setFilter({ q: e.target.value || undefined })} />
      </div>

      <div className="chips" role="toolbar" aria-label="Filtros">
        <button className="fchip" aria-pressed={!!f.review} onClick={() => setFilter({ review: f.review ? undefined : true })}>
          Revisar {reviewCount > 0 && <span className="badge">{reviewCount}</span>}
        </button>
        <button className="fchip" aria-pressed={f.kind === 'expense'} onClick={() => setFilter({ kind: f.kind === 'expense' ? undefined : 'expense' })}>Gastos</button>
        <button className="fchip" aria-pressed={f.kind === 'income'} onClick={() => setFilter({ kind: f.kind === 'income' ? undefined : 'income' })}>Ingresos</button>
        <select className="fchip" aria-label="Mes" value={f.month ?? ''} onChange={(e) => setFilter({ month: e.target.value || undefined })} data-active={!!f.month}>
          <option value="">Todos los meses</option>
          {months.map((m) => <option key={m} value={m}>{formatMonthLong(m)}</option>)}
        </select>
        {state.accounts.length > 1 && (
          <select className="fchip" aria-label="Cuenta" value={f.accountId ?? ''} onChange={(e) => setFilter({ accountId: e.target.value || undefined })} data-active={!!f.accountId}>
            <option value="">Todas las cuentas</option>
            {state.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        )}
        <select className="fchip" aria-label="Categoría" value={f.categoryId ?? ''} onChange={(e) => setFilter({ categoryId: e.target.value || undefined })} data-active={!!f.categoryId}>
          <option value="">Todas las categorías</option>
          <option value="__none__">Sin categoría</option>
          {state.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {anyFilter && <button className="fchip fchip-clear" onClick={() => setFilter({ q: undefined, accountId: undefined, categoryId: undefined, month: undefined, kind: undefined, review: undefined })}>Quitar filtros</button>}
      </div>

      <p className="muted totals num">
        {totals.count} movimiento{totals.count === 1 ? '' : 's'}
        {totals.income > 0 && <> · <span className="pos">+{formatEUR(totals.income)}</span></>}
        {totals.expenses > 0 && <> · −{formatEUR(totals.expenses)}</>}
      </p>

      {list.length === 0 ? (
        <div className="card empty"><h2>{f.review ? 'Nada que revisar' : 'Sin resultados'}</h2><p>{f.review ? 'Todos tus movimientos tienen categoría.' : 'Prueba con otra búsqueda o quita filtros.'}</p></div>
      ) : (
        <div className="card" style={{ padding: '4px 0' }}>
          {groups.map((g) => (
            <section key={g.date} aria-label={formatDayMonth(g.date)}>
              <header className="day-head">
                <span>{formatDayMonth(g.date)} <span className="muted">· {weekday(g.date)}</span></span>
                <span className="muted num">{formatSigned(g.total)}</span>
              </header>
              <ul className="list">
                {g.items.map((t) => {
                  const c = t.categoryId ? cats.get(t.categoryId) : undefined;
                  const sel = selected.has(t.id);
                  return (
                    <li key={t.id}>
                      <button className="tx-row" aria-pressed={selecting ? sel : undefined} onClick={() => (selecting ? toggle(t.id) : (setOpenId(t.id), setProposal(null)))}>
                        {selecting ? (
                          <span className={`check ${sel ? 'on' : ''}`} aria-hidden="true">{sel && <Icon name="check" size={14} />}</span>
                        ) : (
                          <span className="icon-circle" style={{ background: c ? `color-mix(in srgb, ${c.color} 16%, transparent)` : 'var(--fill)', color: c?.color ?? 'var(--text-2)' }}>
                            <Icon name={c?.icon ?? 'circle-dashed'} size={17} />
                          </span>
                        )}
                        <span className="tx-main">
                          <span className="ellipsis tx-title">{t.merchant || t.descriptionRaw}</span>
                          <span className="ellipsis tx-sub">
                            {c?.name ?? 'Sin categoría'}
                            {needsAttention(t) && <span className="review-tag">Revisar</span>}
                            {t.isRecurring && <Icon name="repeat" size={12} label="Recurrente" />}
                          </span>
                        </span>
                        <span className={`num tx-amount ${t.amount > 0 ? 'pos' : ''}`}>{formatSigned(t.amount)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          {list.length > limit && (
            <div style={{ padding: 16, textAlign: 'center' }}>
              <button className="btn btn-secondary" onClick={() => setLimit((l) => l + PAGE)}>Mostrar más ({list.length - limit})</button>
            </div>
          )}
        </div>
      )}

      {selecting && (
        <div className="bulk-bar">
          <span className="num">{selected.size} seleccionado{selected.size === 1 ? '' : 's'}</span>
          <button className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set(list.map((t) => t.id)))}>Todos</button>
          <button className="btn btn-secondary btn-sm" disabled={!selected.size} onClick={() => setBulk('category')}>Categoría</button>
          <button className="btn btn-danger btn-sm" disabled={!selected.size} onClick={() => setBulk('delete')}>Borrar</button>
        </div>
      )}

      {/* Detalle y cambio de categoría */}
      <Sheet open={!!open} onClose={() => setOpenId(null)} title={open ? open.merchant || open.descriptionRaw : ''}>
        {open && (proposal ? (
          <div className="fade-in">
            <p style={{ marginTop: 0 }}>
              {proposal.affected.length > 0
                ? <>¿Aplicar a los <strong>{proposal.affected.length}</strong> movimientos de «{proposal.label}» y crear una regla?</>
                : <>¿Crear una regla para que los próximos movimientos de «{proposal.label}» vayan a <strong>{cats.get(proposal.rule.categoryId)?.name}</strong>?</>}
            </p>
            <p className="muted" style={{ fontSize: 13 }}>Regla: el concepto contiene «{proposal.rule.pattern}».</p>
            <div className="row">
              <button className="btn btn-ghost grow" onClick={() => { setProposal(null); setOpenId(null); }}>Solo este</button>
              <button className="btn btn-primary grow" onClick={applyRule}>{proposal.affected.length ? 'Aplicar y crear regla' : 'Crear regla'}</button>
            </div>
          </div>
        ) : (
          <TxDetail
            t={open}
            category={open.categoryId ? cats.get(open.categoryId) : undefined}
            accountName={state.accounts.find((a) => a.id === open.accountId)?.name ?? ''}
            categories={state.categories}
            onPick={(id) => pickCategory(open, id)}
            onCreate={(name, kind) => createCategory(name, kind, (c) => pickCategory(open, c.id))}
            onDelete={() => {
              update((s) => deleteTransactions(s, [open.id]));
              setOpenId(null);
              toast('Movimiento borrado.');
            }}
            onNotes={(notes) => update((s) => { const x = s.transactions.find((y) => y.id === open.id); if (x) x.notes = notes || null; })}
          />
        ))}
      </Sheet>

      {/* Acciones masivas */}
      <Sheet open={bulk === 'category'} onClose={() => setBulk(null)} title={`Categoría para ${selected.size} movimientos`}>
        <CategoryPicker
          categories={state.categories}
          value={null}
          onPick={(id) => {
            update((s) => setCategory(s, [...selected], id));
            toast(`${selected.size} movimientos recategorizados.`);
            endSelect();
          }}
          onCreate={(name, kind) =>
            createCategory(name, kind, (c) => {
              update((s) => setCategory(s, [...selected], c.id));
              endSelect();
            })
          }
        />
      </Sheet>
      <Sheet open={bulk === 'delete'} onClose={() => setBulk(null)} title={`¿Borrar ${selected.size} movimientos?`}>
        <p className="muted" style={{ marginTop: 0 }}>No se puede deshacer. Si vuelves a importar el mismo CSV, volverán a aparecer.</p>
        <div className="row">
          <button className="btn btn-ghost grow" onClick={() => setBulk(null)}>Cancelar</button>
          <button className="btn btn-primary grow" style={{ background: 'var(--neg)' }} onClick={() => { update((s) => deleteTransactions(s, [...selected])); toast('Movimientos borrados.'); endSelect(); }}>Borrar</button>
        </div>
      </Sheet>

      <AddSheet open={adding} onClose={() => setAdding(false)} />
    </Shell>
  );
}

function AddButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="icon-btn" style={{ background: 'var(--fill)', color: 'var(--accent)' }} onClick={onClick} aria-label="Añadir movimiento a mano">
      <Icon name="plus" />
    </button>
  );
}

function TxDetail({ t, category, accountName, categories, onPick, onCreate, onDelete, onNotes }: {
  t: Transaction;
  category: Category | undefined;
  accountName: string;
  categories: Category[];
  onPick: (id: string) => void;
  onCreate: (name: string, kind: CategoryKind) => void;
  onDelete: () => void;
  onNotes: (n: string) => void;
}) {
  const [confirmDel, setConfirmDel] = useState(false);
  return (
    <div>
      <div className={`big-number ${t.amount > 0 ? 'pos' : ''}`}>{formatSigned(t.amount)}</div>
      <p className="muted" style={{ margin: '4px 0 16px', fontSize: 14 }}>
        {formatDayMonth(t.date)} {t.date.slice(0, 4)} · {accountName}
        <br />
        <span style={{ wordBreak: 'break-word' }}>{t.descriptionRaw}</span>
        {t.bankCategory && <><br />Banco: {t.bankCategory}</>}
        <br />
        {BY_LABEL[t.categorizedBy]}
        {t.categorizedBy === 'ai' && t.confidence !== null && ` (confianza ${Math.round(t.confidence * 100)} %)`}
        {t.isTransfer && ' · transferencia interna, no cuenta como ingreso ni gasto'}
      </p>
      <CategoryPicker categories={categories} value={category?.id ?? null} onPick={onPick} onCreate={onCreate} preferIncome={t.amount > 0} />
      <div className="field" style={{ marginTop: 16 }}>
        <label className="label" htmlFor="tx-notes">Nota</label>
        <input id="tx-notes" className="input" defaultValue={t.notes ?? ''} onBlur={(e) => onNotes(e.target.value.trim())} placeholder="Opcional" />
      </div>
      {confirmDel ? (
        <div className="row">
          <button className="btn btn-ghost grow" onClick={() => setConfirmDel(false)}>Cancelar</button>
          <button className="btn btn-primary grow" style={{ background: 'var(--neg)' }} onClick={onDelete}>Sí, borrar</button>
        </div>
      ) : (
        <button className="btn btn-danger btn-sm" onClick={() => setConfirmDel(true)}><Icon name="trash" size={16} /> Borrar movimiento</button>
      )}
    </div>
  );
}

function AddSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { state, update, today, toast } = useFinance();
  const [form, setForm] = useState({ date: today, description: '', amount: '', sign: '-' as '-' | '+', accountId: state.accounts[0]?.id ?? '', categoryId: '' });
  const amount = parseAmount(form.amount);
  const valid = form.description.trim() && amount !== null && amount !== 0 && form.accountId;
  const submit = async () => {
    if (!valid) return;
    const value = Math.abs(amount!) * (form.sign === '-' ? -1 : 1);
    const t = await buildManualTransaction(state.categories, { accountId: form.accountId, date: form.date, description: form.description, amount: value, categoryId: form.categoryId || null });
    update((s) => insertManual(s, t));
    toast('Movimiento añadido.');
    setForm((x) => ({ ...x, description: '', amount: '' }));
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title="Nuevo movimiento">
      <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="field">
          <span className="label">Tipo</span>
          <div className="segmented" role="group" aria-label="Tipo">
            <button type="button" aria-pressed={form.sign === '-'} onClick={() => setForm({ ...form, sign: '-' })}>Gasto</button>
            <button type="button" aria-pressed={form.sign === '+'} onClick={() => setForm({ ...form, sign: '+' })}>Ingreso</button>
          </div>
        </div>
        <div className="row">
          <div className="field grow">
            <label className="label" htmlFor="add-amount">Importe (€)</label>
            <input id="add-amount" className="input num" inputMode="decimal" autoFocus value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="12,50" />
          </div>
          <div className="field grow">
            <label className="label" htmlFor="add-date">Fecha</label>
            <input id="add-date" className="input" type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </div>
        </div>
        <div className="field">
          <label className="label" htmlFor="add-desc">Concepto</label>
          <input id="add-desc" className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Comida con amigos" />
        </div>
        <div className="row">
          <div className="field grow">
            <label className="label" htmlFor="add-acc">Cuenta</label>
            <select id="add-acc" className="select" value={form.accountId} onChange={(e) => setForm({ ...form, accountId: e.target.value })}>
              {state.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          <div className="field grow">
            <label className="label" htmlFor="add-cat">Categoría</label>
            <select id="add-cat" className="select" value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })}>
              <option value="">Sin categoría</option>
              {state.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
        </div>
        <button className="btn btn-primary btn-block" disabled={!valid}>Añadir</button>
      </form>
    </Sheet>
  );
}
