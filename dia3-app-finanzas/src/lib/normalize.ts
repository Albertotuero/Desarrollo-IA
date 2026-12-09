/** Minúsculas y sin espacios dobles (normalización del PRD para el hash). */
export function normalizeForHash(s: string): string {
  return s.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Minúsculas, sin acentos, sin signos: para comparar con reglas y diccionario. */
export function normalizeForMatch(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function sha256Hex(text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** hash = sha256(account_id + fecha + importe + concepto normalizado). */
export function txHash(accountId: string, date: string, amount: number, description: string) {
  return sha256Hex(`${accountId}|${date}|${amount.toFixed(2)}|${normalizeForHash(description)}`);
}

// Ruido típico de los conceptos bancarios españoles.
const NOISE: RegExp[] = [
  /\([^)]*\)/g, // (BNP)
  /\b(pago|compra)\s+en\b/gi,
  /\breintegro(\s+efectivo)?(\s+tarjeta)?\b/gi,
  /\bsumup\b\s*\**/gi,
  /\btraspaso\s+(emitido|recibido)\s+(a|de)\b/gi,
  /\btransferencia\s+(internacional\s+)?(emitida|recibida)(\s+periodica|\s+periódica)?\b/gi,
  /\b(nomina|nómina)\s+recibida\b/gi,
  /\b(compra|pago)\s+(con\s+)?tarj(eta|\.)?(\s+(de\s+)?(credito|debito|crédito|débito))?\b/gi,
  /\bcompra\s+en\b/gi,
  /\btarj(eta|\.)\s*\*?\d*/gi,
  /\b(recibo|adeudo|domiciliacion|domiciliación|cargo|pago movil|pago móvil|bizum|apple pay|google pay)\b/gi,
  /\b(transferencia|transf\.?)\s+(recibida|emitida|inmediata|sepa)?\b/gi,
  /\b\d*x{2,}\d+\b/gi, // 5402XXXX1234
  /\*+\d+/g,
  /\b\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?\b/g, // fechas
  /\b\d{2}:\d{2}(:\d{2})?\b/g, // horas
  /\b\d{5,}\b/g, // referencias largas
  /\b(s\.?\s?l\.?\s?u|s\.?\s?a\.?\s?u|s\.?\s?l|s\.?\s?a|a\.?\s?i\.?\s?e|slu|sau)\.?(?=[\s,]|$)/gi,
];

function titleCase(s: string): string {
  const small = new Set(['de', 'del', 'la', 'el', 'y', 'en']);
  return s
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && small.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

/** "COMPRA TARJ. 5402XXXX1234 MERCADONA VALENCIA 12/11" → "Mercadona Valencia" */
export function cleanMerchant(desc: string): string {
  let s = ` ${desc} `;
  for (const re of NOISE) s = s.replace(re, ' ');
  s = s.replace(/[|;:,_*#"]+/g, ' ').replace(/\s+/g, ' ').trim();
  // Código de país y ciudad al final ("CARREF HORTALEZA MADRID ES").
  s = s.replace(/\s+(es|esp)$/i, '');
  s = s.replace(/\s+(madrid|barcelona|valencia|sevilla|oviedo|gijon|gijón|bilbao|zaragoza|malaga|málaga|avil[eé]s|spain|espana|españa)$/i, '');
  s = s.replace(/^[-.\s]+|[-.\s]+$/g, '');
  if (!s) return titleCase(desc.trim()).slice(0, 40);
  // Limita a 4 palabras para que se lea de un vistazo.
  return titleCase(s.split(' ').slice(0, 4).join(' '));
}
