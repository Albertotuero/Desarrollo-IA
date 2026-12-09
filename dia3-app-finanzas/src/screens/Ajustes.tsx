import { useMemo, useState } from 'react';
import { useFinance } from '../app/store';
import { Shell } from '../app/Shell';
import { Segmented, Sheet } from '../ui/components';
import type { Account, Category, CategoryRule, MatchType, Theme } from '../lib/types';
import { navigate } from '../app/router';
import { Icon, ICON_NAMES } from '../ui/Icon';
import { CATEGORY_PALETTE, ACCOUNT_COLORS } from '../lib/defaults';
import { accountBalance } from '../lib/finance';
import { ruleMatchCount, deleteCategory, deleteAccount, exportCsv } from '../lib/settings';
import { createRuleAndApply, newCategory } from '../lib/movements';
import { applyDetections, uid } from '../lib/pipeline';
import { parseAmount } from '../lib/csv';
import { formatEUR, formatDayMonth } from '../lib/format';

const COLORS = Object.values(CATEGORY_PALETTE);
const KIND_LABEL: Record<Category['kind'], string> = { expense: 'Gastos', income: 'Ingresos', transfer: 'Especiales', saving: 'Especiales' };
const MATCH_LABEL: Record<MatchType, string> = { contains: 'contiene', starts_with: 'empieza por', equals: 'es igual a' };

