// Capa extra: algunos bancos (ING, BBVA, Openbank…) exportan su propia categoría.
// Se traduce a nuestras categorías. Se prueba primero la subcategoría y después la categoría padre.

import { normalizeForMatch } from './normalize';

type Rule = [RegExp, string];

// Subcategorías (más específicas).
const SUB: Rule[] = [
  [/traspaso|entre cuentas|cuentas propias/, 'Transferencia interna'],
  [/nomina|pension|salario/, 'Nómina'],
  [/supermercado|alimentacion/, 'Supermercado'],
  [/restaurante|cafeteria|bares|comida a domicilio/, 'Restaurantes'],
  [/telefono|internet|luz|gas|agua|electricidad|suministro/, 'Suministros'],
  [/gimnasio|deporte|suscripcion|streaming/, 'Suscripciones'],
  [/hipoteca|prestamo|aval|credito|financiacion/, 'Préstamos'],
  [/seguro/, 'Seguros'],
  [/inversion|fondos|planes de pensiones|plan de pensiones|ahorro/, 'Ahorro/Inversión'],
  [/alquiler|comunidad|mantenimiento del hogar|reformas|hogar/, 'Vivienda'],
  [/gasolina|combustible|transporte|parking|peaje|taxi|carsharing|vehiculo|tren|autobus|metro/, 'Transporte'],
  [/farmacia|medico|dentista|optica|salud|hospital/, 'Salud'],
  [/ropa|complementos|electronica|compras|grandes almacenes/, 'Compras'],
  [/libros|musica|videojuegos|cine|teatro|espectaculos|viajes|hoteles|alojamiento|ocio/, 'Ocio'],
  [/educacion|formacion|cursos|academia/, 'Formación'],
  [/impuesto|tasas|hacienda|multas/, 'Impuestos y tasas'],
  [/ong|donacion|cajero|efectivo/, 'Otros'],
];

// Categorías padre (más genéricas).
const PARENT: Rule[] = [
  [/movimientos excluidos/, 'Transferencia interna'],
  [/^alimentacion/, 'Supermercado'],
  [/^hogar/, 'Vivienda'],
  [/vehiculo|transporte/, 'Transporte'],
  [/ocio|viajes/, 'Ocio'],
  [/^compras/, 'Compras'],
  [/^salud/, 'Salud'],
  [/^inversion/, 'Ahorro/Inversión'],
  [/^seguros/, 'Seguros'],
];

/** Subcategorías que no dicen nada útil (se deja a la IA). */
const VAGUE = /^(transferencias?|otros gastos( otros)?|otros ingresos( otros)?|otros|sin categoria|bizum|varios)$/;

/**
 * `bankCategory` llega como "Categoría › Subcategoría" o solo una de las dos.
 * Devuelve el nombre de nuestra categoría o null si no se puede deducir.
 */
export function mapBankCategory(bankCategory: string | null | undefined, amount: number): string | null {
  if (!bankCategory) return null;
  const parts = bankCategory.split('›').map((p) => normalizeForMatch(p)).filter(Boolean);
  const sub = parts[parts.length - 1] ?? '';
  const parent = parts.length > 1 ? parts[0] : '';
  let hit: string | null = null;
  if (sub && !VAGUE.test(sub)) hit = SUB.find(([re]) => re.test(sub))?.[1] ?? null;
  if (!hit && parent) hit = PARENT.find(([re]) => re.test(parent))?.[1] ?? null;
  if (!hit) return null;
  // Signo coherente: una nómina no puede ser un cargo.
  if (hit === 'Nómina' && amount <= 0) return null;
  return hit;
}
