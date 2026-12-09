import type { Category, CategoryKind, Profile } from './types';

/** Paleta apagada de 12 tonos para categorías (claro y oscuro). */
export const CATEGORY_PALETTE = {
  pizarra: '#5B7083',
  salvia: '#7E9A80',
  arena: '#C2A878',
  terracota: '#C0715A',
  malva: '#A07A9B',
  grisAzulado: '#7A8CA3',
  oliva: '#8A8F5C',
  coral: '#D98C7E',
  teal: '#5E9A9A',
  ocre: '#C49A45',
  lavanda: '#9590B0',
  piedra: '#9A938A',
} as const;

const P = CATEGORY_PALETTE;

type Def = [name: string, kind: CategoryKind, color: string, icon: string, fixed?: boolean];

const DEFS: Def[] = [
  ['Vivienda', 'expense', P.pizarra, 'house', true],
  ['Suministros', 'expense', P.grisAzulado, 'plug-zap', true],
  ['Supermercado', 'expense', P.salvia, 'shopping-basket'],
  ['Restaurantes', 'expense', P.terracota, 'utensils'],
  ['Transporte', 'expense', P.ocre, 'car'],
  ['Suscripciones', 'expense', P.lavanda, 'repeat', true],
  ['Salud', 'expense', P.teal, 'heart-pulse'],
  ['Ocio', 'expense', P.coral, 'ticket'],
  ['Compras', 'expense', P.malva, 'shopping-bag'],
  ['Formación', 'expense', P.arena, 'graduation-cap'],
  ['Préstamos', 'expense', P.oliva, 'landmark', true],
  ['Seguros', 'expense', P.pizarra, 'shield', true],
  ['Impuestos y tasas', 'expense', P.piedra, 'receipt'],
  ['Otros', 'expense', P.piedra, 'circle-dashed'],
  ['Nómina', 'income', P.salvia, 'briefcase'],
  ['Otros ingresos', 'income', P.teal, 'plus-circle'],
  ['Transferencia interna', 'transfer', P.grisAzulado, 'arrow-left-right'],
  ['Ahorro/Inversión', 'saving', P.ocre, 'piggy-bank'],
];

/** Ids estables y legibles ("cat-supermercado") para que las reglas y los datos de ejemplo sean reproducibles. */
export const slug = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function defaultCategories(): Category[] {
  return DEFS.map(([name, kind, color, icon, fixed], i) => ({
    id: `cat-${slug(name)}`,
    name,
    kind,
    color,
    icon,
    isFixed: !!fixed,
    sortOrder: i,
  }));
}

export function defaultProfile(displayName = ''): Profile {
  return {
    displayName,
    emergencyMonths: 3,
    trainingPct: 0.2,
    trainingCarryMonths: 3,
    theme: 'system',
    onboarded: false,
    anthropicApiKey: null,
    createdAt: new Date().toISOString(),
  };
}

export const ACCOUNT_COLORS = [P.pizarra, P.teal, P.terracota, P.ocre, P.malva, P.salvia];
