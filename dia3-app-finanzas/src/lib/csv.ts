// Parser de CSV bancarios españoles, sin dependencias.
// Cubre: separador ; , o tabulador; UTF-8 o Latin-1; filas basura antes de la cabecera;
// decimales con coma; fechas dd/mm/yyyy, dd-mm-yyyy, yyyy-mm-dd; importe con signo o cargo/abono; saldo opcional.

import type { ImportMapping, ISODate } from './types';
import { normalizeForMatch } from './normalize';
import { toISO, daysInMonth } from './dates';

export type Delimiter = ';' | ',' | '\t';

// ---------- Codificación ----------

export function decodeBytes(bytes: Uint8Array): { text: string; encoding: 'utf-8' | 'latin-1' } {
  let text = new TextDecoder('utf-8').decode(bytes);
  if (text.includes('�')) {
    return { text: stripBom(new TextDecoder('windows-1252').decode(bytes)), encoding: 'latin-1' };
  }
  return { text: stripBom(text), encoding: 'utf-8' };
}

const stripBom = (s: string) => (s.charCodeAt(0) === 0xfeff ? s.slice(1) : s);

// ---------- Tokenizado ----------

/** Separa en filas y celdas respetando comillas dobles (incluidos saltos de línea dentro de comillas). */
export function tokenize(text: string, delim: Delimiter): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell.trim() === '') {
      quoted = true;
      cell = '';
    } else if (c === delim) {
      row.push(cell.trim());
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c !== ''));
}

/** Elige el separador que produce más filas con el mismo número de columnas (>1). */
export function detectDelimiter(text: string): Delimiter {
  const sample = text.split(/\r?\n/).slice(0, 40).join('\n');
  let best: Delimiter = ';';
  let bestScore = -1;
  for (const d of [';', '\t', ','] as Delimiter[]) {
    const rows = tokenize(sample, d);
    const counts = new Map<number, number>();
    for (const r of rows) if (r.length > 1) counts.set(r.length, (counts.get(r.length) ?? 0) + 1);
    let score = 0;
    for (const [cols, n] of counts) score = Math.max(score, n * 10 + cols);
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

// ---------- Valores ----------

/** Devuelve fecha ISO o null. Acepta dd/mm/yyyy, dd-mm-yyyy, dd.mm.yyyy, dd/mm/yy, yyyy-mm-dd (con hora opcional). */
export function parseDate(raw: string): ISODate | null {
  const s = raw.trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/);
  let y: number, mo: number, d: number;
  if (m) {
    [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  } else {
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})(?:\s.*)?$/);
    if (!m) return null;
    [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    if (y < 100) y += 2000;
  }
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo) || y < 1990 || y > 2100) return null;
  return toISO(y, mo, d);
}

/**
 * Importe a número. "1.234,56" → 1234.56 · "-12,30" → -12.3 · "-12.30" (Revolut) → -12.3 ·
 * "1,234.56" → 1234.56 · "12,30-" → -12.3 · "(12,30)" → -12.3 · "1.234" → 1234.
 */
