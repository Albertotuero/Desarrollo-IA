import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { analyzeCsv, applyMapping } from '../src/lib/csv';
import { planImport, categorizeBatch, applyDetections } from '../src/lib/pipeline';
import { defaultCategories, defaultProfile } from '../src/lib/defaults';
import { filterTransactions, groupByDay, filterTotals, setCategory, ruleProposal, createRuleAndApply, addCategory, addManualTransaction, deleteTransactions } from '../src/lib/movements';
import { categoryMap, monthSummary } from '../src/lib/finance';
import type { Account, FinanceState } from '../src/lib/types';

async function ingState(): Promise<FinanceState> {
  const a = analyzeCsv(new Uint8Array(fs.readFileSync(new URL('./fixtures/ing-ejemplo.csv', import.meta.url))));
  const { rows } = applyMapping(a.rows, a.dataStart, a.mapping!);
  const acc: Account = { id: 'ing', name: 'Nómina', bank: 'ING', initialBalance: 0, initialBalanceDate: '1990-01-01', currentBalance: null, currentBalanceDate: null, color: '#000', importMapping: null, archived: false };
  const s: FinanceState = { profile: { ...defaultProfile('Test'), onboarded: true }, accounts: [acc], categories: defaultCategories(), transactions: [], rules: [], importBatches: [], loans: [], payslips: [], goals: [] };
  const plan = await planImport(rows, acc, new Set(), 'ing.csv');
  categorizeBatch(plan.toInsert, s.rules, s.categories);
  s.transactions.push(...plan.toInsert);
  applyDetections(s);
  return s;
}

test('filtros, búsqueda y agrupación por día', async () => {
  const s = await ingState();
  const cats = categoryMap(s.categories);
  const all = filterTransactions(s.transactions, {}, cats);
  assert.equal(all.length, 15);
  assert.ok(all[0].date >= all[all.length - 1].date, 'del más reciente al más antiguo');
  assert.equal(filterTransactions(s.transactions, { q: 'carrefour' }, cats).length, 1);
  assert.equal(filterTransactions(s.transactions, { q: 'supermercado' }, cats).length, 2, 'busca también por categoría');
  assert.equal(filterTransactions(s.transactions, { kind: 'income' }, cats).length, 1);
  const groups = groupByDay(all);
  const d27 = groups.find((g) => g.date === '2026-11-27')!;
  assert.equal(d27.items.length, 3);
  assert.equal(d27.total, 1650);
  const tot = filterTotals(all);
  assert.equal(tot.income, 2850);
});

test('corregir categoría, proponer regla y aplicarla (caso Kraken)', async () => {
  const s = await ingState();
  // Transferencia a la tarjeta: es gasto, en una categoría nueva.
  const card = addCategory(s, 'Tarjeta Kraken', 'expense');
  const regalo = s.transactions.find((t) => t.descriptionRaw.includes('Regalo'))!;
  setCategory(s, [regalo.id], card.id);
  assert.equal(regalo.categorizedBy, 'user');
  assert.equal(regalo.needsReview, false);

  // Una transferencia de inversión → Ahorro/Inversión, con regla.
  s.transactions.push({ ...regalo, id: 'inv1', hash: 'h1', descriptionRaw: 'Transferencia internacional emitida Inversion', merchant: 'Inversion', categoryId: null, categorizedBy: 'none', needsReview: true });
  s.transactions.push({ ...regalo, id: 'inv2', hash: 'h2', date: '2026-10-27', descriptionRaw: 'Transferencia internacional emitida Inversion', merchant: 'Inversion', categoryId: null, categorizedBy: 'none', needsReview: true });
  const prop = ruleProposal(s, 'inv1', 'cat-ahorro-inversion')!;
  assert.equal(prop.rule.pattern, 'inversion');
  assert.equal(prop.affected.length, 1);
  setCategory(s, ['inv1'], 'cat-ahorro-inversion');
  const n = createRuleAndApply(s, prop.rule);
  assert.equal(n, 1);
  assert.equal(s.transactions.find((t) => t.id === 'inv2')!.categoryId, 'cat-ahorro-inversion');
  assert.equal(s.rules.length, 1);

  // Ahorro/inversión no cuenta como gasto.
  const nov = monthSummary(s.transactions, categoryMap(s.categories), '2026-11');
  const expBefore = nov.expenses;
  setCategory(s, ['inv1'], card.id);
  assert.equal(monthSummary(s.transactions, categoryMap(s.categories), '2026-11').expenses, Math.round((expBefore + 40) * 100) / 100);
});

test('alta manual y borrado', async () => {
  const s = await ingState();
  const t = await addManualTransaction(s, { accountId: 'ing', date: '2026-12-01', description: 'Lotería de Navidad', amount: -20, categoryId: 'cat-ocio' });
  assert.equal(t.source, 'manual');
  assert.equal(t.categoryId, 'cat-ocio');
  assert.equal(s.transactions.length, 16);
  deleteTransactions(s, [t.id]);
  assert.equal(s.transactions.length, 15);
});
