// Todos los cálculos de la app: funciones puras sobre FinanceState.

import type { Account, Category, FinanceState, ISODate, Transaction } from './types';
import { addDays, addMonthKey, addMonths, daysInMonth, monthOf, monthRange, parseISO, toISO, type MonthKey } from './dates';
import { detectPayroll, detectRecurring, projectCharges, type RecurringCharge } from './detect';
import { loanStatus } from './loans';
import { round2 } from './format';
import { normalizeForMatch } from './normalize';

// ---------- Clasificación básica ----------

export function categoryMap(categories: Category[]) {
  return new Map(categories.map((c) => [c.id, c]));
}

type CatMap = Map<string, Category>;

/** Transferencias internas y movimientos a ahorro/inversión no cuentan como ingreso ni gasto. */
export function isNeutral(t: Transaction, cats: CatMap): boolean {
  if (t.isTransfer) return true;
  const k = t.categoryId ? cats.get(t.categoryId)?.kind : undefined;
  return k === 'transfer' || k === 'saving';
}

/** Ingreso: positivo, no neutro y no es una devolución dentro de una categoría de gasto. */
export function isIncome(t: Transaction, cats: CatMap): boolean {
  if (t.amount <= 0 || isNeutral(t, cats)) return false;
  const k = t.categoryId ? cats.get(t.categoryId)?.kind : undefined;
  return k !== 'expense';
}

/** Gasto (incluye devoluciones con signo positivo en categorías de gasto, que restan). */
export function isExpenseLike(t: Transaction, cats: CatMap): boolean {
  if (isNeutral(t, cats)) return false;
  if (t.amount < 0) return true;
  const k = t.categoryId ? cats.get(t.categoryId)?.kind : undefined;
  return k === 'expense';
}

/** Importe de gasto en positivo (una devolución da negativo). */
export const expenseValue = (t: Transaction) => -t.amount;

export const txMonth = (t: Transaction) => monthOf(t.date);

export function firstDataMonth(txs: Transaction[]): MonthKey | null {
  let min: string | null = null;
  for (const t of txs) if (!min || t.date < min) min = t.date;
  return min ? monthOf(min) : null;
}

// ---------- Resumen mensual ----------

export interface MonthSummary {
  /** 'YYYY-MM' */
  month: MonthKey;
  income: number;
  expenses: number;
  net: number;
  rate: number | null; // null si no hubo ingresos
}

/** `untilDay`: solo hasta ese día del mes (para comparar el mes en curso con el mismo tramo del anterior). */
export function monthSummary(txs: Transaction[], cats: CatMap, month: MonthKey, untilDay?: number): MonthSummary {
  let income = 0;
  let expenses = 0;
  for (const t of txs) {
    if (txMonth(t) !== month) continue;
    if (untilDay !== undefined && Number(t.date.slice(8, 10)) > untilDay) continue;
    if (isIncome(t, cats)) income += t.amount;
    else if (isExpenseLike(t, cats)) expenses += expenseValue(t);
  }
  income = round2(income);
  expenses = round2(expenses);
  const net = round2(income - expenses);
  return { month, income, expenses, net, rate: income > 0 ? net / income : null };
}

export function monthlySeries(txs: Transaction[], cats: CatMap, endMonth: MonthKey, n: number): MonthSummary[] {
  return monthRange(addMonthKey(endMonth, -(n - 1)), endMonth).map((m) => monthSummary(txs, cats, m));
}

/** Variación relativa (null si la base es 0). */
export const delta = (current: number, previous: number) => (previous === 0 ? null : (current - previous) / Math.abs(previous));

/** Meses [m-3, m-1] que tienen datos. */
function previousDataMonths(month: MonthKey, first: MonthKey | null, count = 3): MonthKey[] {
  if (!first) return [];
  return monthRange(addMonthKey(month, -count), addMonthKey(month, -1)).filter((m) => m >= first);
}

// ---------- Categorías ----------

export interface CategoryBreakdownRow {
  category: Category | null; // null = sin categoría
  amount: number;
  share: number; // 0..1 del total de gastos del mes
  avg3: number | null; // media de los 3 meses anteriores con datos
  vsAvg: number | null; // variación relativa
}

