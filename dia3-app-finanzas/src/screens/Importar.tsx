import { useEffect, useMemo, useRef, useState } from 'react';
import { useFinance } from '../app/store';
import { Shell } from '../app/Shell';
import { useImportFile } from '../app/importContext';
import { navigate } from '../app/router';
import { analyzeCsv, applyMapping, latestBalance, headerSignature, type CsvAnalysis, type ParsedRow, type RowError } from '../lib/csv';
import { planImport, categorizeBatch, applyDetections, uid } from '../lib/pipeline';
import { fromAi } from '../lib/categorize';
import { categorizeAllWithClaude } from '../lib/ai';
import { sampleCsv } from '../lib/demo';
import { categoryMap } from '../lib/finance';
import { ACCOUNT_COLORS } from '../lib/defaults';
import { formatEUR, formatDayMonth, formatSigned } from '../lib/format';
import type { Account, ImportBatch, ImportMapping, Transaction } from '../lib/types';
import { Icon } from '../ui/Icon';
import { CategoryChip } from '../ui/CategoryChip';
import { Progress, useCountUp } from '../ui/components';

type Step = 'pick' | 'map' | 'preview' | 'run' | 'done';
const NEW = '__new__';
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Preview {
  rows: ParsedRow[];
  errors: RowError[];
  toInsert: Transaction[];
  duplicates: number;
}

