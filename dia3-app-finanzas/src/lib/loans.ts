// Préstamos con sistema francés y amortizaciones anticipadas.
// Cuota = P·i / (1 − (1+i)^−n), i = TIN/12/100.

import type { ISODate, Loan, Prepayment, PrepayMode, Transaction } from './types';
import { addMonths } from './dates';
import { normalizeForMatch } from './normalize';
import { round2 } from './format';

export type { PrepayMode } from './types';

export function frenchPayment(principal: number, tinPct: number, months: number): number {
  if (months <= 0) return round2(principal);
  const i = tinPct / 12 / 100;
  if (i === 0) return round2(principal / months);
  return round2((principal * i) / (1 - Math.pow(1 + i, -months)));
}

/** Cuotas necesarias para devolver `balance` con una cuota fija. */
export function monthsToRepay(balance: number, tinPct: number, payment: number): number {
  const i = tinPct / 12 / 100;
  if (balance <= 0) return 0;
  if (i === 0) return Math.ceil(balance / payment);
  const x = 1 - (balance * i) / payment;
  if (x <= 0) return Infinity;
  return Math.ceil(-Math.log(x) / Math.log(1 + i) - 1e-9);
}

export interface AmortRow {
  n: number; // 1..N
  date: ISODate;
  payment: number;
  interest: number;
  principal: number;
  balance: number; // pendiente tras pagar
  /** Amortizaciones anticipadas aplicadas justo antes de esta cuota. */
  prepaid: Array<{ date: ISODate; amount: number; mode: PrepayMode }>;
}

/**
 * Cuadro de amortización con amortizaciones anticipadas.
 * Una amortización con fecha anterior a la cuota k (y posterior a la k−1) se aplica antes de calcular la cuota k:
 * - reducir plazo: se mantiene la cuota y se recalcula el número de cuotas;
 * - reducir cuota: se mantiene el número de cuotas restantes y se recalcula la cuota.
 */
export function buildSchedule(loan: Pick<Loan, 'principal' | 'tin' | 'monthlyPayment' | 'termMonths' | 'startDate'> & { prepayments?: Prepayment[] }): AmortRow[] {
  const i = loan.tin / 12 / 100;
  const pre = [...(loan.prepayments ?? [])].sort((a, b) => a.date.localeCompare(b.date));
  const first = addMonths(loan.startDate, 1);
  const rows: AmortRow[] = [];
  let b = loan.principal;
  let c = loan.monthlyPayment;
  let left = loan.termMonths; // cuotas restantes, incluida la actual
  let p = 0;
  for (let k = 1; b > 0.005 && k <= 1200; k++) {
    const date = addMonths(first, k - 1);
    const prepaid: AmortRow['prepaid'] = [];
    while (p < pre.length && pre[p].date < date) {
      const x = pre[p++];
      const amount = round2(Math.min(x.amount, b));
      if (amount <= 0) continue;
      b = round2(b - amount);
      prepaid.push({ date: x.date, amount, mode: x.mode });
      if (b <= 0.005) break;
      if (x.mode === 'term') left = Math.min(left, monthsToRepay(b, loan.tin, c));
      else c = frenchPayment(b, loan.tin, left);
    }
    if (b <= 0.005) {
      if (rows.length) rows[rows.length - 1].prepaid.push(...prepaid);
      break;
    }
    const interest = round2(b * i);
    let pay = c;
    let princ = round2(pay - interest);
    if (left <= 1 || princ >= b - 0.005) {
      princ = round2(b);
      pay = round2(princ + interest);
    }
    if (princ <= 0) throw new Error('La cuota no cubre los intereses');
    b = round2(b - princ);
    rows.push({ n: k, date, payment: pay, interest, principal: princ, balance: b, prepaid });
    left--;
  }
  return rows;
}

export const amortizationSchedule = (loan: Loan) => buildSchedule(loan);

