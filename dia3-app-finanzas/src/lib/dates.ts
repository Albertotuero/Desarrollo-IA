import type { ISODate } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

export function toISO(y: number, m: number, d: number): ISODate {
  return `${y}-${pad(m)}-${pad(d)}`;
}

export function parseISO(iso: ISODate): { y: number; m: number; d: number } {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m, d };
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Días entre dos fechas ISO (b - a). */
export function diffDays(a: ISODate, b: ISODate): number {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

export function addDays(iso: ISODate, days: number): ISODate {
  const t = new Date(Date.parse(iso + 'T00:00:00Z') + days * 86400000);
  return toISO(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/** Suma meses conservando el día cuando existe (31 ene + 1 mes = 28/29 feb). */
export function addMonths(iso: ISODate, months: number): ISODate {
  const { y, m, d } = parseISO(iso);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return toISO(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export type MonthKey = string; // 'YYYY-MM'

export const monthOf = (iso: ISODate): MonthKey => iso.slice(0, 7);

export function addMonthKey(mk: MonthKey, n: number): MonthKey {
  return monthOf(addMonths(mk + '-01', n));
}

/** Meses completos transcurridos de a a b (a <= b), contando por día del mes. */
export function monthsBetween(a: ISODate, b: ISODate): number {
  const pa = parseISO(a);
  const pb = parseISO(b);
  let n = (pb.y - pa.y) * 12 + (pb.m - pa.m);
  if (pb.d < pa.d && pb.d < daysInMonth(pb.y, pb.m)) n -= 1;
  return n;
}

/** Lista de meses [from..to] ambos incluidos. */
export function monthRange(from: MonthKey, to: MonthKey): MonthKey[] {
  const out: MonthKey[] = [];
  for (let k = from; k <= to; k = addMonthKey(k, 1)) out.push(k);
  return out;
}

export function todayISO(): ISODate {
  const t = new Date();
  return toISO(t.getFullYear(), t.getMonth() + 1, t.getDate());
}