export function Importar() {
  const { state, update, toast, today } = useFinance();
  const { pending, setPending } = useImportFile();
  const fileInput = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>('pick');
  const [filename, setFilename] = useState('');
  const [analysis, setAnalysis] = useState<CsvAnalysis | null>(null);
  const [mapping, setMapping] = useState<ImportMapping | null>(null);
  const [accountId, setAccountId] = useState<string>(state.accounts.find((a) => !a.archived)?.id ?? NEW);
  const [newAcc, setNewAcc] = useState({ name: '', bank: '' });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [live, setLive] = useState<Transaction[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0, phase: '' });
  const [aiNote, setAiNote] = useState<string | null>(null);

  const cats = useMemo(() => categoryMap(state.categories), [state.categories]);
  const accounts = state.accounts.filter((a) => !a.archived);

  // ---------- 1. Leer archivo ----------

  const readBytes = async (bytes: Uint8Array, name: string) => {
    const a = analyzeCsv(bytes);
    if (a.dataStart >= a.rows.length) {
      toast('No encuentro movimientos en ese archivo. ¿Es el CSV del banco?');
      return;
    }
    setFilename(name);
    setAnalysis(a);
    const sig = headerSignature(a.headers);
    // ¿Alguna cuenta ya tiene esta plantilla? Entonces se salta el mapeo.
    const known = accounts.find((acc) => acc.importMapping?.signature === sig);
    const map = known?.importMapping ?? a.mapping;
    setMapping(map ?? { signature: sig, date: 0, description: 1, amount: 2 });
    if (known) setAccountId(known.id);
    if (known && map) await buildPreview(a, map, known.id, name);
    else setStep('map');
  };

  const readFile = async (f: File) => {
    if (f.size > 15 * 1024 * 1024) return toast('El archivo es demasiado grande (máx. 15 MB).');
    readBytes(new Uint8Array(await f.arrayBuffer()), f.name);
  };

  useEffect(() => {
    if (pending) {
      readFile(pending);
      setPending(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pending]);

  const useSample = () => readBytes(new TextEncoder().encode(sampleCsv(today)), 'ejemplo-banco.csv');

  const downloadSample = () => {
    const url = URL.createObjectURL(new Blob([sampleCsv(today)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ejemplo-banco.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // ---------- 2. Mapeo → vista previa ----------

  const resolveAccount = (id: string): Account => {
    if (id !== NEW) return state.accounts.find((a) => a.id === id)!;
    return {
      id: uid(),
      name: newAcc.name.trim() || 'Nueva cuenta',
      bank: newAcc.bank.trim() || 'Banco',
      initialBalance: 0,
      initialBalanceDate: '1990-01-01',
      currentBalance: null,
      currentBalanceDate: null,
      color: ACCOUNT_COLORS[state.accounts.length % ACCOUNT_COLORS.length],
      importMapping: null,
      archived: false,
    };
  };
  const pendingAccount = useRef<Account | null>(null);

  const buildPreview = async (a: CsvAnalysis, map: ImportMapping, accId: string, name = filename) => {
    const account = resolveAccount(accId);
    pendingAccount.current = account;
    const { rows, errors } = applyMapping(a.rows, a.dataStart, map);
    if (!rows.length) {
      toast('Con estas columnas no salen movimientos. Revisa la fecha y el importe.');
      setStep('map');
      return;
    }
    const existing = new Set(state.transactions.filter((t) => t.accountId === account.id).map((t) => t.hash));
    const plan = await planImport(rows, account, existing, name || 'archivo.csv');
    setPreview({ rows, errors, toInsert: plan.toInsert, duplicates: plan.duplicates.length });
    batchRef.current = plan.batch;
    setStep('preview');
  };
  const batchRef = useRef<ImportBatch | null>(null);

  // ---------- 3. Importar y categorizar en directo ----------

  const run = async () => {
    if (!preview || !mapping || !analysis) return;
    const account = pendingAccount.current!;
    const isNew = !state.accounts.some((a) => a.id === account.id);
    const txs = preview.toInsert.map((t) => ({ ...t, needsReview: true }));
    const lb = latestBalance(preview.rows);
    const batch = batchRef.current!;

    // Inserta ya (sin categoría) para no perder nada si se sale de la pantalla.
    update((s) => {
      const acc = isNew ? account : s.accounts.find((a) => a.id === account.id)!;
      acc.importMapping = { ...mapping, signature: headerSignature(analysis.headers) };
      if (lb && (!acc.currentBalanceDate || lb.date >= acc.currentBalanceDate)) {
        acc.currentBalance = lb.balance;
        acc.currentBalanceDate = lb.date;
      }
      if (isNew) s.accounts.push(acc);
      s.transactions.push(...txs);
      s.importBatches.push(batch);
    });

    setStep('run');
    const sorted = [...txs].sort((a, b) => b.date.localeCompare(a.date));
    setLive(sorted.map((t) => ({ ...t })));

    // Capas 1–2 con animación sobria: cada fila pasa de "Sin categoría" a su categoría.
    const working = sorted.map((t) => ({ ...t }));
    const pendingAi = categorizeBatch(working, state.rules, state.categories);
    const pendingIds = new Set(pendingAi.map((t) => t.id));
    // ~60 actualizaciones de pantalla como máximo, en unos 2 segundos, sea cual sea el tamaño del archivo.
    const chunk = Math.max(1, Math.ceil(working.length / 60));
    const delay = reduced() ? 0 : Math.max(20, Math.min(60, 2000 / Math.ceil(working.length / chunk)));
    setProgress({ done: 0, total: working.length, phase: 'Categorizando' });
    let doneCount = 0;
    for (let i = 0; i < working.length; i += chunk) {
      if (delay) await sleep(delay);
      const slice = working.slice(i, i + chunk);
      for (const t of slice) if (!pendingIds.has(t.id)) { t.needsReview = false; doneCount++; }
      const byId = new Map(slice.map((t) => [t.id, t]));
      setLive((xs) => xs.map((x) => (byId.has(x.id) ? { ...byId.get(x.id)! } : x)));
      setProgress((p) => ({ ...p, done: doneCount }));
    }

    // Capa 3: Claude.
    const key = state.profile.anthropicApiKey;
    if (pendingAi.length && key) {
      setProgress((p) => ({ ...p, phase: `Preguntando a Claude por ${pendingAi.length}` }));
      const names = state.categories.map((c) => c.name);
      const { error } = await categorizeAllWithClaude(
        pendingAi.map((t) => ({ id: t.id, description: t.descriptionRaw, amount: t.amount, bankCategory: t.bankCategory })),
        names,
        key,
        (results) => {
          for (const r of results) {
            const t = working.find((x) => x.id === r.id);
            if (!t) continue;
            Object.assign(t, fromAi(state.categories, r, t.merchant));
            pendingIds.delete(t.id);
            setLive((xs) => xs.map((x) => (x.id === t.id ? { ...t } : x)));
          }
          setProgress((p) => ({ ...p, done: working.length - pendingIds.size }));
        },
      );
      if (error) setAiNote(error.message);
    } else if (pendingAi.length) {
      setAiNote(`${pendingAi.length} sin categoría. Añade tu clave de Claude en Ajustes para que se categoricen solos.`);
    }

    // Guarda categorías y detecciones (transferencias, préstamos, recurrentes).
    update((s) => {
      const byId = new Map(working.map((t) => [t.id, t]));
      s.transactions = s.transactions.map((t) => byId.get(t.id) ?? t);
      applyDetections(s);
    });
    setProgress((p) => ({ ...p, done: working.length - pendingIds.size, phase: 'Listo' }));
    await sleep(reduced() ? 0 : 400);
    setStep('done');
  };

  // ---------- Render ----------

  return (
    <Shell route="importar" title="Importar">
      {step === 'pick' && (
        <div className="grid" style={{ maxWidth: 720 }}>
          <button className="dropzone fade-in" onClick={() => fileInput.current?.click()}>
            <Icon name="upload" size={32} />
            <strong>Elige el CSV de tu banco</strong>
            <span className="muted">o arrástralo a cualquier pantalla</span>
          </button>
          <input
            ref={fileInput}
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) readFile(f);
              e.target.value = '';
            }}
          />
          <div className="card">
            <h2 className="section-title">¿Sin CSV a mano?</h2>
            <p className="muted" style={{ marginTop: 0 }}>
              Prueba con un CSV de ejemplo estilo banco español: separador «;», decimales con coma y dos líneas de cabecera basura.
            </p>
            <div className="row" style={{ flexWrap: 'wrap' }}>
              <button className="btn btn-secondary" onClick={useSample}>Usar CSV de ejemplo</button>
              <button className="btn btn-ghost" onClick={downloadSample}>
                <Icon name="download" size={18} /> Descargar CSV de ejemplo
              </button>
            </div>
          </div>
          <p className="muted" style={{ fontSize: 13 }}>
            Funciona con BBVA, Santander, CaixaBank, ING, Revolut y la mayoría de bancos. Los datos no salen de este navegador.
          </p>
        </div>
      )}

      {step === 'map' && analysis && mapping && (
        <MapStep
          analysis={analysis}
          mapping={mapping}
          setMapping={setMapping}
          accounts={accounts}
          accountId={accountId}
          setAccountId={setAccountId}
          newAcc={newAcc}
          setNewAcc={setNewAcc}
          onBack={() => setStep('pick')}
          onNext={() => buildPreview(analysis, mapping, accountId)}
        />
      )}

      {step === 'preview' && preview && (
        <div className="grid fade-in" style={{ maxWidth: 820 }}>
          <div className="card">
            <h2 className="section-title">{filename} → {pendingAccount.current?.name}</h2>
            <p className="big-number" style={{ margin: '0 0 4px' }}>
              {preview.toInsert.length} movimientos
            </p>
            <p className="muted" style={{ margin: 0 }}>
              {preview.duplicates > 0 ? `${preview.duplicates} duplicados se ignorarán` : 'Ningún duplicado'}
              {preview.errors.length > 0 && ` · ${preview.errors.length} filas sin leer`}
            </p>
          </div>
          <div className="card" style={{ padding: '8px 20px' }}>
            <ul className="list">
              {preview.rows.slice(0, 10).map((r) => (
                <li key={r.line} className="list-row">
                  <span className="muted num" style={{ width: 56, flex: 'none' }}>{formatDayMonth(r.date)}</span>
                  <span style={{ flex: 1, minWidth: 0 }} className="ellipsis">{r.description}</span>
                  <span className={`num ${r.amount > 0 ? 'pos' : ''}`} style={{ flex: 'none' }}>{formatSigned(r.amount)}</span>
                </li>
              ))}
            </ul>
            {preview.rows.length > 10 && <p className="muted" style={{ fontSize: 13 }}>y {preview.rows.length - 10} más…</p>}
          </div>
          <div className="row">
            <button className="btn btn-ghost" onClick={() => setStep('map')}>Ajustar columnas</button>
            <button className="btn btn-primary grow" disabled={!preview.toInsert.length} onClick={run}>
              {preview.toInsert.length ? `Importar ${preview.toInsert.length} movimientos` : 'Nada nuevo que importar'}
            </button>
          </div>
        </div>
      )}

      {(step === 'run' || step === 'done') && (
        <RunView
          live={live}
          cats={cats}
          progress={progress}
          done={step === 'done'}
          aiNote={aiNote}
          onAgain={() => {
            setStep('pick');
            setPreview(null);
            setAiNote(null);
          }}
        />
      )}
    </Shell>
  );
}


// ---------- Paso de mapeo ----------

function MapStep(props: {
  analysis: CsvAnalysis;
  mapping: ImportMapping;
  setMapping: (m: ImportMapping) => void;
  accounts: Account[];
  accountId: string;
  setAccountId: (id: string) => void;
  newAcc: { name: string; bank: string };
  setNewAcc: (v: { name: string; bank: string }) => void;
  onBack: () => void;
  onNext: () => void;
}) {
  const { analysis: a, mapping: m, setMapping } = props;
  const twoCols = m.amount === undefined;
  const sample = a.rows.slice(a.dataStart, a.dataStart + 3);
  const opts = a.headers.map((h, i) => ({ i, label: `${h || `Columna ${i + 1}`} — ${sample[0]?.[i] ?? ''}`.slice(0, 60) }));
  const set = (patch: Partial<ImportMapping>) => setMapping({ ...m, ...patch });

  const select = (id: string, label: string, value: number | undefined, onChange: (v: number | undefined) => void, optional = false) => (
    <div className="field">
      <label className="label" htmlFor={id}>{label}</label>
      <select id={id} className="select" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}>
        {optional && <option value="">— Ninguna —</option>}
        {opts.map((o) => <option key={o.i} value={o.i}>{o.label}</option>)}
      </select>
    </div>
  );

  const canGo = props.accountId !== NEW || props.newAcc.name.trim();

  return (
    <div className="grid fade-in" style={{ maxWidth: 720 }}>
      <div className="card">
        <h2 className="section-title">Columnas</h2>
        <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>
          Las hemos detectado solas. Revísalas una vez: se guardan como plantilla de esta cuenta.
        </p>
        {select('m-date', 'Fecha', m.date, (v) => set({ date: v ?? 0 }))}
        {select('m-desc', 'Concepto', m.description, (v) => set({ description: v ?? 0 }))}
        <div className="field">
          <span className="label">Importe</span>
          <div className="segmented" role="group" aria-label="Formato del importe">
            <button type="button" aria-pressed={!twoCols} onClick={() => set({ amount: m.amount ?? m.debit ?? 0, debit: undefined, credit: undefined })}>Una columna con signo</button>
            <button type="button" aria-pressed={twoCols} onClick={() => set({ amount: undefined, debit: m.debit ?? m.amount ?? 0, credit: m.credit ?? 0 })}>Cargo y abono</button>
          </div>
        </div>
        {twoCols ? (
          <div className="row">
            <div className="grow">{select('m-debit', 'Cargo (gastos)', m.debit, (v) => set({ debit: v }))}</div>
            <div className="grow">{select('m-credit', 'Abono (ingresos)', m.credit, (v) => set({ credit: v }))}</div>
          </div>
        ) : (
          select('m-amount', 'Importe', m.amount, (v) => set({ amount: v ?? 0 }))
        )}
        {select('m-bal', 'Saldo (opcional)', m.balance, (v) => set({ balance: v }), true)}
      </div>

      <div className="card">
        <h2 className="section-title">Cuenta destino</h2>
        <select className="select" aria-label="Cuenta destino" value={props.accountId} onChange={(e) => props.setAccountId(e.target.value)}>
          {props.accounts.map((acc) => <option key={acc.id} value={acc.id}>{acc.name} · {acc.bank}</option>)}
          <option value={NEW}>Nueva cuenta…</option>
        </select>
        {props.accountId === NEW && (
          <div className="row" style={{ marginTop: 12 }}>
            <input className="input grow" placeholder="Nombre de la cuenta" aria-label="Nombre de la cuenta" value={props.newAcc.name} onChange={(e) => props.setNewAcc({ ...props.newAcc, name: e.target.value })} />
            <input className="input grow" placeholder="Banco" aria-label="Banco" value={props.newAcc.bank} onChange={(e) => props.setNewAcc({ ...props.newAcc, bank: e.target.value })} />
          </div>
        )}
      </div>

      <div className="row">
        <button className="btn btn-ghost" onClick={props.onBack}>Atrás</button>
        <button className="btn btn-primary grow" disabled={!canGo} onClick={props.onNext}>Ver vista previa</button>
      </div>
    </div>
  );
}

// ---------- Categorización en directo y resumen ----------

function RunView({ live, cats, progress, done, aiNote, onAgain }: {
  live: Transaction[];
  cats: ReturnType<typeof categoryMap>;
  progress: { done: number; total: number; phase: string };
  done: boolean;
  aiNote: string | null;
  onAgain: () => void;
}) {
  const neutral = (t: Transaction) => ['transfer', 'saving'].includes(cats.get(t.categoryId ?? '')?.kind ?? '') || t.isTransfer;
  const income = live.filter((t) => t.amount > 0 && !neutral(t)).reduce((a, t) => a + t.amount, 0);
  const expenses = live.filter((t) => t.amount < 0 && !neutral(t)).reduce((a, t) => a - t.amount, 0);
  const categorized = live.filter((t) => t.categoryId).length;
  const doubtful = live.filter((t) => !t.categoryId || t.needsReview).length;
  const pct = live.length ? categorized / live.length : 0;
  const shownPct = useCountUp(done ? pct * 100 : 0, 900);

  return (
    <div className="grid" style={{ maxWidth: 820 }}>
      {done ? (
        <div className="card card-hero fade-in">
          <h2 className="section-title">Importación completada</h2>
          <div className="hero-number">{Math.round(shownPct)} %</div>
          <p className="muted" style={{ margin: '6px 0 20px' }}>categorizado automáticamente</p>
          <div className="metrics" style={{ gridTemplateColumns: 'repeat(2, minmax(0,1fr))' }}>
            <div>
              <div className="metric-label">Ingresos importados</div>
              <div className="metric-value pos">{formatEUR(income)}</div>
            </div>
            <div>
              <div className="metric-label">Gastos importados</div>
              <div className="metric-value">{formatEUR(expenses)}</div>
            </div>
          </div>
          {aiNote && <p className="note"><Icon name="info" size={16} /> {aiNote}</p>}
          <div className="row" style={{ marginTop: 20, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" onClick={() => navigate('inicio')}>Ver dashboard</button>
            {doubtful > 0 && (
              <button className="btn btn-secondary" onClick={() => navigate('movimientos', { filtro: 'revisar' })}>
                Revisar {doubtful} dudoso{doubtful === 1 ? '' : 's'}
              </button>
            )}
            <button className="btn btn-ghost" onClick={onAgain}>Importar otro</button>
          </div>
        </div>
      ) : (
        <div className="card fade-in">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
            <strong>{progress.phase}…</strong>
            <span className="muted num">{progress.done} / {progress.total}</span>
          </div>
          <Progress value={progress.total ? progress.done / progress.total : 0} label="Progreso de la categorización" />
        </div>
      )}

      <div className="card" style={{ padding: '8px 20px' }}>
        <ul className="list live-list" aria-live="off">
          {live.slice(0, 200).map((t) => (
            <li key={t.id} className="list-row">
              <span className="muted num" style={{ width: 56, flex: 'none' }}>{formatDayMonth(t.date)}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span className="ellipsis" style={{ display: 'block' }}>{t.merchant || t.descriptionRaw}</span>
                <CategoryChip key={t.categoryId ?? 'none'} category={t.categoryId ? cats.get(t.categoryId) : null} review={t.needsReview && !!t.categoryId} />
              </span>
              <span className={`num ${t.amount > 0 ? 'pos' : ''}`} style={{ flex: 'none' }}>{formatSigned(t.amount)}</span>
            </li>
          ))}
        </ul>
        {live.length > 200 && <p className="muted" style={{ fontSize: 13 }}>y {live.length - 200} más…</p>}
      </div>
    </div>
  );
}
