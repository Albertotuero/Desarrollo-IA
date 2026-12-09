import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { FinanceState } from '../lib/types';
import { loadState, saveState, clearState } from './db';
import { todayISO } from '../lib/dates';

interface Toast {
  id: number;
  text: string;
}

interface Store {
  /** null = usuario nuevo (onboarding). */
  state: FinanceState | null;
  ready: boolean;
  today: string;
  /** Actualización optimista: se pinta ya y se guarda en segundo plano. */
  update: (fn: (draft: FinanceState) => void) => void;
  replace: (s: FinanceState | null) => void;
  toast: (text: string) => void;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<FinanceState | null>(null);
  const [ready, setReady] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const saveTimer = useRef<number | undefined>(undefined);
  const today = todayISO();

  useEffect(() => {
    loadState()
      .then((s) => setState(s ? migrate(s) : null))
      .catch(() => setState(null))
      .finally(() => setReady(true));
  }, []);

  const toast = useCallback((text: string) => {
    const id = Date.now() + Math.random();
    setToasts((t) => [...t.slice(-2), { id, text }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 2200);
  }, []);

  const persist = useCallback(
    (s: FinanceState | null) => {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        (s ? saveState(s) : clearState()).catch(() => toast('No se han podido guardar los cambios en este navegador.'));
      }, 150);
    },
    [toast],
  );

  const update = useCallback(
    (fn: (draft: FinanceState) => void) => {
      setState((prev) => {
        if (!prev) return prev;
        const draft = structuredClone(prev);
        fn(draft);
        persist(draft);
        return draft;
      });
    },
    [persist],
  );

  const replace = useCallback(
    (s: FinanceState | null) => {
      setState(s);
      persist(s);
    },
    [persist],
  );

  const value = useMemo(() => ({ state, ready, today, update, replace, toast }), [state, ready, today, update, replace, toast]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore fuera de StoreProvider');
  return s;
}

/** Estado ya cargado (las pantallas internas solo se muestran tras el onboarding). */
export function useFinance() {
  const s = useStore();
  if (!s.state) throw new Error('Sin datos');
  return { ...s, state: s.state };
}

/** Rellena campos nuevos en datos guardados con versiones anteriores. */
function migrate(s: FinanceState): FinanceState {
  s.profile.trainingCarryMonths ??= 3;
  for (const t of s.transactions) t.bankCategory ??= null;
  s.importBatches ??= [];
  for (const l of s.loans) l.prepayments ??= [];
  return s;
}