export function categoryBreakdown(state: FinanceState, month: MonthKey, opts: { fixed?: boolean } = {}): CategoryBreakdownRow[] {
  const cats = categoryMap(state.categories);
  const first = firstDataMonth(state.transactions);
  const prev = previousDataMonths(month, first);
  const totals = new Map<string, number>();
  const prevTotals = new Map<string, number>();
  for (const t of state.transactions) {
    if (!isExpenseLike(t, cats)) continue;
    const c = t.categoryId ? cats.get(t.categoryId) : undefined;
    if (opts.fixed !== undefined && !!c?.isFixed !== opts.fixed) continue;
    const key = t.categoryId ?? '__none__';
    const m = txMonth(t);
    if (m === month) totals.set(key, (totals.get(key) ?? 0) + expenseValue(t));
    else if (prev.includes(m)) prevTotals.set(key, (prevTotals.get(key) ?? 0) + expenseValue(t));
  }
  const total = [...totals.values()].reduce((a, b) => a + b, 0);
  const rows: CategoryBreakdownRow[] = [...totals.entries()]
    .filter(([, v]) => v > 0.005)
    .map(([key, amount]) => {
      const avg3 = prev.length ? (prevTotals.get(key) ?? 0) / prev.length : null;
      return {
        category: key === '__none__' ? null : cats.get(key) ?? null,
        amount: round2(amount),
        share: total > 0 ? amount / total : 0,
        avg3: avg3 === null ? null : round2(avg3),
        vsAvg: avg3 ? (amount - avg3) / avg3 : null,
      };
    });
  return rows.sort((a, b) => b.amount - a.amount);
}

/** "Dónde has ahorrado": categorías por debajo de su media con el importe ahorrado. */
export function whereYouSaved(state: FinanceState, month: MonthKey) {
  const cats = categoryMap(state.categories);
  const first = firstDataMonth(state.transactions);
  const prev = previousDataMonths(month, first);
  if (!prev.length) return [];
  const cur = new Map<string, number>();
  const old = new Map<string, number>();
  for (const t of state.transactions) {
    if (!isExpenseLike(t, cats) || !t.categoryId) continue;
    const c = cats.get(t.categoryId);
    if (!c || c.isFixed) continue;
    const m = txMonth(t);
    if (m === month) cur.set(t.categoryId, (cur.get(t.categoryId) ?? 0) + expenseValue(t));
    else if (prev.includes(m)) old.set(t.categoryId, (old.get(t.categoryId) ?? 0) + expenseValue(t));
  }
  return [...old.entries()]
    .map(([id, sum]) => {
      const avg = sum / prev.length;
      const now = cur.get(id) ?? 0;
      return { category: cats.get(id)!, average: round2(avg), current: round2(now), saved: round2(avg - now) };
    })
    .filter((r) => r.saved >= 5)
    .sort((a, b) => b.saved - a.saved);
}

// ---------- Saldos y patrimonio ----------

export function accountBalance(account: Account, txs: Transaction[]): number {
  const mine = txs.filter((t) => t.accountId === account.id);
  if (account.currentBalance !== null && account.currentBalanceDate) {
    // Saldo real del CSV + movimientos manuales posteriores.
    const after = mine.filter((t) => t.date > account.currentBalanceDate! && t.source !== 'csv');
    return round2(account.currentBalance + after.reduce((a, t) => a + t.amount, 0));
  }
  const after = mine.filter((t) => t.date > account.initialBalanceDate);
  return round2(account.initialBalance + after.reduce((a, t) => a + t.amount, 0));
}

export function totalBalance(state: FinanceState): number {
  return round2(state.accounts.filter((a) => !a.archived).reduce((s, a) => s + accountBalance(a, state.transactions), 0));
}

export function totalDebt(state: FinanceState, today: ISODate): number {
  return round2(state.loans.reduce((s, l) => s + loanStatus(l, today).pending, 0));
}

export function netWorth(state: FinanceState, today: ISODate): number {
  return round2(totalBalance(state) - totalDebt(state, today));
}

