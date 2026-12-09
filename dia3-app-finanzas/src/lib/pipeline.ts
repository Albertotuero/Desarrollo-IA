// De filas parseadas a movimientos: hash, deduplicación, capas 1–2 y detecciones.

import type { Account, Category, CategoryRule, FinanceState, ImportBatch, Loan, Transaction } from './types';
import type { ParsedRow } from './csv';
import { txHash, normalizeForHash } from './normalize';
import { categorizeLocal, findCategoryByName } from './categorize';
import { detectRecurring, detectTransfers } from './detect';
import { matchLoanCharges, looksLikePrepayment } from './loans';

export const uid = () => crypto.randomUUID();

export interface ImportPlan {
  batch: ImportBatch;
  toInsert: Transaction[];
  duplicates: ParsedRow[];
}

/**
 * Calcula hashes y descarta duplicados (ya en la base o repetidos en el archivo).
 * Dos movimientos idénticos el mismo día (dos cafés) se distinguen con un sufijo de ocurrencia,
 * así reimportar el mismo archivo sigue sin duplicar.
 */
export async function planImport(
  rows: ParsedRow[],
  account: Account,
  existingHashes: Set<string>,
  filename: string,
  source: Transaction['source'] = 'csv',
): Promise<ImportPlan> {
  const batchId = uid();
  const seen = new Map<string, number>();
  const toInsert: Transaction[] = [];
  const duplicates: ParsedRow[] = [];
  const now = new Date().toISOString();
  for (const r of rows) {
    const base = `${r.date}|${r.amount.toFixed(2)}|${normalizeForHash(r.description)}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const hash = await txHash(account.id, r.date, r.amount, n > 1 ? `${r.description} #${n}` : r.description);
    if (existingHashes.has(hash)) {
      duplicates.push(r);
      continue;
    }
    toInsert.push({
      id: uid(),
      accountId: account.id,
      date: r.date,
      descriptionRaw: r.description,
      bankCategory: r.bankCategory,
      merchant: '',
      amount: r.amount,
      balanceAfter: r.balance,
      categoryId: null,
      categorizedBy: 'none',
      confidence: null,
      needsReview: false,
      isTransfer: false,
      isRecurring: false,
      loanId: null,
      importBatchId: batchId,
      source,
      hash,
      notes: null,
      createdAt: now,
    });
  }
  return {
    batch: { id: batchId, accountId: account.id, filename, rowsTotal: rows.length, rowsImported: toInsert.length, rowsDuplicated: duplicates.length, createdAt: now },
    toInsert,
    duplicates,
  };
}

/** Capas 1 y 2 sobre una lista; devuelve los que quedan para la IA. */
export function categorizeBatch(txs: Transaction[], rules: CategoryRule[], categories: Category[]) {
  const pending: Transaction[] = [];
  for (const t of txs) {
    if (t.categorizedBy === 'user') continue;
    const r = categorizeLocal(t, rules, categories);
    t.merchant = r.merchant;
    if (r.categorizedBy === 'none') {
      pending.push(t);
      continue;
    }
    Object.assign(t, r);
  }
  return pending;
}

/**
 * Detecciones globales tras cada importación o edición: transferencias internas, préstamos y recurrentes.
 * Muta y devuelve los movimientos cambiados.
 */
export function applyDetections(state: Pick<FinanceState, 'transactions' | 'categories' | 'loans'>): Transaction[] {
  const changed = new Set<Transaction>();
  const set = <K extends keyof Transaction>(t: Transaction, k: K, v: Transaction[K]) => {
    if (t[k] !== v) {
      t[k] = v;
      changed.add(t);
    }
  };

  const transferCat = findCategoryByName(state.categories, 'Transferencia interna');
  const loanCat = findCategoryByName(state.categories, 'Préstamos');
  const savingCat = findCategoryByName(state.categories, 'Ahorro/Inversión');
  const transfers = detectTransfers(state.transactions);
  for (const t of state.transactions) {
    const is = transfers.has(t.id);
    // Una corrección manual a otra categoría manda sobre la detección.
    if (is && t.categorizedBy === 'user' && t.categoryId !== transferCat?.id) continue;
    if (is) {
      set(t, 'isTransfer', true);
      if (transferCat && t.categorizedBy !== 'user') {
        set(t, 'categoryId', transferCat.id);
        set(t, 'categorizedBy', 'rule');
        set(t, 'needsReview', false);
        set(t, 'confidence', 1);
      }
    } else if (t.isTransfer && t.categoryId !== transferCat?.id) set(t, 'isTransfer', false);
  }

  for (const loan of state.loans) linkLoan(loan, state.transactions, loanCat?.id ?? null, savingCat?.id ?? null).forEach((t) => changed.add(t));

  const recurringIds = new Set(detectRecurring(state.transactions).flatMap((c) => c.txIds));
  for (const t of state.transactions) set(t, 'isRecurring', recurringIds.has(t.id));
  return [...changed];
}

/**
 * Vincula cargos de un préstamo (concepto contiene match_keyword → loan_id).
 * Las cuotas van a Préstamos; las amortizaciones anticipadas a Ahorro/Inversión, porque reducen deuda:
 * no son un gasto, son dinero que sigue siendo tuyo (tu patrimonio no cambia).
 */
export function linkLoan(loan: Loan, txs: Transaction[], loanCategoryId: string | null, savingCategoryId: string | null = null): Transaction[] {
  const changed: Transaction[] = [];
  for (const t of matchLoanCharges(loan, txs)) {
    const target = looksLikePrepayment(t) && savingCategoryId ? savingCategoryId : loanCategoryId;
    if (t.loanId === loan.id && (!target || t.categoryId === target || t.categorizedBy === 'user')) continue;
    t.loanId = loan.id;
    if (target && t.categorizedBy !== 'user') {
      t.categoryId = target;
      t.categorizedBy = 'rule';
      t.confidence = 1;
      t.needsReview = false;
    }
    changed.push(t);
  }
  return changed;
}
