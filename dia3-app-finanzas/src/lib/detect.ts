// Detección de transferencias internas, cargos recurrentes y nóminas.

import type { Category, ISODate, Transaction } from './types';
import { diffDays, addMonths, addDays } from './dates';
import { normalizeForMatch } from './normalize';
import { lookupDictionary } from './dictionary';

const TRANSFER_WORDS = /\b(traspaso|transferencia a cuenta propia|transferencia entre cuentas|transf(erencia)? propia|top up|topup|recarga revolut|recarga de saldo|cuenta propia)\b/;

/**
 * Transferencias internas: mismo importe con signo opuesto en cuentas distintas en ±2 días,
 * o concepto de traspaso. Devuelve los ids a marcar como is_transfer.
 */
export function detectTransfers(txs: Transaction[]): Set<string> {
  const ids = new Set<string>();
  const sorted = [...txs].sort((a, b) => a.date.localeCompare(b.date));
  const used = new Set<string>();
  for (const a of sorted) {
    if (a.amount >= 0 || used.has(a.id)) continue;
    let best: Transaction | null = null;
    let bestGap = Infinity;
    for (const b of sorted) {
      if (b.amount <= 0 || used.has(b.id) || b.accountId === a.accountId) continue;
      if (Math.abs(b.amount + a.amount) > 0.005) continue;
      const gap = Math.abs(diffDays(a.date, b.date));
      if (gap <= 2 && gap < bestGap) {
        best = b;
        bestGap = gap;
      }
    }
    if (best) {
      used.add(a.id).add(best.id);
      ids.add(a.id).add(best.id);
    }
  }
  for (const t of txs) if (TRANSFER_WORDS.test(normalizeForMatch(t.descriptionRaw))) ids.add(t.id);
  return ids;
}

// ---------- Recurrentes ----------

export interface RecurringCharge {
  key: string; // comercio normalizado
  merchant: string;
  categoryId: string | null;
  loanId: string | null;
  accountId: string;
  txIds: string[];
  lastDate: ISODate;
  lastAmount: number; // negativo
  previousAmount: number | null;
  typicalAmount: number; // mediana, negativo
  nextDate: ISODate;
  annualCost: number; // positivo
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export const merchantKey = (t: Pick<Transaction, 'merchant' | 'descriptionRaw'>) =>
  normalizeForMatch(t.merchant || t.descriptionRaw);

/**
 * Mismo comercio, ≥3 apariciones con intervalo de 25–35 días e importe ±10 % → recurrente.
 * Busca la racha más larga que cumpla y la usa para estimar la próxima fecha.
 */
export function detectRecurring(txs: Transaction[]): RecurringCharge[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of txs) {
    if (t.amount >= 0 || t.isTransfer) continue;
    const k = merchantKey(t);
    if (!k) continue;
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(t);
  }
  const out: RecurringCharge[] = [];
  for (const [key, list] of groups) {
    if (list.length < 3) continue;
    list.sort((a, b) => a.date.localeCompare(b.date));
    // Recorre desde el final: la racha mensual más reciente.
    const chain: Transaction[] = [list[list.length - 1]];
    for (let i = list.length - 2; i >= 0; i--) {
      const gap = diffDays(list[i].date, chain[0].date);
      if (gap < 25) continue; // varios cargos en el mes: ignora el intermedio
      if (gap > 35) break;
      chain.unshift(list[i]);
    }
    if (chain.length < 3) continue;
    const amounts = chain.map((t) => t.amount);
    const typical = median(amounts);
    // Tolerancia ±10 % respecto a la mediana, salvo el último (puede haber subida de precio).
    const stable = amounts.slice(0, -1).every((a) => Math.abs(a - typical) <= Math.abs(typical) * 0.1 + 0.01);
    if (!stable) continue;
    const last = chain[chain.length - 1];
    const prev = chain[chain.length - 2];
    out.push({
      key,
      merchant: last.merchant || last.descriptionRaw,
      categoryId: last.categoryId,
      loanId: last.loanId,
      accountId: last.accountId,
      txIds: chain.map((t) => t.id),
      lastDate: last.date,
      lastAmount: last.amount,
      previousAmount: prev?.amount ?? null,
      typicalAmount: typical,
      nextDate: addMonths(last.date, 1),
      annualCost: Math.round(Math.abs(last.amount) * 12 * 100) / 100,
    });
  }
  return out.sort((a, b) => a.nextDate.localeCompare(b.nextDate));
}

