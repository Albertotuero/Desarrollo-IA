import { normalizeForMatch } from './normalize';

/**
 * Diccionario integrado de comercios españoles → nombre de categoría por defecto.
 * `name` es el nombre limpio del comercio que se muestra en la app.
 */
interface Entry {
  pattern: string; // ya normalizado (minúsculas, sin acentos)
  category: string;
  name: string;
}

const RAW: Array<[string, string[], string?]> = [
  // [categoría, patrones, nombre fijo opcional]
  ['Supermercado', ['mercadona', 'lidl', 'carrefour', 'carref', 'supercor', 'el corte ingles supermercado', 'froiz', 'bm supermercados', 'caprabo', 'dia', 'aldi', 'eroski', 'consum', 'alcampo', 'hipercor', 'bonpreu', 'ahorramas', 'gadis', 'el arbol', 'masymas', 'alimerka']],
  ['Suscripciones', ['netflix', 'spotify', 'hbo', 'max com', 'disney', 'amazon prime', 'prime video', 'icloud', 'apple com bill', 'youtube premium', 'google one', 'chatgpt', 'openai', 'claude ai', 'anthropic', 'dazn', 'movistar plus', 'filmin', 'audible', 'ocu', 'patreon', 'kindle unlimited', 'basic fit', 'altafit', 'gimnasio', 'mcfit', 'dreamfit', 'go fit']],
  ['Transporte', ['repsol', 'cepsa', 'moeve', 'bp', 'galp', 'shell', 'petronor', 'ballenoil', 'plenoil', 'renfe', 'iryo', 'ouigo', 'alsa', 'cabify', 'uber', 'bolt', 'free now', 'metro', 'emt', 'tmb', 'parking', 'aparcamiento', 'autopista', 'peaje', 'blablacar', 'vueling', 'iberia', 'ryanair']],
  ['Suministros', ['endesa', 'iberdrola', 'naturgy', 'holaluz', 'totalenergies', 'repsol luz', 'movistar', 'vodafone', 'orange', 'digi', 'pepephone', 'simyo', 'masmovil', 'jazztel', 'lowi', 'o2', 'aguas', 'pepemobile', 'fenie energia', 'som energia', 'octopus energy', 'lucera', 'factor energia', 'yoigo', 'finetwork', 'telecable', 'canal de isabel ii', 'emasesa', 'aigues']],
  ['Formación', ['udemy', 'coursera', 'platzi', 'domestika', 'linkedin learning', 'learning heroes', 'edx', 'datacamp', 'skillshare', 'masterclass', 'casa del libro']],
  ['Compras', ['amazon', 'amzn', 'zara', 'el corte ingles', 'decathlon', 'ikea', 'primark', 'mango', 'pull bear', 'bershka', 'mediamarkt', 'fnac', 'pccomponentes', 'aliexpress', 'shein', 'leroy merlin', 'action', 'sprinter', 'apple store']],
  ['Restaurantes', ['glovo', 'just eat', 'uber eats', 'restaurante', 'bar', 'cafe', 'cafeteria', 'telepizza', 'dominos', 'burger king', 'mcdonalds', 'kfc', 'starbucks', 'taberna', 'sidreria', 'pizzeria', 'vips', 'goiko', 'foster']],
  ['Salud', ['farmacia', 'clinica', 'dentista', 'sanitas', 'adeslas', 'dkv', 'asisa', 'hospital', 'optica', 'fisioterapia', 'quiron']],
  ['Seguros', ['mapfre', 'axa', 'mutua', 'allianz', 'seguro', 'linea directa', 'generali', 'zurich', 'caser', 'reale']],
  ['Impuestos y tasas', ['aeat', 'hacienda', 'agencia tributaria', 'ayuntamiento', 'dgt', 'ibi', 'tasa', 'seguridad social']],
  ['Nómina', ['nomina', 'payroll', 'salario']],
  ['Vivienda', ['alquiler', 'comunidad', 'comunidad de propietarios', 'c p', 'securitas direct', 'prosegur', 'verisure']],
  ['Préstamos', ['cuota de prestamo', 'cuota prestamo', 'amortizacion parcial de prestamo', 'amortizacion parcial', 'amortizacion de prestamo', 'hipoteca', 'prestamo']],
  ['Ahorro/Inversión', ['fondos planes', 'plan de pensiones', 'indexa capital', 'myinvestor', 'finizens', 'aportacion periodica', 'traspaso a fondo']],
  ['Otros', ['cruz roja', 'ongawa', 'unicef', 'acnur', 'medicos sin fronteras', 'caritas', 'reintegro efectivo', 'cajero']],
  ['Ocio', ['cine', 'yelmo', 'cinesa', 'ticketmaster', 'entradas', 'steam', 'playstation', 'nintendo', 'teatro', 'museo']],
];