/** Patrimonio a final de mes (para la variación del mes en Inicio). */
export function netWorthAt(state: FinanceState, date: ISODate): number {
  const txsUntil = state.transactions.filter((t) => t.date <= date);
  let bal = 0;
  for (const a of state.accounts.filter((x) => !x.archived)) {
    const mine = state.transactions.filter((t) => t.accountId === a.id);
    // Con saldo de CSV: se reconstruye hacia atrás restando lo posterior.
    if (a.currentBalance !== null && a.currentBalanceDate) {
      const later = mine.filter((t) => t.date > date && t.date <= a.currentBalanceDate!);
      const after = mine.filter((t) => t.date > a.currentBalanceDate! && t.source !== 'csv' && t.date <= date);
      bal += a.currentBalance - later.reduce((s, t) => s + t.amount, 0) + after.reduce((s, t) => s + t.amount, 0);
    } else {
      bal += a.initialBalance + txsUntil.filter((t) => t.accountId === a.id && t.date > a.initialBalanceDate).reduce((s, t) => s + t.amount, 0);
    }
  }
  return round2(bal - totalDebt(state, date));
}

// ---------- Nóminas ----------

export function payrollStats(state: FinanceState) {
  const info = detectPayroll(state.transactions, state.categories);
  const list = state.transactions.filter((t) => info.ids.has(t.id)).sort((a, b) => a.date.localeCompare(b.date));
  const regular = list.filter((t) => !info.extraIds.has(t.id));
  const last = regular[regular.length - 1] ?? null;
  const prev = regular[regular.length - 2] ?? null;
  const last12 = last ? regular.filter((t) => t.date > addMonths(last.date, -12)) : [];
  return {
    payslips: list,
    extraIds: info.extraIds,
    lastNet: last?.amount ?? null,
    lastDate: last?.date ?? null,
    avg12: last12.length ? round2(last12.reduce((a, t) => a + t.amount, 0) / last12.length) : null,
    variation: last && prev ? delta(last.amount, prev.amount) : null,
  };
}

export function nextPayrollDate(state: FinanceState, today: ISODate): ISODate {
  const { lastDate } = payrollStats(state);
  if (!lastDate) {
    const { y, m } = parseISO(today);
    return toISO(y, m, daysInMonth(y, m));
  }
  let d = addMonths(lastDate, 1);
  while (d <= today) d = addMonths(d, 1);
  return d;
}

// ---------- Recurrentes y próximos cargos ----------

export function recurringCharges(state: FinanceState): RecurringCharge[] {
  return detectRecurring(state.transactions);
}

export interface UpcomingCharge {
  date: ISODate;
  label: string;
  amount: number; // negativo
  kind: 'recurring' | 'loan';
  categoryId: string | null;
}

