// Lista de movimientos: filtros, agrupación por día y ediciones (cambio de categoría, reglas, alta manual).

import type { Category, CategoryRule, FinanceState, ISODate, Transaction } from './types';
import { normalizeForMatch, cleanMerchant, txHash } from './normalize';
import { ruleMatches, suggestRule } from './categorize';
import { applyDetections, uid } from './pipeline';
import { round2 } from './format';
import { CATEGORY_PALETTE } from './defaults';

export interface TxFilter {
  q?: string;
  accountId?: string;
  categoryId?: string; // '__none__' = sin categoría
  month?: string; // 'YYYY-MM'
  kind?: 'income' | 'expense';
  review?: boolean;
}

export const needsAttention = (t: Transaction) => t.needsReview || !t.categoryId;

export function filterTransactions(txs: Transaction[], f: TxFilter, cats: Map<string, Category>): Transaction[] {
  const q = f.q ? normalizeForMatch(f.q) : '';
  return txs
    .filter((t) => {
      if (f.accountId && t.accountId !== f.accountId) return false;
      if (f.categoryId === '__none__' ? !!t.categoryId : f.categoryId && t.categoryId !== f.categoryId) return false;
      if (f.month && !t.date.startsWith(f.month)) return false;
      if (f.kind === 'income' && t.amount <= 0) return false;
      if (f.kind === 'expense' && t.amount >= 0) return false;
      if (f.review && !needsAttention(t)) return false;
      if (q) {
        const cat = t.categoryId ? cats.get(t.categoryId)?.name ?? '' : '';
        const hay = normalizeForMatch(`${t.merchant} ${t.descriptionRaw} ${cat} ${t.notes ?? ''} ${Math.abs(t.amount).toFixed(2).replace('.', ',')}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

export interface DayGroup {
  date: ISODate;
  total: number;
  items: Transaction[];
}

export function groupByDay(txs: Transaction[]): DayGroup[] {
  const out: DayGroup[] = [];
  for (const t of txs) {
    let g = out[out.length - 1];
    if (!g || g.date !== t.date) out.push((g = { date: t.date, total: 0, items: [] }));
    g.items.push(t);
    g.total = round2(g.total + t.amount);
  }
  return out;
}

export function filterTotals(txs: Transaction[]) {
  let income = 0;
  let expenses = 0;
  for (const t of txs) {
    if (t.isTransfer) continue;
    if (t.amount > 0) income += t.amount;
    else expenses -= t.amount;
  }
  return { income: round2(income), expenses: round2(expenses), net: round2(income - expenses), count: txs.length };
}

// ---------- Ediciones (mutan el borrador del estado) ----------

function assignCategory(t: Transaction, cat: Category | undefined, by: Transaction['categorizedBy']) {
  t.categoryId = cat?.id ?? null;
  t.categorizedBy = cat ? by : 'none';
  t.confidence = cat ? 1 : null;
  t.needsReview = !cat;
  t.isTransfer = cat?.kind === 'transfer';
}

/** Cambio manual de categoría de uno o varios movimientos. */
export function setCategory(s: FinanceState, ids: string[], categoryId: string | null) {
  const cat = s.categories.find((c) => c.id === categoryId);
  const set = new Set(ids);
  for (const t of s.transactions) if (set.has(t.id)) assignCategory(t, cat, 'user');
  applyDetections(s);
}

/** Lo que se ofrecería en «¿Aplicar a los N movimientos de X y crear una regla?». */
export function ruleProposal(s: FinanceState, txId: string, categoryId: string) {
  const t = s.transactions.find((x) => x.id === txId);
  if (!t) return null;
  const p = suggestRule(t, s.transactions, categoryId);
  if (!p.rule.pattern) return null;
  return p;
}

/** Crea la regla y la aplica a los movimientos que casan (salvo los corregidos a mano). */
export function createRuleAndApply(s: FinanceState, rule: Omit<CategoryRule, 'id' | 'createdAt'>): number {
  const full: CategoryRule = { ...rule, id: uid(), createdAt: new Date().toISOString() };
  s.rules = s.rules.filter((r) => !(normalizeForMatch(r.pattern) === normalizeForMatch(rule.pattern) && r.matchType === rule.matchType));
  s.rules.push(full);
  const cat = s.categories.find((c) => c.id === rule.categoryId);
  let n = 0;
  for (const t of s.transactions) {
    if (t.categorizedBy === 'user' || !ruleMatches(full, t.descriptionRaw, t.merchant)) continue;
    assignCategory(t, cat, 'rule');
    n++;
  }
  applyDetections(s);
  return n;
}

export function deleteTransactions(s: FinanceState, ids: string[]) {
  const set = new Set(ids);
  s.transactions = s.transactions.filter((t) => !set.has(t.id));
  s.payslips = s.payslips.filter((p) => !set.has(p.transactionId));
  applyDetections(s);
}

export interface ManualInput {
  accountId: string;
  date: ISODate;
  description: string;
  amount: number;
  categoryId: string | null;
  notes?: string;
}

/** Prepara el movimiento (el hash es asíncrono) para insertarlo después con insertManual. */
export async function buildManualTransaction(categories: Category[], input: ManualInput): Promise<Transaction> {
  const cat = categories.find((c) => c.id === input.categoryId);
  const t: Transaction = {
    id: uid(),
    accountId: input.accountId,
    date: input.date,
    descriptionRaw: input.description.trim(),
    bankCategory: null,
    merchant: cleanMerchant(input.description),
    amount: round2(input.amount),
    balanceAfter: null,
    categoryId: null,
    categorizedBy: 'none',
    confidence: null,
    needsReview: false,
    isTransfer: false,
    isRecurring: false,
    loanId: null,
    importBatchId: null,
    source: 'manual',
    hash: await txHash(input.accountId, input.date, input.amount, `${input.description}#manual#${Date.now()}`),
    notes: input.notes?.trim() || null,
    createdAt: new Date().toISOString(),
  };
  assignCategory(t, cat, 'user');
  t.needsReview = false;
  return t;
}

export function insertManual(s: FinanceState, t: Transaction) {
  s.transactions.push(t);
  applyDetections(s);
}

export async function addManualTransaction(s: FinanceState, input: ManualInput) {
  const t = await buildManualTransaction(s.categories, input);
  insertManual(s, t);
  return t;
}

const NEW_CAT_COLORS = Object.values(CATEGORY_PALETTE);

/** Crea el objeto categoría (sin guardarlo) con el siguiente color de la paleta. */
export function newCategory(existing: number, name: string, kind: Category['kind']): Category {
  return {
    id: `cat-${uid().slice(0, 8)}`,
    name: name.trim(),
    kind,
    color: NEW_CAT_COLORS[existing % NEW_CAT_COLORS.length],
    icon: kind === 'income' ? 'plus-circle' : kind === 'saving' ? 'piggy-bank' : kind === 'transfer' ? 'arrow-left-right' : 'wallet',
    isFixed: false,
    sortOrder: existing,
  };
}

export function addCategory(s: FinanceState, name: string, kind: Category['kind']): Category {
  const c = newCategory(s.categories.length, name, kind);
  s.categories.push(c);
  return c;
}