export function parseAmount(raw: string): number | null {
  let s = raw.trim().replace(/[€\s ]|EUR/gi, '');
  if (!s) return null;
  let neg = false;
  if (/^\(.*\)$/.test(s)) {
    neg = true;
    s = s.slice(1, -1);
  }
  if (s.endsWith('-')) {
    neg = !neg;
    s = s.slice(0, -1);
  }
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('-') || s.startsWith('−')) {
    neg = !neg;
    s = s.slice(1);
  }
  if (!/^[\d.,']+$/.test(s) || !/\d/.test(s)) return null;
  s = s.replace(/'/g, '');
  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  let normalized: string;
  if (lastDot >= 0 && lastComma >= 0) {
    // El último separador es el decimal.
    normalized = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lastComma >= 0) {
    const decimals = s.length - lastComma - 1;
    const commas = s.split(',').length - 1;
    normalized = commas === 1 && decimals !== 3 ? s.replace(',', '.') : s.replace(/,/g, '');
  } else if (lastDot >= 0) {
    const decimals = s.length - lastDot - 1;
    const dots = s.split('.').length - 1;
    // "1.234" en España es mil doscientos; "12.30" es decimal.
    normalized = dots === 1 && decimals !== 3 ? s : s.replace(/\./g, '');
  } else normalized = s;
  const n = Number(normalized);
  if (!Number.isFinite(n)) return null;
  return Math.round((neg ? -n : n) * 100) / 100;
}

// ---------- Cabecera y mapeo ----------

const isDateCell = (c: string) => parseDate(c) !== null;
const isAmountCell = (c: string) => /\d/.test(c) && parseAmount(c) !== null && !isDateCell(c);

function looksLikeDataRow(r: string[]): boolean {
  return r.some(isDateCell) && r.some(isAmountCell) && r.length >= 3;
}

/**
 * Índice de la fila de cabecera (o -1 si no hay cabecera) y de la primera fila de datos.
 * Busca la primera fila con algo parecido a fecha + importe e ignora la basura previa.
 */
export function findHeader(rows: string[][]): { headerIndex: number; dataStart: number } {
  for (let i = 0; i < rows.length; i++) {
    if (looksLikeDataRow(rows[i])) {
      const prev = rows[i - 1];
      const hasHeader = prev && !looksLikeDataRow(prev) && prev.filter((c) => c !== '').length >= 2;
      return { headerIndex: hasHeader ? i - 1 : -1, dataStart: i };
    }
  }
  return { headerIndex: -1, dataStart: rows.length };
}

type Field = 'date' | 'valueDate' | 'description' | 'amount' | 'debit' | 'credit' | 'balance' | 'bankSubcategory' | 'bankCategory';

// Patrones por prioridad (el primero que casa gana). Se comparan con cabeceras normalizadas.
const HEADER_PATTERNS: Array<[Field, RegExp[]]> = [
  ['valueDate', [/^f valor$/, /fecha valor/, /^valor$/, /value date/]],
  ['date', [/fecha (de )?operacion/, /^fecha$/, /^f operacion$/, /completed date/, /^date$/, /fecha/, /started date/, /date/]],
  ['debit', [/^cargos?$/, /^debe$/, /^debit/, /^salidas?$/, /^gastos?$/, /^cargo /]],
  ['credit', [/^abonos?$/, /^haber$/, /^credit/, /^entradas?$/, /^ingresos?$/, /^abono /]],
  ['amount', [/^importe/, /^amount/, /^cantidad/]],
  ['balance', [/^saldo/, /^balance/, /^disponible/]],
  ['bankSubcategory', [/^subcategoria/, /^subcategory/]],
  ['bankCategory', [/^categoria/, /^category/]],
  ['description', [/^concepto/, /^descripcion/, /^description/, /^detalle/, /^movimiento/, /^beneficiario/, /^observaciones/, /^referencia/]],
];

export function headerSignature(headers: string[]): string {
  return headers.map(normalizeForMatch).join('|');
}

/** Autodetecta columnas por nombre; si no hay cabecera, por contenido. */
export function detectMapping(headers: string[], sample: string[][]): ImportMapping | null {
  const norm = headers.map(normalizeForMatch);
  const used = new Set<number>();
  const found: Partial<Record<Field, number>> = {};
  for (const [field, patterns] of HEADER_PATTERNS) {
    for (const re of patterns) {
      const idx = norm.findIndex((h, i) => !used.has(i) && re.test(h));
      if (idx >= 0) {
        found[field] = idx;
        used.add(idx);
        break;
      }
    }
  }
  if (found.date === undefined && found.valueDate !== undefined) found.date = found.valueDate;

  const cols = Math.max(headers.length, ...sample.map((r) => r.length));
  const colIs = (i: number, pred: (c: string) => boolean) => {
    const vals = sample.map((r) => r[i] ?? '').filter((c) => c !== '');
    return vals.length > 0 && vals.filter(pred).length / vals.length >= 0.8;
  };

  // Respaldo por contenido.
  if (found.date === undefined) {
    for (let i = 0; i < cols; i++) if (!used.has(i) && colIs(i, isDateCell)) { found.date = i; used.add(i); break; }
  }
  if (found.amount === undefined && found.debit === undefined && found.credit === undefined) {
    for (let i = 0; i < cols; i++) if (!used.has(i) && colIs(i, isAmountCell)) { found.amount = i; used.add(i); break; }
  }
  if (found.description === undefined) {
    // La columna de texto más larga de media.
    let best = -1, bestLen = 0;
    for (let i = 0; i < cols; i++) {
      if (used.has(i)) continue;
      const vals = sample.map((r) => r[i] ?? '');
      if (vals.every((v) => v === '' || isAmountCell(v) || isDateCell(v))) continue;
      const avg = vals.reduce((a, v) => a + v.length, 0) / Math.max(1, vals.length);
      if (avg > bestLen) { bestLen = avg; best = i; }
    }
    if (best >= 0) found.description = best;
  }

  const hasAmount = found.amount !== undefined || found.debit !== undefined || found.credit !== undefined;
  if (found.date === undefined || found.description === undefined || !hasAmount) return null;
  return {
    signature: headerSignature(headers),
    date: found.date,
    description: found.description,
    amount: found.amount,
    debit: found.debit,
    credit: found.credit,
    balance: found.balance,
    bankCategory: found.bankCategory,
    bankSubcategory: found.bankSubcategory,
  };
}

// ---------- Aplicación del mapeo ----------

export interface ParsedRow {
  line: number; // índice de fila en el archivo (0-based, tras quitar vacías)
  date: ISODate;
  description: string;
  amount: number;
  balance: number | null;
  bankCategory: string | null;
}

export interface RowError {
  line: number;
  raw: string[];
  reason: string;
}

export function applyMapping(rows: string[][], start: number, map: ImportMapping) {
  const ok: ParsedRow[] = [];
  const errors: RowError[] = [];
  for (let i = start; i < rows.length; i++) {
    const r = rows[i];
    const date = parseDate(r[map.date] ?? '');
    const description = (r[map.description] ?? '').replace(/\s+/g, ' ').trim();
    let amount: number | null = null;
    if (map.amount !== undefined) amount = parseAmount(r[map.amount] ?? '');
    else {
      const debit = map.debit !== undefined ? parseAmount(r[map.debit] ?? '') : null;
      const credit = map.credit !== undefined ? parseAmount(r[map.credit] ?? '') : null;
      if (debit !== null || credit !== null) amount = (credit ?? 0) - Math.abs(debit ?? 0);
    }
    const balance = map.balance !== undefined ? parseAmount(r[map.balance] ?? '') : null;
    if (!date) {
      // Filas de pie ("Saldo final", totales…) se ignoran sin ruido si no tienen fecha.
      if (r.some(isDateCell)) errors.push({ line: i, raw: r, reason: 'Fecha no reconocida' });
      continue;
    }
    if (amount === null) {
      errors.push({ line: i, raw: r, reason: 'Importe no reconocido' });
      continue;
    }
    const cat = map.bankCategory !== undefined ? (r[map.bankCategory] ?? '').trim() : '';
    const sub = map.bankSubcategory !== undefined ? (r[map.bankSubcategory] ?? '').trim() : '';
    const bankCategory = [cat, sub].filter(Boolean).join(' › ') || null;
    ok.push({ line: i, date, description: description || '(sin concepto)', amount: Math.round(amount * 100) / 100, balance, bankCategory });
  }
  return { rows: ok, errors };
}

// ---------- Entrada principal ----------

export interface CsvAnalysis {
  encoding: 'utf-8' | 'latin-1';
  delimiter: Delimiter;
  rows: string[][];
  headerIndex: number;
  dataStart: number;
  headers: string[];
  mapping: ImportMapping | null;
}

export function analyzeCsv(bytes: Uint8Array): CsvAnalysis {
  const { text, encoding } = decodeBytes(bytes);
  const delimiter = detectDelimiter(text);
  const rows = tokenize(text, delimiter);
  const { headerIndex, dataStart } = findHeader(rows);
  const width = Math.max(0, ...rows.slice(dataStart, dataStart + 20).map((r) => r.length));
  const headers =
    headerIndex >= 0
      ? rows[headerIndex]
      : Array.from({ length: width }, (_, i) => `Columna ${i + 1}`);
  const sample = rows.slice(dataStart, dataStart + 30);
  const mapping = detectMapping(headers, sample);
  return { encoding, delimiter, rows, headerIndex, dataStart, headers, mapping };
}

/** El movimiento más reciente con saldo (para actualizar el saldo de la cuenta). */
export function latestBalance(rows: ParsedRow[]): { date: ISODate; balance: number } | null {
  const withBal = rows.filter((r) => r.balance !== null);
  if (!withBal.length) return null;
  // A igual fecha, decide el orden del archivo: si va de nuevo a viejo, el primero es el más reciente.
  const descending = withBal[0].date > withBal[withBal.length - 1].date;
  let best: ParsedRow | null = null;
  for (const r of withBal) {
    if (!best || r.date > best.date || (r.date === best.date && !descending)) best = r;
  }
  return best ? { date: best.date, balance: best.balance! } : null;
}
