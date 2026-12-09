import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDemoState } from '../src/lib/demo';
import { analyzeCsv, applyMapping } from '../src/lib/csv';
import { fixedAndSubscriptions, payrollList, ruleMatchCount, deleteCategory, deleteAccount, exportCsv } from '../src/lib/settings';

const TODAY = '2026-12-09';

test('suscripciones con coste anual y nóminas con pagas extra', async () => {
  const s = await buildDemoState(TODAY);
  const f = fixedAndSubscriptions(s);
  const names = f.items.map((i) => i.merchant);
  assert.ok(names.includes('Spotify') && names.includes('Netflix'), names.join(', '));
  assert.ok(!f.items.some((i) => i.loanId), 'las cuotas del préstamo van aparte');
  // Netflix 13,99 + Spotify 11,99 + Basic-Fit 39 → al año
  assert.equal(f.subscriptionsAnnual, Math.round((13.99 + 11.99 + 39) * 12 * 100) / 100);
  const p = payrollList(s);
  assert.equal(p.lastNet, 2450);
  assert.ok(p.items.some((i) => i.extra));
});

test('contador de reglas, borrar categoría y cuenta', async () => {
  const s = await buildDemoState(TODAY);
  const rule = { id: 'r', pattern: 'mercadona', matchType: 'contains' as const, categoryId: 'cat-supermercado', priority: 10, createdAt: '' };
  s.rules.push(rule);
  assert.ok(ruleMatchCount(rule, s.transactions) >= 10);
  const n = s.transactions.filter((t) => t.categoryId === 'cat-supermercado').length;
  deleteCategory(s, 'cat-supermercado');
  assert.equal(s.rules.length, 0);
  assert.equal(s.transactions.filter((t) => !t.categoryId && t.needsReview).length >= n, true);
  const before = s.transactions.length;
  deleteAccount(s, 'demo-revolut');
  assert.ok(s.transactions.length < before);
  assert.ok(!s.transactions.some((t) => t.accountId === 'demo-revolut'));
});

test('exportar a CSV y volver a leerlo con el propio parser', async () => {
  const s = await buildDemoState(TODAY);
  const csv = exportCsv(s);
  assert.ok(csv.startsWith('﻿Fecha;Cuenta;Concepto'));
  const a = analyzeCsv(new TextEncoder().encode(csv));
  const { rows, errors } = applyMapping(a.rows, a.dataStart, a.mapping!);
  assert.equal(errors.length, 0);
  assert.equal(rows.length, s.transactions.length);
  const total = (xs: number[]) => Math.round(xs.reduce((x, y) => x + y, 0) * 100) / 100;
  assert.equal(total(rows.map((r) => r.amount)), total(s.transactions.map((t) => t.amount)));
});