export function upcomingCharges(state: FinanceState, from: ISODate, to: ISODate): UpcomingCharge[] {
  const out: UpcomingCharge[] = [];
  const loanCat = state.categories.find((c) => normalizeForMatch(c.name) === 'prestamos');
  for (const p of projectCharges(recurringCharges(state), from, to)) {
    if (p.charge.loanId) continue; // las cuotas salen del préstamo
    if (loanCat && p.charge.categoryId === loanCat.id && state.loans.length) continue;
    out.push({ date: p.date, label: p.charge.merchant, amount: p.amount, kind: 'recurring', categoryId: p.charge.categoryId });
  }
  for (const loan of state.loans) {
    for (const r of loanStatus(loan, from).schedule) {
      if (r.date > from && r.date <= to) out.push({ date: r.date, label: loan.name, amount: -r.payment, kind: 'loan', categoryId: loanCat?.id ?? null });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ---------- Fondo de formación ----------

export interface TrainingFund {
  month: MonthKey;
  fixedAvg: number; // gastos_fijos_medios
  cushion: number; // colchón
  committed: number; // comprometido hasta la próxima nómina
  nextPayroll: ISODate;
  totalBalance: number;
  freeBalance: number; // saldo_libre
  avgNetSavings: number; // media de ahorro neto 3 meses
  monthlyBase: number; // training_pct × max(0, media)
  carryOver: number; // remanente de meses anteriores (con tope)
  carryCap: number; // tope del remanente = meses × presupuesto mensual
  spentThisMonth: number;
  budget: number; // presupuesto
  available: number; // disponible
  reason: string | null; // por qué es 0
}

function trainingSpent(txs: Transaction[], cats: CatMap, month: MonthKey): number {
  let s = 0;
  for (const t of txs) {
    if (txMonth(t) !== month || !t.categoryId) continue;
    const c = cats.get(t.categoryId);
    if (c && normalizeForMatch(c.name) === 'formacion' && !isNeutral(t, cats)) s += expenseValue(t);
  }
  return s;
}

function avgNetSavings(txs: Transaction[], cats: CatMap, month: MonthKey, first: MonthKey | null): number {
  const prev = previousDataMonths(month, first);
  if (!prev.length) return 0;
  return prev.reduce((a, m) => a + monthSummary(txs, cats, m).net, 0) / prev.length;
}

export function fixedMonthlyAverage(state: FinanceState, month: MonthKey, today: ISODate): number {
  const cats = categoryMap(state.categories);
  const first = firstDataMonth(state.transactions);
  const prev = previousDataMonths(month, first);
  const hasLoans = state.loans.length > 0;
  let sum = 0;
  for (const t of state.transactions) {
    if (!prev.includes(txMonth(t)) || !isExpenseLike(t, cats) || !t.categoryId) continue;
    const c = cats.get(t.categoryId);
    if (!c?.isFixed) continue;
    // Las cuotas se suman aparte desde los préstamos para no contarlas dos veces.
    if (t.loanId || (hasLoans && normalizeForMatch(c.name) === 'prestamos')) continue;
    sum += expenseValue(t);
  }
  const fixed = prev.length ? sum / prev.length : 0;
  const loanPayments = state.loans.reduce((a, l) => {
    const st = loanStatus(l, today);
    return a + (st.nextPayment ? st.currentPayment : 0);
  }, 0);
  return round2(fixed + loanPayments);
}

export function trainingFund(state: FinanceState, today: ISODate): TrainingFund {
  const cats = categoryMap(state.categories);
  const month = monthOf(today);
  const first = firstDataMonth(state.transactions);
  const pct = state.profile.trainingPct;

  const fixedAvg = fixedMonthlyAverage(state, month, today);
  const cushion = round2(state.profile.emergencyMonths * fixedAvg);
  const nextPayroll = nextPayrollDate(state, today);
  const committed = round2(-upcomingCharges(state, today, nextPayroll).reduce((a, c) => a + c.amount, 0));
  const balance = totalBalance(state);
  const freeBalance = round2(balance - cushion - committed);

  // Remanente: lo presupuestado y no gastado desde el primer mes con datos, nunca negativo
  // y con tope de N meses de presupuesto (para que no se acumule sin límite).
  const capMonths = Math.max(0, state.profile.trainingCarryMonths ?? 3);
  let carry = 0;
  if (first) {
    for (const m of monthRange(first, addMonthKey(month, -1))) {
      const base = pct * Math.max(0, avgNetSavings(state.transactions, cats, m, first));
      carry = Math.min(capMonths * base, Math.max(0, carry + base - trainingSpent(state.transactions, cats, m)));
    }
  }
  const avgNet = avgNetSavings(state.transactions, cats, month, first);
  const monthlyBase = round2(pct * Math.max(0, avgNet));
  const carryCap = round2(capMonths * monthlyBase);
  carry = Math.min(carry, carryCap);
  const spent = round2(trainingSpent(state.transactions, cats, month));
  const budget = round2(monthlyBase + carry - spent);
  const available = round2(Math.max(0, Math.min(budget, freeBalance)));

  let reason: string | null = null;
  if (available <= 0) {
    if (freeBalance <= 0) {
      const n = state.profile.emergencyMonths;
      reason = `Tu saldo libre aún no cubre ${n} ${n === 1 ? 'mes' : 'meses'} de colchón y los cargos previstos.`;
    } else if (pct === 0) reason = 'Tienes el porcentaje de formación al 0 %.';
    else if (spent > 0 && monthlyBase + carry > 0) reason = 'Ya has gastado el presupuesto de formación de este mes.';
    else if (!first) reason = 'Aún no hay movimientos. Importa un CSV para calcularlo.';
    else reason = 'Tu ahorro medio de los últimos 3 meses no es positivo.';
  }

  return {
    month, fixedAvg, cushion, committed, nextPayroll, totalBalance: balance, freeBalance,
    avgNetSavings: round2(avgNet), monthlyBase, carryOver: round2(carry), carryCap, spentThisMonth: spent, budget, available, reason,
  };
}

/** Meses hasta poder pagar un objetivo con el presupuesto mensual medio (null si nunca). */
export function monthsToReach(price: number, fund: TrainingFund): number | null {
  if (fund.available >= price) return 0;
  if (fund.monthlyBase <= 0) return null;
  return Math.ceil((price - fund.available) / fund.monthlyBase);
}

export function trainingHistory(state: FinanceState, endMonth: MonthKey, n = 6) {
  const cats = categoryMap(state.categories);
  return monthRange(addMonthKey(endMonth, -(n - 1)), endMonth).map((m) => ({ month: m, spent: round2(trainingSpent(state.transactions, cats, m)) }));
}

// ---------- Ahorro ----------

export function savingsStats(state: FinanceState, endMonth: MonthKey, n = 12) {
  const cats = categoryMap(state.categories);
  const first = firstDataMonth(state.transactions);
  const series = monthlySeries(state.transactions, cats, endMonth, n).filter((s) => first && s.month >= first);
  const avg = series.length ? round2(series.reduce((a, s) => a + s.net, 0) / series.length) : 0;
  const best = series.reduce<MonthSummary | null>((b, s) => (!b || s.net > b.net ? s : b), null);
  return { series, avg, best };
}

// ---------- Insights deterministas ----------

export interface Insight {
  id: string;
  tone: 'positive' | 'negative' | 'neutral';
  icon: string; // lucide
  text: string;
}

const fmt = (n: number) => new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + ' €';
const fmtPct = (r: number) => `${r > 0 ? '+' : '−'}${Math.round(Math.abs(r) * 100)} %`;

/** Hasta 3 insights calculados por reglas, nunca por IA. */
export function insights(state: FinanceState, month: MonthKey, today?: ISODate, max = 3): Insight[] {
  // Mes en curso: aún no ha terminado, así que solo se avisa de subidas (bajar "a mitad de mes" no significa nada).
  const partial = !!today && monthOf(today) === month;
  const cats = categoryMap(state.categories);
  const out: Insight[] = [];
  const first = firstDataMonth(state.transactions);

  // 1. Una categoría ±15 % frente a su media de 3 meses (la de mayor diferencia en euros, ≥ 20 €).
  const rows = categoryBreakdown(state, month).filter(
    (r) => r.category && r.avg3 && r.vsAvg !== null && Math.abs(r.vsAvg) >= 0.15 && Math.abs(r.amount - r.avg3) >= 20 && (!partial || r.vsAvg > 0),
  );
  rows.sort((a, b) => Math.abs(b.amount - b.avg3!) - Math.abs(a.amount - a.avg3!));
  if (rows[0]) {
    const r = rows[0];
    out.push({
      id: `cat-${r.category!.id}`,
      tone: r.vsAvg! > 0 ? 'negative' : 'positive',
      icon: r.vsAvg! > 0 ? 'trending-up' : 'trending-down',
      text: `${r.category!.name} ${fmtPct(r.vsAvg!)} frente a tu media`,
    });
  }

  // 2. Mejor tasa de ahorro en 6 meses.
  const series = monthlySeries(state.transactions, cats, month, 6).filter((s) => first && s.month >= first && s.rate !== null);
  const cur = series.find((s) => s.month === month);
  if (cur && series.length >= 3 && cur.rate! > 0 && series.every((s) => s.month === month || s.rate! < cur.rate!)) {
    out.push({ id: 'best-rate', tone: 'positive', icon: 'award', text: `Tu tasa de ahorro es la mejor en ${series.length} meses` });
  }

  // 3. Suscripción (o recurrente) que ha subido de precio.
  const monthEnd = toISO(Number(month.slice(0, 4)), Number(month.slice(5, 7)), daysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7))));
  const raised = recurringCharges({ ...state, transactions: state.transactions.filter((t) => t.date <= monthEnd) })
    .filter((c) => c.previousAmount !== null && Math.abs(c.lastAmount) > Math.abs(c.previousAmount) + 0.005 && monthOf(c.lastDate) === month && !c.loanId);
  if (raised[0]) {
    const c = raised[0];
    out.push({ id: `raise-${c.key}`, tone: 'negative', icon: 'arrow-up-right', text: `${c.merchant} ha subido de ${fmt(Math.abs(c.previousAmount!))} a ${fmt(Math.abs(c.lastAmount))}` });
  }

  // 4. Gasto inusual: > 2× la media por movimiento de su categoría (con historial suficiente).
  if (out.length < max) {
    const hist = new Map<string, number[]>();
    for (const t of state.transactions) {
      if (!t.categoryId || t.amount >= 0 || !isExpenseLike(t, cats) || txMonth(t) >= month) continue;
      (hist.get(t.categoryId) ?? hist.set(t.categoryId, []).get(t.categoryId)!).push(-t.amount);
    }
    const candidates = state.transactions
      .filter((t) => txMonth(t) === month && t.amount < 0 && t.categoryId && isExpenseLike(t, cats) && !t.loanId)
      .map((t) => {
        const h = hist.get(t.categoryId!) ?? [];
        const avg = h.length ? h.reduce((a, b) => a + b, 0) / h.length : 0;
        return { t, avg, n: h.length };
      })
      .filter((x) => x.n >= 3 && -x.t.amount > 2 * x.avg && -x.t.amount >= 30)
      // Si ya hay un insight de su categoría, este gasto lo explica: se dice solo una vez.
      .filter((x) => !out.some((i) => i.id === `cat-${x.t.categoryId}`))
      .sort((a, b) => -b.t.amount / b.avg - -a.t.amount / a.avg);
    if (candidates[0]) {
      const { t, avg } = candidates[0];
      out.push({ id: `unusual-${t.id}`, tone: 'neutral', icon: 'alert-circle', text: `Gasto inusual en ${t.merchant}: ${fmt(-t.amount)} (${(-t.amount / avg).toFixed(1).replace('.', ',')}× tu media)` });
    }
  }

  return out.slice(0, max);
}

