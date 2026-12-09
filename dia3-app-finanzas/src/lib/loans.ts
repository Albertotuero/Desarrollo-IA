// Préstamos con sistema francés. Cuota = P·i / (1 − (1+i)^−n), i = TIN/12/100.

import type { ISODate, Loan, Transaction } from './types';
import { addMonths, monthsBetween } from './dates';
import { normalizeForMatch } from './normalize';
import { round2 } from './format';

export function frenchPayment(principal: number, tinPct: number, months: number): number {
  if (months <= 0) return 0;
  const i = tinPct / 12 / 100;
  if (i === 0) return round2(principal / months);
  return round2((principal * i) / (1 - Math.pow(1 + i, -months)));
}

export interface AmortRow {
  n: number; // 1..N
  date: ISODate;
  payment: number;
  interest: number;
  principal: number;
  balance: number; // pendiente tras pagar
}

/** Tabla a partir de un saldo, con cuota fija; la última cuota se ajusta. */
export function scheduleFrom(balance: number, tinPct: number, payment: number, firstDate: ISODate, startN = 1, maxRows = 1200): AmortRow[] {
  const i = tinPct / 12 / 100;
  const rows: AmortRow[] = [];
  let b = balance;
  let n = startN;
  let date = firstDate;
  while (b > 0.005 && rows.length < maxRows) {
    const interest = round2(b * i);
    let pay = payment;
    if (pay <= interest) throw new Error('La cuota no cubre los intereses');
    let princ = round2(pay - interest);
    if (princ >= b - 0.005) {
      princ = round2(b);
      pay = round2(princ + interest);
    }
    b = round2(b - princ);
    rows.push({ n, date, payment: pay, interest, principal: princ, balance: b });
    n++;
    date = addMonths(firstDate, rows.length);
  }
  return rows;
}

/** Cuadro completo: primera cuota un mes después de la fecha de inicio. */
export function amortizationSchedule(loan: Loan): AmortRow[] {
  return scheduleFrom(loan.principal, loan.tin, loan.monthlyPayment, addMonths(loan.startDate, 1));
}

export interface LoanStatus {
  schedule: AmortRow[];
  paidCount: number;
  pending: number;
  interestPaid: number;
  interestPending: number;
  endDate: ISODate;
  pctAmortized: number; // 0..1
  nextPayment: AmortRow | null;
}

export function loanStatus(loan: Loan, today: ISODate): LoanStatus {
  const schedule = amortizationSchedule(loan);
  const paidCount = Math.max(0, Math.min(schedule.length, schedule.filter((r) => r.date <= today).length));
  const paid = schedule.slice(0, paidCount);
  const rest = schedule.slice(paidCount);
  const pending = paidCount === 0 ? loan.principal : schedule[paidCount - 1].balance;
  return {
    schedule,
    paidCount,
    pending: round2(pending),
    interestPaid: round2(paid.reduce((a, r) => a + r.interest, 0)),
    interestPending: round2(rest.reduce((a, r) => a + r.interest, 0)),
    endDate: schedule.length ? schedule[schedule.length - 1].date : loan.startDate,
    pctAmortized: loan.principal > 0 ? 1 - pending / loan.principal : 1,
    nextPayment: rest[0] ?? null,
  };
}

export type PrepayMode = 'term' | 'payment';

export interface PrepayResult {
  newPending: number;
  interestSaved: number;
  newEndDate: ISODate;
  newPayment: number;
  monthsSaved: number;
}

/** Amortización anticipada hoy de `extra` €: reducir plazo (misma cuota) o reducir cuota (mismo plazo). */
export function simulatePrepayment(loan: Loan, today: ISODate, extra: number, mode: PrepayMode): PrepayResult {
  const st = loanStatus(loan, today);
  const remainingRows = st.schedule.length - st.paidCount;
  const amount = Math.max(0, Math.min(extra, st.pending));
  const newPending = round2(st.pending - amount);
  if (remainingRows === 0 || newPending <= 0) {
    return { newPending: 0, interestSaved: st.interestPending, newEndDate: today, newPayment: 0, monthsSaved: remainingRows };
  }
  const firstDate = st.nextPayment!.date;
  const newPayment = mode === 'term' ? loan.monthlyPayment : frenchPayment(newPending, loan.tin, remainingRows);
  const sched = scheduleFrom(newPending, loan.tin, newPayment, firstDate, st.paidCount + 1);
  const newInterest = sched.reduce((a, r) => a + r.interest, 0);
  return {
    newPending,
    interestSaved: round2(st.interestPending - newInterest),
    newEndDate: sched[sched.length - 1].date,
    newPayment,
    monthsSaved: remainingRows - sched.length,
  };
}

/** Transacciones cuyo concepto contiene la palabra clave del préstamo. */
export function matchLoanCharges(loan: Loan, txs: Transaction[]): Transaction[] {
  const k = normalizeForMatch(loan.matchKeyword);
  if (!k) return [];
  return txs.filter(
    (t) => t.amount < 0 && (!loan.accountId || t.accountId === loan.accountId) && normalizeForMatch(t.descriptionRaw).includes(k),
  );
}

export const monthsElapsed = (loan: Loan, today: ISODate) => Math.max(0, monthsBetween(loan.startDate, today));
