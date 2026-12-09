const eur = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: 'always' as unknown as boolean, // es-ES no agrupa 4 cifras por defecto
});

const eur0 = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
  useGrouping: 'always' as unknown as boolean,
});

const pct = new Intl.NumberFormat('es-ES', { style: 'percent', maximumFractionDigits: 0 });

/** "1.234,56 €" */
const tidy = (s: string) => s.replace(/\u00a0/g, ' ').replace('-', '−'); // signo menos tipográfico
export const formatEUR = (n: number) => tidy(eur.format(Math.abs(n) < 0.005 ? 0 : n));
/** "1.235 €" */
export const formatEUR0 = (n: number) => tidy(eur0.format(Math.abs(n) < 0.5 ? 0 : n));
/** Con signo explícito: "+12,30 €" / "−12,30 €" (no depende solo del color). */
export const formatSigned = (n: number) =>
  (n > 0 ? '+' : n < 0 ? '−' : '') + formatEUR(Math.abs(n));
export const formatPct = (ratio: number) => pct.format(ratio).replace(/\u00a0/g, ' ');

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sept', 'oct', 'nov', 'dic'];
const MONTHS_LONG = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** "12 nov" */
export const formatDayMonth = (iso: string) => `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
/** "noviembre 2026" */
export const formatMonthLong = (mk: string) => `${MONTHS_LONG[Number(mk.slice(5, 7)) - 1]} ${mk.slice(0, 4)}`;
/** "nov" */
export const formatMonthShort = (mk: string) => MONTHS[Number(mk.slice(5, 7)) - 1];

export const round2 = (n: number) => Math.round(n * 100) / 100;