export function Ajustes() {
  const { state, update, replace, toast, today } = useFinance();
  const p = state.profile;
  const [confirm, setConfirm] = useState<null | 'demo' | 'all'>(null);
  const [key, setKey] = useState(p.anthropicApiKey ?? '');
  const [editAcc, setEditAcc] = useState<Account | 'new' | null>(null);
  const [editCat, setEditCat] = useState<Category | 'new' | null>(null);
  const [editRule, setEditRule] = useState<CategoryRule | 'new' | null>(null);
  const [csvText, setCsvText] = useState<string | null>(null);
  const hasDemo = state.transactions.some((t) => t.source === 'demo') || state.accounts.some((a) => a.id.startsWith('demo-'));
  const catById = useMemo(() => new Map(state.categories.map((c) => [c.id, c])), [state.categories]);
  const ruleCounts = useMemo(() => new Map(state.rules.map((r) => [r.id, ruleMatchCount(r, state.transactions)])), [state.rules, state.transactions]);
  const templates = state.accounts.filter((a) => a.importMapping);

  const removeDemo = () => {
    update((s) => {
      s.transactions = s.transactions.filter((t) => t.source !== 'demo');
      s.accounts = s.accounts.filter((a) => !a.id.startsWith('demo-'));
      s.loans = s.loans.filter((l) => !l.id.startsWith('demo-'));
      s.goals = s.goals.filter((g) => !g.id.startsWith('demo-'));
    });
    setConfirm(null);
    toast('Datos de ejemplo borrados.');
  };

  const download = () => {
    const csv = exportCsv(state);
    try {
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `movimientos-${today}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      /* algunos visores bloquean descargas: queda la opción de copiar */
    }
  };

  const copy = async () => {
    const csv = exportCsv(state).replace(/^﻿/, '');
    try {
      await navigator.clipboard.writeText(csv);
      toast(`${state.transactions.length} movimientos copiados. Pégalos en una hoja de cálculo.`);
    } catch {
      setCsvText(csv);
    }
  };

  return (
    <Shell route="ajustes" title="Ajustes">
      <div className="settings">
        <nav className="chips settings-nav" aria-label="Secciones de ajustes">
          {['Perfil', 'Formación', 'Cuentas', 'Categorías', 'Reglas', 'Importación', 'Datos'].map((s) => (
            <a key={s} className="fchip" href={`#ajustes`} onClick={(e) => { e.preventDefault(); document.getElementById(`aj-${s}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>{s}</a>
          ))}
        </nav>

        <section className="card" id="aj-Perfil">
          <h2 className="section-title">Perfil</h2>
          <div className="field">
            <label className="label" htmlFor="pname">Nombre</label>
            <input id="pname" className="input" defaultValue={p.displayName} onBlur={(e) => update((s) => void (s.profile.displayName = e.target.value.trim()))} />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <span className="label">Tema</span>
            <Segmented<Theme> label="Tema" value={p.theme} onChange={(v) => update((s) => void (s.profile.theme = v))}
              options={[{ value: 'light', label: 'Claro' }, { value: 'dark', label: 'Oscuro' }, { value: 'system', label: 'Sistema' }]} />
          </div>
        </section>

        <section className="card" id="aj-Formación">
          <h2 className="section-title">Formación</h2>
          <Slider id="em" label="Colchón de emergencia" value={p.emergencyMonths} min={0} max={12} format={(v) => `${v} ${v === 1 ? 'mes' : 'meses'}`} onChange={(v) => update((s) => void (s.profile.emergencyMonths = v))} />
          <Slider id="tp" label="Ahorro destinado a formación" value={Math.round(p.trainingPct * 100)} min={0} max={50} step={5} format={(v) => `${v} %`} onChange={(v) => update((s) => void (s.profile.trainingPct = v / 100))} />
          <Slider id="cm" label="Tope del remanente acumulado" value={p.trainingCarryMonths} min={0} max={12} format={(v) => `${v} ${v === 1 ? 'mes' : 'meses'} de presupuesto`} onChange={(v) => update((s) => void (s.profile.trainingCarryMonths = v))} />
          <h3 className="label" style={{ margin: '8px 0' }}>Categorización con Claude</h3>
          <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>
            Lo que no cubren tus reglas, el diccionario ni la categoría del banco se envía a Claude (solo concepto, importe y categoría del banco). La clave se guarda únicamente en este navegador.
          </p>
          <div className="row">
            <input className="input grow" type="password" autoComplete="off" placeholder="sk-ant-…" value={key} onChange={(e) => setKey(e.target.value)} aria-label="Clave de la API de Anthropic" />
            <button className="btn btn-secondary" onClick={() => { update((s) => void (s.profile.anthropicApiKey = key.trim() || null)); toast(key.trim() ? 'Clave guardada.' : 'Clave eliminada.'); }}>
              <Icon name="key" size={18} /> Guardar
            </button>
          </div>
        </section>

        <section className="card" id="aj-Cuentas">
          <Head title="Cuentas" onAdd={() => setEditAcc('new')} addLabel="Añadir cuenta" />
          <ul className="list">
            {state.accounts.map((a) => (
              <li key={a.id}>
                <button className="tx-row" style={{ padding: '10px 0' }} onClick={() => setEditAcc(a)}>
                  <span className="dot" style={{ background: a.color }} />
                  <span className="tx-main">
                    <span className="tx-title ellipsis">{a.name}{a.archived && <span className="muted"> · archivada</span>}</span>
                    <span className="tx-sub">{a.bank}{a.currentBalanceDate && ` · saldo del CSV a ${formatDayMonth(a.currentBalanceDate)}`}</span>
                  </span>
                  <span className="num tx-amount">{formatEUR(accountBalance(a, state.transactions))}</span>
                  <Icon name="chevron-right" size={18} className="muted" />
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="card" id="aj-Categorías">
          <Head title="Categorías" onAdd={() => setEditCat('new')} addLabel="Añadir categoría" />
          {(['expense', 'income', 'special'] as const).map((k) => (
            <div key={k}>
              <div className="label" style={{ margin: '12px 0 4px' }}>{k === 'special' ? 'Especiales' : KIND_LABEL[k]}</div>
              <div className="cat-grid">
                {state.categories.filter((c) => (k === 'special' ? c.kind === 'transfer' || c.kind === 'saving' : c.kind === k)).sort((a, b) => a.sortOrder - b.sortOrder).map((c) => (
                  <button key={c.id} className="cat-option" onClick={() => setEditCat(c)}>
                    <span className="icon-circle" style={{ background: `color-mix(in srgb, ${c.color} 16%, transparent)`, color: c.color, width: 28, height: 28 }}><Icon name={c.icon} size={15} /></span>
                    <span className="ellipsis">{c.name}</span>
                    {c.isFixed && <span className="fixed-tag">fijo</span>}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </section>

        <section className="card" id="aj-Reglas">
          <Head title="Reglas" onAdd={() => setEditRule('new')} addLabel="Añadir regla" />
          {state.rules.length ? (
            <ul className="list">
              {[...state.rules].sort((a, b) => b.priority - a.priority).map((r) => (
                <li key={r.id}>
                  <button className="tx-row" style={{ padding: '10px 0' }} onClick={() => setEditRule(r)}>
                    <span className="tx-main">
                      <span className="tx-title ellipsis">Si el concepto {MATCH_LABEL[r.matchType]} «{r.pattern}»</span>
                      <span className="tx-sub">→ {catById.get(r.categoryId)?.name ?? 'categoría borrada'}</span>
                    </span>
                    <span className="muted num" style={{ fontSize: 13, flex: 'none' }}>{ruleCounts.get(r.id) ?? 0} coinciden</span>
                    <Icon name="chevron-right" size={18} className="muted" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted" style={{ margin: 0 }}>Se crean al corregir una categoría en Movimientos, o desde aquí.</p>
          )}
        </section>

        <section className="card" id="aj-Importación">
          <h2 className="section-title">Plantillas de importación</h2>
          {templates.length ? (
            <ul className="list">
              {templates.map((a) => (
                <li key={a.id} className="list-row">
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block' }}>{a.name} <span className="muted">· {a.bank}</span></span>
                    <span className="muted ellipsis" style={{ display: 'block', fontSize: 13 }}>{a.importMapping!.signature.split('|').filter(Boolean).join(' · ')}</span>
                  </span>
                  <button className="btn btn-ghost btn-sm" onClick={() => { update((s) => void (s.accounts.find((x) => x.id === a.id)!.importMapping = null)); toast('Plantilla borrada. La próxima importación pedirá revisar las columnas.'); }}>Olvidar</button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted" style={{ margin: 0 }}>Se guardan solas la primera vez que importas un CSV en cada cuenta.</p>
          )}
        </section>

        <section className="card" id="aj-Datos">
          <h2 className="section-title">Datos</h2>
          <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>Exporta tus {state.transactions.length} movimientos a CSV (separador «;», decimales con coma, se abre en Excel o Numbers).</p>
          <div className="row" style={{ flexWrap: 'wrap', marginBottom: 16 }}>
            <button className="btn btn-secondary" onClick={download}><Icon name="download" size={18} /> Descargar CSV</button>
            <button className="btn btn-ghost" onClick={copy}>Copiar como texto</button>
          </div>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {hasDemo && <button className="btn btn-danger" onClick={() => setConfirm('demo')}>Borrar datos de ejemplo</button>}
            <button className="btn btn-danger" onClick={() => setConfirm('all')}>Borrar todos los datos</button>
          </div>
          <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Todo vive en este navegador. Si borras los datos del navegador, se pierden: exporta de vez en cuando.</p>
        </section>
      </div>

      <Sheet open={confirm !== null} onClose={() => setConfirm(null)} title={confirm === 'all' ? '¿Borrar todos los datos?' : '¿Borrar los datos de ejemplo?'}>
        <p className="muted" style={{ marginTop: 0 }}>
          {confirm === 'all' ? 'Se eliminan cuentas, movimientos, préstamos y ajustes de este navegador. No se puede deshacer.' : 'Se eliminan las cuentas, movimientos, préstamo y objetivo de ejemplo. Lo que hayas importado tú se queda.'}
        </p>
        <div className="row">
          <button className="btn btn-ghost grow" onClick={() => setConfirm(null)}>Cancelar</button>
          <button className="btn btn-primary grow" style={{ background: 'var(--neg)' }} onClick={confirm === 'all' ? () => { replace(null); setConfirm(null); navigate('inicio'); } : removeDemo}>Borrar</button>
        </div>
      </Sheet>

      <Sheet open={csvText !== null} onClose={() => setCsvText(null)} title="Tus movimientos en CSV">
        <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>Selecciona todo el texto y cópialo.</p>
        <textarea className="input" readOnly style={{ height: 240, padding: 12, fontFamily: 'ui-monospace, monospace', fontSize: 12 }} value={csvText ?? ''} onFocus={(e) => e.currentTarget.select()} />
      </Sheet>

      {editAcc && <AccountSheet value={editAcc} onClose={() => setEditAcc(null)} />}
      {editCat && <CategorySheet value={editCat} onClose={() => setEditCat(null)} />}
      {editRule && <RuleSheet value={editRule} onClose={() => setEditRule(null)} />}
    </Shell>
  );
}

function Head({ title, onAdd, addLabel }: { title: string; onAdd: () => void; addLabel: string }) {
  return (
    <div className="row" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
      <h2 className="section-title" style={{ margin: 0 }}>{title}</h2>
      <button className="btn btn-ghost btn-sm" onClick={onAdd} aria-label={addLabel}><Icon name="plus" size={16} /> Añadir</button>
    </div>
  );
}

function ColorPicker({ value, onChange, colors = COLORS }: { value: string; onChange: (c: string) => void; colors?: string[] }) {
  return (
    <div className="swatches" role="radiogroup" aria-label="Color">
      {colors.map((c) => (
        <button key={c} type="button" role="radio" aria-checked={c === value} aria-label={c} className="swatch" style={{ background: c }} onClick={() => onChange(c)}>
          {c === value && <Icon name="check" size={14} />}
        </button>
      ))}
    </div>
  );
}

function ConfirmDelete({ label, onConfirm, warning }: { label: string; onConfirm: () => void; warning?: string }) {
  const [on, setOn] = useState(false);
  return on ? (
    <div style={{ marginTop: 12 }}>
      {warning && <p className="muted" style={{ fontSize: 14 }}>{warning}</p>}
      <div className="row">
        <button type="button" className="btn btn-ghost grow" onClick={() => setOn(false)}>Cancelar</button>
        <button type="button" className="btn btn-primary grow" style={{ background: 'var(--neg)' }} onClick={onConfirm}>Sí, borrar</button>
      </div>
    </div>
  ) : (
    <button type="button" className="btn btn-danger btn-sm" style={{ marginTop: 12 }} onClick={() => setOn(true)}><Icon name="trash" size={16} /> {label}</button>
  );
}

function AccountSheet({ value, onClose }: { value: Account | 'new'; onClose: () => void }) {
  const { state, update, toast, today } = useFinance();
  const a = value === 'new' ? null : value;
  const es = (n: number) => String(n).replace('.', ',');
  const [f, setF] = useState({
    name: a?.name ?? '', bank: a?.bank ?? '', balance: a ? es(a.initialBalance) : '', date: a?.initialBalanceDate && a.initialBalanceDate > '1990-01-01' ? a.initialBalanceDate : today,
    color: a?.color ?? ACCOUNT_COLORS[state.accounts.length % ACCOUNT_COLORS.length], archived: a?.archived ?? false,
  });
  const bal = parseAmount(f.balance || '0');
  const n = a ? state.transactions.filter((t) => t.accountId === a.id).length : 0;
  return (
    <Sheet open onClose={onClose} title={a ? 'Editar cuenta' : 'Nueva cuenta'}>
      <form onSubmit={(e) => {
        e.preventDefault();
        if (!f.name.trim() || bal === null) return;
        update((s) => {
          const data = { name: f.name.trim(), bank: f.bank.trim() || 'Banco', initialBalance: bal, initialBalanceDate: f.date, color: f.color, archived: f.archived };
          if (a) Object.assign(s.accounts.find((x) => x.id === a.id)!, data);
          else s.accounts.push({ id: uid(), currentBalance: null, currentBalanceDate: null, importMapping: null, ...data });
        });
        toast(a ? 'Cuenta actualizada.' : 'Cuenta añadida.');
        onClose();
      }}>
        <div className="row">
          <div className="field grow"><label className="label" htmlFor="an">Nombre</label><input id="an" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="field grow"><label className="label" htmlFor="ab">Banco</label><input id="ab" className="input" value={f.bank} onChange={(e) => setF({ ...f, bank: e.target.value })} /></div>
        </div>
        <div className="row">
          <div className="field grow"><label className="label" htmlFor="asb">Saldo inicial (€)</label><input id="asb" className="input num" inputMode="decimal" value={f.balance} onChange={(e) => setF({ ...f, balance: e.target.value })} /></div>
          <div className="field grow"><label className="label" htmlFor="asd">A fecha de</label><input id="asd" className="input" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
        </div>
        {a?.currentBalanceDate && <p className="muted" style={{ fontSize: 13, marginTop: -6 }}>Esta cuenta usa el saldo de su último CSV ({formatEUR(a.currentBalance ?? 0)} a {formatDayMonth(a.currentBalanceDate)}); el saldo inicial solo cuenta si importas sin columna de saldo.</p>}
        <div className="field"><span className="label">Color</span><ColorPicker value={f.color} onChange={(c) => setF({ ...f, color: c })} /></div>
        {a && (
          <label className="row" style={{ marginBottom: 16, cursor: 'pointer' }}>
            <input type="checkbox" checked={f.archived} onChange={(e) => setF({ ...f, archived: e.target.checked })} style={{ width: 20, height: 20, accentColor: 'var(--accent)' }} />
            Archivar (no suma en el patrimonio ni aparece al importar)
          </label>
        )}
        <button className="btn btn-primary btn-block" disabled={!f.name.trim() || bal === null}>{a ? 'Guardar' : 'Añadir cuenta'}</button>
        {a && state.accounts.length > 1 && (
          <ConfirmDelete label="Borrar cuenta" warning={`Se borran también sus ${n} movimientos.`} onConfirm={() => { update((s) => deleteAccount(s, a.id)); toast('Cuenta borrada.'); onClose(); }} />
        )}
      </form>
    </Sheet>
  );
}

function CategorySheet({ value, onClose }: { value: Category | 'new'; onClose: () => void }) {
  const { state, update, toast } = useFinance();
  const c = value === 'new' ? null : value;
  const [f, setF] = useState({ name: c?.name ?? '', color: c?.color ?? COLORS[state.categories.length % COLORS.length], icon: c?.icon ?? 'wallet', isFixed: c?.isFixed ?? false, kind: c?.kind ?? ('expense' as Category['kind']) });
  const used = c ? state.transactions.filter((t) => t.categoryId === c.id).length : 0;
  return (
    <Sheet open onClose={onClose} title={c ? 'Editar categoría' : 'Nueva categoría'}>
      <form onSubmit={(e) => {
        e.preventDefault();
        if (!f.name.trim()) return;
        update((s) => {
          if (c) Object.assign(s.categories.find((x) => x.id === c.id)!, { name: f.name.trim(), color: f.color, icon: f.icon, isFixed: f.isFixed });
          else s.categories.push({ ...newCategory(s.categories.length, f.name, f.kind), color: f.color, icon: f.icon, isFixed: f.isFixed });
        });
        toast(c ? 'Categoría actualizada.' : 'Categoría añadida.');
        onClose();
      }}>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <span className="icon-circle" style={{ width: 44, height: 44, marginBottom: 16, background: `color-mix(in srgb, ${f.color} 16%, transparent)`, color: f.color }}><Icon name={f.icon} size={22} /></span>
          <div className="field grow"><label className="label" htmlFor="cn">Nombre</label><input id="cn" className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
        </div>
        {!c && (
          <div className="field"><span className="label">Tipo</span>
            <Segmented label="Tipo" value={f.kind} onChange={(k) => setF({ ...f, kind: k })} options={[{ value: 'expense', label: 'Gasto' }, { value: 'income', label: 'Ingreso' }, { value: 'saving', label: 'Ahorro' }]} />
          </div>
        )}
        <div className="field"><span className="label">Color</span><ColorPicker value={f.color} onChange={(col) => setF({ ...f, color: col })} /></div>
        <div className="field">
          <span className="label">Icono</span>
          <div className="icon-grid" role="radiogroup" aria-label="Icono">
            {ICON_NAMES.filter((n) => !['x', 'chevron-left', 'chevron-right', 'search', 'check', 'settings', 'upload', 'download', 'key', 'help', 'trash', 'grid', 'list', 'plus'].includes(n)).map((n) => (
              <button key={n} type="button" role="radio" aria-checked={n === f.icon} aria-label={n} className="icon-pick" onClick={() => setF({ ...f, icon: n })}><Icon name={n} size={18} /></button>
            ))}
          </div>
        </div>
        {f.kind === 'expense' && (
          <label className="row" style={{ marginBottom: 16, cursor: 'pointer' }}>
            <input type="checkbox" checked={f.isFixed} onChange={(e) => setF({ ...f, isFixed: e.target.checked })} style={{ width: 20, height: 20, accentColor: 'var(--accent)' }} />
            Gasto fijo (cuenta para el colchón de emergencia)
          </label>
        )}
        <button className="btn btn-primary btn-block" disabled={!f.name.trim()}>{c ? 'Guardar' : 'Añadir categoría'}</button>
        {c && c.kind !== 'transfer' && (
          <ConfirmDelete label="Borrar categoría" warning={used ? `${used} movimientos quedarán sin categoría, en «Revisar».` : undefined} onConfirm={() => { update((s) => deleteCategory(s, c.id)); toast('Categoría borrada.'); onClose(); }} />
        )}
      </form>
    </Sheet>
  );
}

function RuleSheet({ value, onClose }: { value: CategoryRule | 'new'; onClose: () => void }) {
  const { state, update, toast } = useFinance();
  const r = value === 'new' ? null : value;
  const [f, setF] = useState({ pattern: r?.pattern ?? '', matchType: r?.matchType ?? ('contains' as MatchType), categoryId: r?.categoryId ?? state.categories[0]?.id ?? '' });
  const count = useMemo(() => (f.pattern.trim() ? ruleMatchCount({ id: '', createdAt: '', priority: 0, ...f }, state.transactions) : 0), [f, state.transactions]);
  return (
    <Sheet open onClose={onClose} title={r ? 'Editar regla' : 'Nueva regla'}>
      <form onSubmit={(e) => {
        e.preventDefault();
        if (!f.pattern.trim()) return;
        let n = 0;
        update((s) => {
          if (r) s.rules = s.rules.filter((x) => x.id !== r.id);
          n = createRuleAndApply(s, { pattern: f.pattern.trim(), matchType: f.matchType, categoryId: f.categoryId, priority: r?.priority ?? 10 });
        });
        toast(`Regla guardada${n ? ` y aplicada a ${n} movimientos` : ''}.`);
        onClose();
      }}>
        <div className="field"><span className="label">Si el concepto…</span>
          <Segmented<MatchType> label="Tipo de coincidencia" value={f.matchType} onChange={(m) => setF({ ...f, matchType: m })} options={[{ value: 'contains', label: 'contiene' }, { value: 'starts_with', label: 'empieza por' }, { value: 'equals', label: 'es igual a' }]} />
        </div>
        <div className="field"><label className="label" htmlFor="rp">Texto</label><input id="rp" className="input" value={f.pattern} onChange={(e) => setF({ ...f, pattern: e.target.value })} placeholder="mercadona" /></div>
        <div className="field"><label className="label" htmlFor="rc">…va a la categoría</label>
          <select id="rc" className="select" value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}>
            {state.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <p className="muted" style={{ fontSize: 14 }}>{count} movimientos coinciden ahora. Los que corregiste a mano no se tocan.</p>
        <button className="btn btn-primary btn-block" disabled={!f.pattern.trim()}>{r ? 'Guardar y aplicar' : 'Crear y aplicar'}</button>
        {r && <ConfirmDelete label="Borrar regla" onConfirm={() => { update((s) => { s.rules = s.rules.filter((x) => x.id !== r.id); applyDetections(s); }); toast('Regla borrada.'); onClose(); }} />}
      </form>
    </Sheet>
  );
}

function Slider({ id, label, value, min, max, step = 1, format, onChange }: { id: string; label: string; value: number; min: number; max: number; step?: number; format: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <div className="field">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <label className="label" htmlFor={id}>{label}</label>
        <strong className="num">{format(value)}</strong>
      </div>
      <input id={id} className="range" type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}
