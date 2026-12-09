import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSchedule, frenchPayment, loanStatus, simulatePrepayment, prepaymentCandidates } from '../src/lib/loans';
import type { Loan, Transaction } from '../src/lib/types';

// Préstamo inventado: 20.000 € al 6,5 % a 60 meses, firmado el 10 de enero de 2026.
const base: Loan = {
  id: 'l', name: 'Personal', lender: 'Banco', principal: 20000, tin: 6.5, termMonths: 60, startDate: '2026-01-10',
  monthlyPayment: frenchPayment(20000, 6.5, 60), prepayments: [], accountId: null, matchKeyword: 'prestamo', createdAt: '',
};

test('sin amortizaciones: 60 cuotas y capital devuelto', () => {
  const s = buildSchedule(base);
  assert.equal(s.length, 60);
  assert.equal(s[0].date, '2026-02-10');
  assert.ok(Math.abs(s.reduce((a, r) => a + r.principal, 0) - 20000) < 0.02);
  assert.equal(s[59].balance, 0);
});

test('reducir plazo mantiene la cuota y acorta; reducir cuota mantiene el plazo', () => {
  const term = buildSchedule({ ...base, prepayments: [{ id: 'a', date: '2026-06-20', amount: 2000, mode: 'term' }] });
  assert.ok(term.length < 60);
  assert.equal(term[10].payment, base.monthlyPayment);
  assert.equal(term[5].prepaid[0].amount, 2000, 'se aplica antes de la cuota de julio');

  const pay = buildSchedule({ ...base, prepayments: [{ id: 'b', date: '2026-06-20', amount: 2000, mode: 'payment' }] });
  assert.equal(pay.length, 60);
  assert.ok(pay[5].payment < base.monthlyPayment);
  assert.ok(Math.abs(pay.reduce((a, r) => a + r.principal, 0) + 2000 - 20000) < 0.05);
});

test('estado y simulador con historial de amortizaciones', () => {
  const loan: Loan = { ...base, prepayments: [
    { id: 'a', date: '2026-05-25', amount: 1000, mode: 'term' },
    { id: 'b', date: '2026-09-25', amount: 1000, mode: 'payment' },
  ] };
  const st = loanStatus(loan, '2026-12-09');
  assert.equal(st.paidCount, 10); // de febrero a noviembre; la de diciembre es el día 10
  assert.equal(st.prepaidTotal, 2000);
  assert.ok(st.interestSavedByPrepayments > 0);
  assert.ok(st.currentPayment < base.monthlyPayment);
  // Una amortización hecha hoy, después de la última cuota, ya cuenta en el pendiente de hoy.
  const st2 = loanStatus({ ...loan, prepayments: [...loan.prepayments, { id: 'c', date: '2026-12-09', amount: 500, mode: 'payment' }] }, '2026-12-09');
  assert.equal(Math.round((st.pending - st2.pending) * 100) / 100, 500);
  const t = simulatePrepayment(loan, '2026-12-09', 2000, 'term');
  const p = simulatePrepayment(loan, '2026-12-09', 2000, 'payment');
  assert.ok(t.monthsSaved > 0 && t.newPayment === st.currentPayment);
  assert.ok(p.monthsSaved === 0 && p.newPayment < st.currentPayment);
  assert.ok(t.interestSaved > p.interestSaved);
});

test('detecta amortizaciones en los movimientos que faltan en el historial', () => {
  const tx = (id: string, date: string, amount: number, d: string) => ({ id, date, amount, descriptionRaw: d, accountId: 'x' }) as Transaction;
  const txs = [tx('1', '2026-11-03', -401.52, 'Cargo cuota de préstamo'), tx('2', '2026-11-27', -1000, 'Amortización parcial de préstamo'), tx('3', '2026-10-27', -1000, 'Amortización parcial de préstamo')];
  const loan: Loan = { ...base, prepayments: [{ id: 'p', date: '2026-10-27', amount: 1000, mode: 'payment' }] };
  assert.deepEqual(prepaymentCandidates(loan, txs).map((t) => t.id), ['2']);
});
