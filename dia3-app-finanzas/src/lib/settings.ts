// Análisis y ajustes: suscripciones, nóminas por mes, reglas, borrado de categorías y exportación.

import type { Category, CategoryRule, FinanceState, Transaction } from './types';
import { ruleMatches } from './categorize';
import { applyDetections } from './pipeline';
import { recurringCharges, payrollStats, categoryMap } from './finance';
import { normalizeForMatch } from './normalize';
import { round2 } from './format';

/** Gastos fijos y suscripciones detectados, con su coste anual. */
export function fixedAndSubscriptions(state: FinanceState) {
  const cats = categoryMap(state.categories);
  const items = recurringCharges(state)
    .filter((c) => !c.loanId && !(c.categoryId && cats.get(c.categoryId)?.kind === 'transfer'))
    .map((c) => ({ ...c, category: c.categoryId ? cats.get(c.categoryId) ?? null : null }));
  const subs = items.filter((c) => c.category && normalizeForMatch(c.category.name) === 'suscripciones');
  return {
    items,
    subscriptionsAnnual: round2(subs.reduce((a, c) => a + c.annualCost, 0)),
    subscriptionsCount: subs.length,
  };
}

/** Nóminas ordenadas con su ficha (bruto, IRPF, SS) si existe. */
export function payrollList(state: FinanceState) {
  const stats = payrollStats(state);
  const bySlip = new Map(state.payslips.map((p) => [p.transactionId, p]));
  return {
    ...stats,
    items: stats.payslips.map((t) => ({ tx: t, extra: stats.extraIds.has(t.id), slip: bySlip.get(t.id) ?? null })),
  };
}

export function ruleMatchCount(rule: CategoryRule, txs: Transaction[]): number {
  let n = 0;
  for (const t of txs) if (ruleMatches(rule, t.descriptionRaw, t.merchant)) n++;
  return n;
}

/** Borra una categoría: sus movimientos quedan sin categoría (a «Revisar») y sus reglas se eliminan. */
export function deleteCategory(s: FinanceState, id: string) {
  s.categories = s.categories.filter((c) => c.id !== id);
  s.rules = s.rules.filter((r) => r.categoryId !== id);
  for (const t of s.transactions) {
    if (t.categoryId !== id) continue;
    t.categoryId = null;
    t.categorizedBy = 'none';
    t.confidence = null;
    t.needsReview = true;
    t.isTransfer = false;
  }
  applyDetections(s);
}

/** Borra una cuenta y sus movimientos. */
export function deleteAccount(s: FinanceState, id: string) {
  const gone = new Set(s.transactions.filter((t) => t.accountId === id).map((t) => t.id));
  s.accounts = s.accounts.filter((a) => a.id !== id);
  s.transactions = s.transactions.filter((t) => t.accountId !== id);
  s.payslips = s.payslips.filter((p) => !gone.has(p.transactionId));
  for (const l of s.loans) if (l.accountId === id) l.accountId = null;
  applyDetections(s);
}

const csvCell = (v: string) => (/[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const es = (n: number) => n.toFixed(2).replace('.', ',');

/** CSV estilo español (separador «;», decimales con coma) con BOM para que Excel respete los acentos. */
export function exportCsv(state: FinanceState): string {
  const cats = new Map(state.categories.map((c) => [c.id, c] as [string, Category]));
  const accs = new Map(state.accounts.map((a) => [a.id, a.name]));
  const head = ['Fecha', 'Cuenta', 'Concepto', 'Comercio', 'Categoría', 'Importe', 'Transferencia interna', 'Nota'];
  const rows = [...state.transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((t) => [
      `${t.date.slice(8, 10)}/${t.date.slice(5, 7)}/${t.date.slice(0, 4)}`,
      accs.get(t.accountId) ?? '',
      t.descriptionRaw,
      t.merchant,
      t.categoryId ? cats.get(t.categoryId)?.name ?? '' : '',
      es(t.amount),
      t.isTransfer ? 'sí' : 'no',
      t.notes ?? '',
    ]);
  return '﻿' + [head, ...rows].map((r) => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
}
