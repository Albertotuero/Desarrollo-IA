import { useState } from 'react';
import { useStore } from '../app/store';
import { buildDemoState } from '../lib/demo';
import { defaultCategories, defaultProfile, ACCOUNT_COLORS } from '../lib/defaults';
import { parseAmount } from '../lib/csv';
import type { Account, FinanceState } from '../lib/types';
import { Icon } from '../ui/Icon';
import { navigate } from '../app/router';

interface DraftAccount {
  name: string;
  bank: string;
  balance: string;
  date: string;
}

const BANKS = ['BBVA', 'Santander', 'CaixaBank', 'ING', 'Revolut', 'Sabadell', 'Bankinter', 'Unicaja', 'Abanca', 'Kutxabank', 'Openbank', 'Otro'];

export function Onboarding() {
  const { replace, today, toast } = useStore();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [accounts, setAccounts] = useState<DraftAccount[]>([{ name: '', bank: 'BBVA', balance: '', date: today }]);
  const [months, setMonths] = useState(3);
  const [pct, setPct] = useState(20);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const validAccounts = accounts.filter((a) => a.name.trim() && parseAmount(a.balance || '0') !== null);

  const tryDemo = async () => {
    setLoadingDemo(true);
    const s = await buildDemoState(today, { displayName: name.trim() || 'Alex' });
    replace(s);
    navigate('inicio');
    toast('Datos de ejemplo cargados. Puedes borrarlos en Ajustes.');
  };

  const finish = () => {
    const profile = { ...defaultProfile(name.trim()), emergencyMonths: months, trainingPct: pct / 100, onboarded: true };
    const accs: Account[] = validAccounts.map((a, i) => ({
      id: crypto.randomUUID(),
      name: a.name.trim(),
      bank: a.bank,
      initialBalance: parseAmount(a.balance || '0') ?? 0,
      initialBalanceDate: a.date || today,
      currentBalance: null,
      currentBalanceDate: null,
      color: ACCOUNT_COLORS[i % ACCOUNT_COLORS.length],
      importMapping: null,
      archived: false,
    }));
    const s: FinanceState = { profile, accounts: accs, categories: defaultCategories(), transactions: [], rules: [], importBatches: [], loans: [], payslips: [], goals: [] };
    replace(s);
    navigate('inicio');
  };

  const setAcc = (i: number, patch: Partial<DraftAccount>) => setAccounts((xs) => xs.map((a, j) => (j === i ? { ...a, ...patch } : a)));

  return (
    <div className="onboarding">
      <div className="card fade-in">
        <div className="steps" aria-label={`Paso ${step + 1} de 3`}>
          {[0, 1, 2].map((i) => (
            <div key={i} className="progress">
              <span style={{ width: i <= step ? '100%' : '0%' }} />
            </div>
          ))}
        </div>

        {step === 0 && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) setStep(1);
            }}
          >
            <h1>Tu dinero, claro.</h1>
            <p className="lead">Arrastra los CSV de tu banco y te dirá en qué gastas, cuánto ahorras y cuánto puedes invertir en formación.</p>
            <div className="field">
              <label className="label" htmlFor="name">¿Cómo te llamas?</label>
              <input id="name" className="input" autoFocus autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Tu nombre" />
            </div>
            <button className="btn btn-primary btn-block" disabled={!name.trim()}>
              Continuar
            </button>
            <div style={{ height: 12 }} />
            <button type="button" className="btn btn-secondary btn-block" onClick={tryDemo} disabled={loadingDemo}>
              {loadingDemo ? 'Preparando datos…' : 'Probar con datos de ejemplo'}
            </button>
            <p className="muted" style={{ fontSize: 13, textAlign: 'center', marginTop: 16 }}>
              Todo se guarda solo en este navegador.
            </p>
          </form>
        )}

        {step === 1 && (
          <div>
            <h1>Tus cuentas</h1>
            <p className="lead">El saldo de hoy de cada cuenta. Si luego importas un CSV con saldo, se actualiza solo.</p>
            {accounts.map((a, i) => (
              <div key={i} className="account-row">
                <div className="row">
                  <div className="field grow">
                    <label className="label" htmlFor={`an${i}`}>Nombre</label>
                    <input id={`an${i}`} className="input" value={a.name} onChange={(e) => setAcc(i, { name: e.target.value })} placeholder="Cuenta nómina" />
                  </div>
                  <div className="field" style={{ width: 140 }}>
                    <label className="label" htmlFor={`ab${i}`}>Banco</label>
                    <select id={`ab${i}`} className="select" value={a.bank} onChange={(e) => setAcc(i, { bank: e.target.value })}>
                      {BANKS.map((b) => <option key={b}>{b}</option>)}
                    </select>
                  </div>
                </div>
                <div className="row">
                  <div className="field grow" style={{ marginBottom: 0 }}>
                    <label className="label" htmlFor={`as${i}`}>Saldo actual (€)</label>
                    <input id={`as${i}`} className="input num" inputMode="decimal" value={a.balance} onChange={(e) => setAcc(i, { balance: e.target.value })} placeholder="1.250,00" />
                  </div>
                  <div className="field grow" style={{ marginBottom: 0 }}>
                    <label className="label" htmlFor={`ad${i}`}>A fecha de</label>
                    <input id={`ad${i}`} className="input" type="date" value={a.date} max={today} onChange={(e) => setAcc(i, { date: e.target.value })} />
                  </div>
                  {accounts.length > 1 && (
                    <button className="icon-btn" style={{ alignSelf: 'flex-end' }} onClick={() => setAccounts((xs) => xs.filter((_, j) => j !== i))} aria-label="Quitar cuenta">
                      <Icon name="trash" size={18} />
                    </button>
                  )}
                </div>
              </div>
            ))}
            <button className="btn btn-ghost btn-sm" onClick={() => setAccounts((xs) => [...xs, { name: '', bank: 'Revolut', balance: '', date: today }])}>
              <Icon name="plus" size={16} /> Añadir otra cuenta
            </button>
            <div className="row" style={{ marginTop: 24 }}>
              <button className="btn btn-ghost" onClick={() => setStep(0)}>Atrás</button>
              <button className="btn btn-primary grow" disabled={!validAccounts.length} onClick={() => setStep(2)}>Continuar</button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div>
            <h1>Tu colchón</h1>
            <p className="lead">Con esto calculamos cuánto puedes invertir en formación sin poner en riesgo lo importante.</p>
            <div className="field">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <label className="label" htmlFor="months">Colchón de emergencia</label>
                <strong className="num">{months} {months === 1 ? 'mes' : 'meses'} de gastos fijos</strong>
              </div>
              <input id="months" className="range" type="range" min={0} max={12} value={months} onChange={(e) => setMonths(Number(e.target.value))} />
            </div>
            <div className="field">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <label className="label" htmlFor="pct">Ahorro que destinas a formación</label>
                <strong className="num">{pct} %</strong>
              </div>
              <input id="pct" className="range" type="range" min={0} max={50} step={5} value={pct} onChange={(e) => setPct(Number(e.target.value))} />
            </div>
            <div className="row" style={{ marginTop: 24 }}>
              <button className="btn btn-ghost" onClick={() => setStep(1)}>Atrás</button>
              <button className="btn btn-primary grow" onClick={finish}>Empezar</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
