// Modelo de datos (versión local: sin user_id; todo vive en IndexedDB del navegador).
// Fechas siempre como 'YYYY-MM-DD'. Importes en euros con 2 decimales; negativo = gasto.

export type ISODate = string;

export type CategoryKind = 'expense' | 'income' | 'transfer' | 'saving';
export type CategorizedBy = 'rule' | 'dictionary' | 'bank' | 'ai' | 'user' | 'none';
export type TxSource = 'csv' | 'manual' | 'demo';
export type Theme = 'light' | 'dark' | 'system';

export interface Profile {
  displayName: string;
  emergencyMonths: number; // por defecto 3
  trainingPct: number; // 0..0.5, por defecto 0.20
  /** Tope del remanente de formación, en meses de presupuesto (por defecto 3). */
  trainingCarryMonths: number;
  theme: Theme;
  onboarded: boolean;
  anthropicApiKey?: string | null;
  createdAt: string;
}

export interface ImportMapping {
  /** Cabeceras normalizadas del CSV, para reconocer la plantilla la próxima vez. */
  signature: string;
  date: number;
  description: number;
  amount?: number;
  /** Categoría y subcategoría que exporta el propio banco (ING, BBVA…), si existen. */
  bankCategory?: number;
  bankSubcategory?: number;
  debit?: number;
  credit?: number;
  balance?: number;
}

export interface Account {
  id: string;
  name: string;
  bank: string;
  initialBalance: number;
  initialBalanceDate: ISODate;
  /** Saldo real tomado del último CSV con columna saldo; null = se calcula. */
  currentBalance: number | null;
  currentBalanceDate: ISODate | null;
  color: string;
  importMapping: ImportMapping | null;
  archived: boolean;
}

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  color: string;
  icon: string; // nombre de icono lucide
  isFixed: boolean;
  sortOrder: number;
}

export interface Transaction {
  id: string;
  accountId: string;
  date: ISODate;
  descriptionRaw: string;
  /** Categoría del banco tal cual ("Alimentación › Supermercados y alimentación"). */
  bankCategory: string | null;
  merchant: string;
  amount: number;
  balanceAfter: number | null;
  categoryId: string | null;
  categorizedBy: CategorizedBy;
  confidence: number | null;
  needsReview: boolean;
  isTransfer: boolean;
  isRecurring: boolean;
  loanId: string | null;
  importBatchId: string | null;
  source: TxSource;
  hash: string;
  notes: string | null;
  createdAt: string;
}

export type MatchType = 'contains' | 'starts_with' | 'equals';

export interface CategoryRule {
  id: string;
  pattern: string;
  matchType: MatchType;
  categoryId: string;
  /** Mayor número = se evalúa antes. */
  priority: number;
  createdAt: string;
}

export interface ImportBatch {
  id: string;
  accountId: string;
  filename: string;
  rowsTotal: number;
  rowsImported: number;
  rowsDuplicated: number;
  createdAt: string;
}

export type PrepayMode = 'term' | 'payment';

/** Amortización anticipada: reducir plazo (term) o reducir cuota (payment). */
export interface Prepayment {
  id: string;
  date: ISODate;
  amount: number;
  mode: PrepayMode;
  transactionId?: string | null;
}

export interface Loan {
  id: string;
  name: string;
  lender: string;
  principal: number;
  tin: number; // % anual, p. ej. 5.9
  termMonths: number;
  startDate: ISODate;
  /** Cuota inicial (la que fijó el banco al firmar). */
  monthlyPayment: number;
  prepayments: Prepayment[];
  accountId: string | null;
  matchKeyword: string;
  createdAt: string;
}

export interface Payslip {
  id: string;
  transactionId: string;
  gross: number | null;
  irpf: number | null;
  socialSecurity: number | null;
  isExtra: boolean;
}

export interface TrainingGoal {
  id: string;
  title: string;
  price: number;
  targetDate: ISODate | null;
  status: 'planned' | 'achieved';
  url: string | null;
}

/** Foto completa de los datos que necesitan los cálculos. */
export interface FinanceState {
  profile: Profile;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  rules: CategoryRule[];
  importBatches: ImportBatch[];
  loans: Loan[];
  payslips: Payslip[];
  goals: TrainingGoal[];
}
