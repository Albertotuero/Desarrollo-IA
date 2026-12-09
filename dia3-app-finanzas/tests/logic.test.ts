import { test } from 'node:test';
import assert from 'node:assert/strict';
import { frenchPayment, loanStatus, simulatePrepayment } from '../src/lib/loans';
import { lookupDictionary } from '../src/lib/dictionary';
import { cleanMerchant } from '../src/lib/normalize';
import { categorizeLocal, suggestRule } from '../src/lib/categorize';
import { defaultCategories } from '../src/lib/defaults';
import { buildDemoState, sampleCsv } from '../src/lib/demo';
import { analyzeCsv, applyMapping } from '../src/lib/csv';
import { planImport, categorizeBatch, applyDetections } from '../src/lib/pipeline';
import { dashboard, trainingFund, payrollStats, recurringCharges, monthsToReach, accountBalance } from '../src/lib/finance';
import { formatEUR } from '../src/lib/format';
import type { Loan } from '../src/lib/types';

const TODAY = '2026-12-09';

test('formato de moneda es-ES', () => {
  assert.equal(formatEUR(1234.56), '1.234,56 €');
  assert.equal(formatEUR(-12.3), '−12,30 €');
  assert.equal(formatEUR(-0.001), '0,00 €');
});

test('préstamo francés: 15.000 € al 5,9 % a 60 meses', () => {
  const pay = frenchPayment(15000, 5.9, 60);
  assert.equal(pay, 289.3); // 289,295… redondeado al céntimo
  const loan: Loan = { id: 'l', name: 'Coche', lender: 'BBVA', principal: 15000, tin: 5.9, termMonths: 60, startDate: '2025-10-05', monthlyPayment: pay, prepayments: [], accountId: null, matchKeyword: 'PRESTAMO', createdAt: '' };
  const st = loanStatus(loan, TODAY);
  assert.equal(st.schedule.length, 60);
  assert.equal(st.paidCount, 14);
  assert.equal(st.endDate, '2030-10-05');
  assert.ok(Math.abs(st.schedule[59].balance) < 0.01);
  // Suma de capital amortizado = principal.
  assert.ok(Math.abs(st.schedule.reduce((a, r) => a + r.principal, 0) - 15000) < 0.02);

  const term = simulatePrepayment(loan, TODAY, 2000, 'term');
  const quota = simulatePrepayment(loan, TODAY, 2000, 'payment');
  assert.ok(term.monthsSaved > 0 && term.newPayment === pay);
  assert.ok(quota.monthsSaved === 0 && quota.newPayment < pay);
  assert.ok(term.interestSaved > quota.interestSaved && quota.interestSaved > 0);
});

test('diccionario por palabra completa y nombres limpios', () => {
  assert.equal(lookupDictionary('COMPRA TARJ. 5402XXXX1234 MERCADONA VALENCIA')?.category, 'Supermercado');
  assert.equal(lookupDictionary('UBER *EATS PENDING')?.category, 'Restaurantes');
  assert.equal(lookupDictionary('UBER TRIP')?.category, 'Transporte');
  assert.equal(lookupDictionary('AMAZON PRIME ES')?.category, 'Suscripciones');
  assert.equal(lookupDictionary('VUELING BARCELONA')?.category, 'Transporte'); // "bar" no casa con "barcelona"
  assert.equal(lookupDictionary('El Corte Inglés')?.merchant, 'El Corte Inglés');
  assert.equal(lookupDictionary('XYZ SL'), null);
  assert.equal(cleanMerchant('COMPRA TARJ. 5402XXXX1234 PANADERIA LOLA 12/11'), 'Panaderia Lola');
});

test('categorización: regla > diccionario > IA', () => {
  const cats = defaultCategories();
  const rule = { id: 'r', pattern: 'mercadona', matchType: 'contains' as const, categoryId: 'cat-ocio', priority: 10, createdAt: '' };
  assert.equal(categorizeLocal({ descriptionRaw: 'MERCADONA', amount: -10 }, [rule], cats).categorizedBy, 'rule');
  assert.equal(categorizeLocal({ descriptionRaw: 'MERCADONA', amount: -10 }, [], cats).categoryId, 'cat-supermercado');
  assert.equal(categorizeLocal({ descriptionRaw: 'NOMINA ACME', amount: 2000 }, [], cats).categoryId, 'cat-nomina');
  assert.equal(categorizeLocal({ descriptionRaw: 'TALLER PEPE', amount: -80 }, [], cats).categorizedBy, 'none');
});