/** Próximos cargos previstos en (from, to], avanzando mes a mes si la fecha estimada ya pasó. */
export function projectCharges(charges: RecurringCharge[], from: ISODate, to: ISODate) {
  const out: Array<{ charge: RecurringCharge; date: ISODate; amount: number }> = [];
  for (const c of charges) {
    let d = c.nextDate;
    // Si el cargo esperado ya pasó hace poco sin aparecer (CSV aún no importado), se sigue esperando 5 días.
    while (d <= addDays(from, -5)) d = addMonths(d, 1);
    while (d <= to) {
      if (d > from) out.push({ charge: c, date: d, amount: c.lastAmount });
      d = addMonths(d, 1);
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ---------- Nóminas ----------

const PAYROLL_WORDS = /\b(nomina|payroll|salario|haberes)\b/;

export interface PayrollInfo {
  ids: Set<string>;
  extraIds: Set<string>;
  payerKey: string | null;
}

/**
 * Nómina: concepto con NÓMINA/PAYROLL, o ingreso mensual recurrente del mismo pagador con importe ±15 %.
 * Pagas extra: un segundo ingreso del mismo pagador en el mismo mes, o un importe > 1,5× la mediana.
 */
export function detectPayroll(txs: Transaction[], categories: Category[]): PayrollInfo {
  const nominaCat = categories.find((c) => normalizeForMatch(c.name) === 'nomina');
  const incomes = txs.filter((t) => t.amount > 0 && !t.isTransfer);
  const ids = new Set<string>();

  for (const t of incomes) {
    if (PAYROLL_WORDS.test(normalizeForMatch(t.descriptionRaw)) || (nominaCat && t.categoryId === nominaCat.id)) ids.add(t.id);
  }

  let payerKey: string | null = null;
  if (ids.size === 0) {
    // Ingreso recurrente: agrupa por pagador.
    const groups = new Map<string, Transaction[]>();
    for (const t of incomes) {
      if (lookupDictionary(t.descriptionRaw)) continue; // devoluciones de comercios, no nóminas
      const k = merchantKey(t);
      (groups.get(k) ?? groups.set(k, []).get(k)!).push(t);
    }
    let bestTotal = 0;
    for (const [k, list] of groups) {
      const months = new Set(list.map((t) => t.date.slice(0, 7)));
      if (months.size < 3) continue;
      const med = median(list.map((t) => t.amount));
      const regular = list.filter((t) => Math.abs(t.amount - med) <= med * 0.15);
      if (new Set(regular.map((t) => t.date.slice(0, 7))).size < 3) continue;
      const total = list.reduce((a, t) => a + t.amount, 0);
      if (total > bestTotal) {
        bestTotal = total;
        payerKey = k;
      }
    }
    if (payerKey) for (const t of groups.get(payerKey)!) ids.add(t.id);
  }

  const payroll = incomes.filter((t) => ids.has(t.id)).sort((a, b) => a.date.localeCompare(b.date));
  const extraIds = new Set<string>();
  if (payroll.length) {
    const med = median(payroll.map((t) => t.amount));
    const byMonth = new Map<string, Transaction[]>();
    for (const t of payroll) (byMonth.get(t.date.slice(0, 7)) ?? byMonth.set(t.date.slice(0, 7), []).get(t.date.slice(0, 7))!).push(t);
    for (const list of byMonth.values()) {
      if (list.length > 1) {
        // La de concepto "extra" o la más pequeña/última se marca como extra.
        const flagged = list.find((t) => /\bextra|paga\b/.test(normalizeForMatch(t.descriptionRaw)));
        extraIds.add((flagged ?? list[list.length - 1]).id);
      }
    }
    for (const t of payroll) if (t.amount > med * 1.5 || /\bextra\b/.test(normalizeForMatch(t.descriptionRaw))) extraIds.add(t.id);
  }
  return { ids, extraIds, payerKey };
}