// ---------- Dashboard (Inicio) ----------

export function dashboard(state: FinanceState, today: ISODate, month: MonthKey = monthOf(today)) {
  const cats = categoryMap(state.categories);
  const cur = monthSummary(state.transactions, cats, month);
  // Mes en curso: se compara con el mismo tramo del mes anterior (del 1 al día de hoy).
  const partialDay = monthOf(today) === month ? Number(today.slice(8, 10)) : undefined;
  const prev = monthSummary(state.transactions, cats, addMonthKey(month, -1), partialDay);
  const prevMonthEnd = addDays(month + '-01', -1);
  const nw = netWorth(state, today);
  return {
    netWorth: nw,
    netWorthDelta: round2(nw - netWorthAt(state, prevMonthEnd)),
    month: cur,
    previous: prev,
    partial: partialDay !== undefined,
    deltas: {
      income: delta(cur.income, prev.income),
      expenses: delta(cur.expenses, prev.expenses),
      net: delta(cur.net, prev.net),
      rate: cur.rate !== null && prev.rate !== null ? cur.rate - prev.rate : null, // en puntos
    },
    training: trainingFund(state, today),
    flow: monthlySeries(state.transactions, cats, month, 6),
    topCategories: categoryBreakdown(state, month).slice(0, 5),
    upcoming: upcomingCharges(state, today, addDays(today, 7)),
    accounts: state.accounts.filter((a) => !a.archived).map((a) => ({ account: a, balance: accountBalance(a, state.transactions) })),
    insights: insights(state, month, today),
    debt: totalDebt(state, today),
  };
}