export interface LoanStatus {
  schedule: AmortRow[];
  paidCount: number;
  remainingCount: number;
  pending: number;
  interestPaid: number;
  interestPending: number;
  /** Intereses que te has ahorrado con las amortizaciones anticipadas hechas. */
  interestSavedByPrepayments: number;
  prepaidTotal: number;
  endDate: ISODate;
  pctAmortized: number; // 0..1
  nextPayment: AmortRow | null;
  currentPayment: number;
}

export function loanStatus(loan: Loan, today: ISODate): LoanStatus {
  const schedule = buildSchedule(loan);
  const paidCount = schedule.filter((r) => r.date <= today).length;
  const paid = schedule.slice(0, paidCount);
  const rest = schedule.slice(paidCount);
  const next = rest[0] ?? null;
  // Pendiente hoy: saldo al empezar el periodo de la próxima cuota, sin contar amortizaciones aún futuras.
  let pending = 0;
  if (next) {
    pending = next.balance + next.principal + next.prepaid.filter((x) => x.date > today).reduce((a, x) => a + x.amount, 0);
  }
  const noPrepay = buildSchedule({ ...loan, prepayments: [] });
  const totalInterest = schedule.reduce((a, r) => a + r.interest, 0);
  const totalInterestNoPrepay = noPrepay.reduce((a, r) => a + r.interest, 0);
  const prepaidTotal = (loan.prepayments ?? []).filter((x) => x.date <= today).reduce((a, x) => a + x.amount, 0);
  return {
    schedule,
    paidCount,
    remainingCount: rest.length,
    pending: round2(pending),
    interestPaid: round2(paid.reduce((a, r) => a + r.interest, 0)),
    interestPending: round2(rest.reduce((a, r) => a + r.interest, 0)),
    interestSavedByPrepayments: round2(totalInterestNoPrepay - totalInterest),
    prepaidTotal: round2(prepaidTotal),
    endDate: schedule.length ? schedule[schedule.length - 1].date : loan.startDate,
    pctAmortized: loan.principal > 0 ? 1 - pending / loan.principal : 1,
    nextPayment: next,
    currentPayment: next?.payment ?? 0,
  };
}

export interface PrepayResult {
  amount: number;
  newPending: number;
  interestSaved: number;
  newEndDate: ISODate;
  newPayment: number;
  monthsSaved: number;
}

/** Simula amortizar hoy `extra` €: reducir plazo (misma cuota) o reducir cuota (mismo plazo). */
export function simulatePrepayment(loan: Loan, today: ISODate, extra: number, mode: PrepayMode): PrepayResult {
  const base = loanStatus(loan, today);
  const amount = round2(Math.max(0, Math.min(extra, base.pending)));
  const sim = loanStatus({ ...loan, prepayments: [...(loan.prepayments ?? []), { id: 'sim', date: today, amount, mode }] }, today);
  return {
    amount,
    newPending: round2(base.pending - amount),
    interestSaved: round2(base.interestPending - sim.interestPending),
    newEndDate: sim.remainingCount ? sim.endDate : today,
    newPayment: sim.nextPayment?.payment ?? 0,
    monthsSaved: base.remainingCount - sim.remainingCount,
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

const PREPAY_WORDS = /\b(amortizacion|amort|cancelacion parcial|anticipad[ao])\b/;

/** ¿Este cargo vinculado es una amortización anticipada (no una cuota)? */
export const looksLikePrepayment = (t: Pick<Transaction, 'descriptionRaw'>) => PREPAY_WORDS.test(normalizeForMatch(t.descriptionRaw));

/** Amortizaciones encontradas en los movimientos que aún no están en el historial del préstamo. */
export function prepaymentCandidates(loan: Loan, txs: Transaction[]): Transaction[] {
  const known = new Set((loan.prepayments ?? []).map((p) => p.transactionId).filter(Boolean));
  const knownKeys = new Set((loan.prepayments ?? []).map((p) => `${p.date}|${p.amount.toFixed(2)}`));
  return matchLoanCharges(loan, txs).filter(
    (t) => looksLikePrepayment(t) && !known.has(t.id) && !knownKeys.has(`${t.date}|${(-t.amount).toFixed(2)}`),
  );
}