// Nombres de comercio "bonitos" cuando el patrón es genérico.
const GENERIC = new Set([
  'bar', 'cafe', 'cafeteria', 'restaurante', 'metro', 'parking', 'aparcamiento', 'seguro', 'farmacia',
  'clinica', 'dentista', 'alquiler', 'comunidad', 'hipoteca', 'nomina', 'payroll', 'salario', 'tasa',
  'cine', 'entradas', 'taberna', 'pizzeria', 'peaje', 'autopista', 'gimnasio', 'aguas', 'hospital',
  'optica', 'teatro', 'museo', 'ibi', 'sidreria', 'cuota de prestamo', 'cuota prestamo', 'amortizacion parcial de prestamo',
  'amortizacion parcial', 'amortizacion de prestamo', 'prestamo', 'fondos planes', 'plan de pensiones', 'aportacion periodica',
  'traspaso a fondo', 'cajero', 'c p',
]);

const PRETTY: Record<string, string> = {
  'el corte ingles': 'El Corte Inglés', bp: 'BP', emt: 'EMT', tmb: 'TMB', hbo: 'HBO Max', aeat: 'Agencia Tributaria',
  dgt: 'DGT', dkv: 'DKV', kfc: 'KFC', amzn: 'Amazon', 'max com': 'HBO Max', 'apple com bill': 'Apple',
  'uber eats': 'Uber Eats', 'just eat': 'Just Eat', 'amazon prime': 'Amazon Prime', 'youtube premium': 'YouTube Premium',
  chatgpt: 'ChatGPT', openai: 'OpenAI', icloud: 'iCloud', mcdonalds: "McDonald's", 'pull bear': 'Pull&Bear',
  mediamarkt: 'MediaMarkt', pccomponentes: 'PcComponentes', aliexpress: 'AliExpress', o2: 'O2', 'claude ai': 'Claude',
  'linkedin learning': 'LinkedIn Learning', carref: 'Carrefour', 'fenie energia': 'Fenie Energía', ocu: 'OCU',
  'securitas direct': 'Securitas Direct', 'cruz roja': 'Cruz Roja', ongawa: 'ONGAWA', pepemobile: 'Pepephone', 'reintegro efectivo': 'Retirada de efectivo', 'learning heroes': 'Learning Heroes', 'canal de isabel ii': 'Canal de Isabel II',
  edx: 'edX', datacamp: 'DataCamp', masmovil: 'MásMóvil', 'basic fit': 'Basic-Fit', 'go fit': 'GO fit',
};

const pretty = (p: string) => PRETTY[p] ?? p.replace(/\b\w/g, (c) => c.toUpperCase());

export const DICTIONARY: Entry[] = RAW.flatMap(([category, patterns]) =>
  patterns.map((p) => ({ pattern: normalizeForMatch(p), category, name: GENERIC.has(p) ? '' : pretty(p) })),
)
  // Los patrones más largos primero: "uber eats" antes que "uber", "amazon prime" antes que "amazon".
  .sort((a, b) => b.pattern.length - a.pattern.length);

export interface DictionaryHit {
  category: string;
  /** Nombre limpio del comercio, o '' si el patrón es genérico (bar, alquiler…). */
  merchant: string;
  pattern: string;
}

/** Busca por palabra completa ("bar" no casa con "barcelona"). */
export function lookupDictionary(description: string): DictionaryHit | null {
  const text = ` ${normalizeForMatch(description)} `;
  for (const e of DICTIONARY) {
    if (text.includes(` ${e.pattern} `)) return { category: e.category, merchant: e.name, pattern: e.pattern };
  }
  return null;
}
