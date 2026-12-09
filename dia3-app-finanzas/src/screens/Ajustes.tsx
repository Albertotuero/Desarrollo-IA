import { useState } from 'react';
import { useFinance } from '../app/store';
import { Shell } from '../app/Shell';
import { Segmented, Sheet } from '../ui/components';
import type { Theme } from '../lib/types';
import { navigate } from '../app/router';
import { Icon } from '../ui/Icon';

export function Ajustes() {
  const { state, update, replace, toast } = useFinance();
  const p = state.profile;
  const [confirm, setConfirm] = useState<null | 'demo' | 'all'>(null);
  const [key, setKey] = useState(p.anthropicApiKey ?? '');
  const hasDemo = state.transactions.some((t) => t.source === 'demo') || state.accounts.some((a) => a.id.startsWith('demo-'));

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

  const removeAll = () => {
    replace(null);
    setConfirm(null);
    navigate('inicio');
  };

  return (
    <Shell route="ajustes" title="Ajustes">
      <div className="grid" style={{ maxWidth: 720 }}>
        <section className="card">
          <h2 className="section-title">Perfil</h2>
          <div className="field">
            <label className="label" htmlFor="pname">Nombre</label>
            <input id="pname" className="input" defaultValue={p.displayName} onBlur={(e) => update((s) => void (s.profile.displayName = e.target.value.trim()))} />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <span className="label">Tema</span>
            <Segmented<Theme>
              label="Tema"
              value={p.theme}
              onChange={(v) => update((s) => void (s.profile.theme = v))}
              options={[
                { value: 'light', label: 'Claro' },
                { value: 'dark', label: 'Oscuro' },
                { value: 'system', label: 'Sistema' },
              ]}
            />
          </div>
        </section>

        <section className="card">
          <h2 className="section-title">Formación</h2>
          <Slider id="em" label="Colchón de emergencia" value={p.emergencyMonths} min={0} max={12} format={(v) => `${v} ${v === 1 ? 'mes' : 'meses'}`} onChange={(v) => update((s) => void (s.profile.emergencyMonths = v))} />
          <Slider id="tp" label="Ahorro destinado a formación" value={Math.round(p.trainingPct * 100)} min={0} max={50} step={5} format={(v) => `${v} %`} onChange={(v) => update((s) => void (s.profile.trainingPct = v / 100))} />
          <Slider id="cm" label="Tope del remanente acumulado" value={p.trainingCarryMonths} min={0} max={12} format={(v) => `${v} ${v === 1 ? 'mes' : 'meses'} de presupuesto`} onChange={(v) => update((s) => void (s.profile.trainingCarryMonths = v))} />
        </section>

        <section className="card">
          <h2 className="section-title">Categorización con Claude</h2>
          <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>
            Los movimientos que no cubren tus reglas ni el diccionario se envían a Claude (solo concepto e importe). La clave se guarda únicamente en este navegador.
          </p>
          <div className="row">
            <input className="input grow" type="password" autoComplete="off" placeholder="sk-ant-…" value={key} onChange={(e) => setKey(e.target.value)} aria-label="Clave de la API de Anthropic" />
            <button
              className="btn btn-secondary"
              onClick={() => {
                update((s) => void (s.profile.anthropicApiKey = key.trim() || null));
                toast(key.trim() ? 'Clave guardada.' : 'Clave eliminada.');
              }}
            >
              <Icon name="key" size={18} /> Guardar
            </button>
          </div>
        </section>

        <section className="card">
          <h2 className="section-title">Datos</h2>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {hasDemo && (
              <button className="btn btn-danger" onClick={() => setConfirm('demo')}>
                Borrar datos de ejemplo
              </button>
            )}
            <button className="btn btn-danger" onClick={() => setConfirm('all')}>
              Borrar todos los datos
            </button>
          </div>
          <p className="muted" style={{ fontSize: 13, marginBottom: 0 }}>Cuentas, categorías, reglas, plantillas y exportar a CSV llegan en la fase 6.</p>
        </section>
      </div>

      <Sheet open={confirm !== null} onClose={() => setConfirm(null)} title={confirm === 'all' ? '¿Borrar todos los datos?' : '¿Borrar los datos de ejemplo?'}>
        <p className="muted" style={{ marginTop: 0 }}>
          {confirm === 'all'
            ? 'Se eliminan cuentas, movimientos, préstamos y ajustes de este navegador. No se puede deshacer.'
            : 'Se eliminan las cuentas, movimientos, préstamo y objetivo de ejemplo. Lo que hayas importado tú se queda.'}
        </p>
        <div className="row">
          <button className="btn btn-ghost grow" onClick={() => setConfirm(null)}>Cancelar</button>
          <button className="btn btn-primary grow" style={{ background: 'var(--neg)' }} onClick={confirm === 'all' ? removeAll : removeDemo}>
            Borrar
          </button>
        </div>
      </Sheet>
    </Shell>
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