test('demo: datos coherentes, insights y fondo de formación', async () => {
  const s = await buildDemoState(TODAY);
  assert.ok(s.transactions.length > 150);
  assert.ok(s.transactions.some((t) => t.isTransfer));
  assert.ok(s.transactions.filter((t) => t.loanId).length >= 6);
  assert.equal(s.transactions.filter((t) => t.needsReview).length, 2);
  const uncategorized = s.transactions.filter((t) => !t.categoryId);
  assert.equal(uncategorized.length, 0);

  const pay = payrollStats(s);
  assert.equal(pay.lastNet, 2450);
  assert.ok(pay.extraIds.size >= 1, 'paga extra de junio detectada');

  const rec = recurringCharges(s).map((r) => r.merchant);
  assert.ok(rec.includes('Spotify'), `recurrentes: ${rec.join(', ')}`);

  const d = dashboard(s, TODAY);
  const texts = d.insights.map((i) => i.text);
  assert.ok(texts.some((t) => t.includes('Netflix ha subido de 12,99 € a 13,99 €')), texts.join(' | '));
  assert.ok(d.netWorth > 0);
  assert.ok(d.debt > 0 && d.debt < 15000);

  const f = trainingFund(s, TODAY);
  assert.ok(f.cushion > 3000, JSON.stringify(f));
  assert.ok(f.available > 0, JSON.stringify(f));
  assert.equal(f.available, Math.max(0, Math.min(f.budget, f.freeBalance)));
  assert.ok(f.carryOver <= f.carryCap + 0.01 && f.carryCap === Math.round(3 * f.monthlyBase * 100) / 100, 'remanente con tope de 3 meses');
  // Sin tope, el remanente sería mayor.
  const sinTope = trainingFund({ ...s, profile: { ...s.profile, trainingCarryMonths: 1000 } }, TODAY);
  assert.ok(sinTope.carryOver > f.carryOver);
  assert.ok(monthsToReach(1200, f) !== null);
  console.log('  resumen demo →', {
    patrimonio: d.netWorth, ingresos: d.month.income, gastos: d.month.expenses,
    formacion: f.available, base: f.monthlyBase, remanente: f.carryOver, colchon: f.cushion, insights: texts,
  });
});

test('importación completa del CSV de ejemplo: dedupe, categorías y saldo', async () => {
  const s = await buildDemoState(TODAY);
  const acc = { ...s.accounts[0], id: 'acc-new', currentBalance: null, currentBalanceDate: null };
  s.accounts.push(acc);
  const a = analyzeCsv(new TextEncoder().encode(sampleCsv(TODAY)));
  assert.equal(a.headerIndex, 2);
  const { rows, errors } = applyMapping(a.rows, a.dataStart, a.mapping!);
  assert.equal(errors.length, 0);
  assert.ok(rows.length >= 60);

  const plan = await planImport(rows, acc, new Set(), 'ejemplo.csv');
  assert.equal(plan.toInsert.length, rows.length);
  const pending = categorizeBatch(plan.toInsert, s.rules, s.categories);
  const pct = 1 - pending.length / plan.toInsert.length;
  assert.ok(pct >= 0.85, `auto-categorizado ${Math.round(pct * 100)} %`);

  // Reimportar el mismo archivo: todo duplicado.
  const again = await planImport(rows, acc, new Set(plan.toInsert.map((t) => t.hash)), 'ejemplo.csv');
  assert.equal(again.toInsert.length, 0);
  assert.equal(again.duplicates.length, rows.length);

  s.transactions.push(...plan.toInsert);
  applyDetections(s);
  const mine = s.transactions.filter((t) => t.accountId === acc.id);
  assert.ok(mine.some((t) => t.isTransfer), 'traspaso a cuenta propia');
  assert.equal(accountBalance(acc, s.transactions), Math.round((acc.initialBalance + mine.filter((t) => t.date > acc.initialBalanceDate).reduce((x, t) => x + t.amount, 0)) * 100) / 100);

  // Sugerencia de regla al corregir.
  const merca = mine.find((t) => t.merchant === 'Mercadona')!;
  const sug = suggestRule(merca, s.transactions, 'cat-ocio');
  assert.ok(sug.affected.length >= 1);
});
