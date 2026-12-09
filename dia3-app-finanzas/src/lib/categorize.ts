// Pipeline de categorización en 3 capas: reglas del usuario → diccionario → IA (la IA vive en ai.ts).

import type { Category, CategorizedBy, CategoryRule, Transaction } from './types';
import { normalizeForMatch, cleanMerchant } from './normalize';
import { lookupDictionary } from './dictionary';
import { mapBankCategory } from './bankcategory';

export const REVIEW_THRESHOLD = 0.7;

export interface CategorizationResult {
  categoryId: string | null;
  merchant: string;
  categorizedBy: CategorizedBy;
  confidence: number | null;
  needsReview: boolean;
}

export function ruleMatches(rule: CategoryRule, description: string, merchant = ''): boolean {
  const p = normalizeForMatch(rule.pattern);
  if (!p) return false;
  return [description, merchant].some((s) => {
    const t = normalizeForMatch(s);
    if (rule.matchType === 'equals') return t === p;
    if (rule.matchType === 'starts_with') return t.startsWith(p);
    return t.includes(p);
  });
}

export function sortRules(rules: CategoryRule[]): CategoryRule[] {
  return [...rules].sort((a, b) => b.priority - a.priority || b.createdAt.localeCompare(a.createdAt));
}

export function findCategoryByName(categories: Category[], name: string): Category | undefined {
  const n = normalizeForMatch(name);
  return categories.find((c) => normalizeForMatch(c.name) === n);
}

/**
 * Capas 1 y 2. Devuelve categorizedBy 'none' si hay que mandarlo a la IA.
 * Respeta el signo: un diccionario de gasto no se aplica a un ingreso (salvo devoluciones → misma categoría).
 */
export function categorizeLocal(
  tx: Pick<Transaction, 'descriptionRaw' | 'amount'> & { bankCategory?: string | null },
  rules: CategoryRule[],
  categories: Category[],
): CategorizationResult {
  const merchantGuess = cleanMerchant(tx.descriptionRaw);

  for (const rule of sortRules(rules)) {
    if (ruleMatches(rule, tx.descriptionRaw, merchantGuess)) {
      const dict = lookupDictionary(tx.descriptionRaw);
      return {
        categoryId: rule.categoryId,
        merchant: dict?.merchant || merchantGuess,
        categorizedBy: 'rule',
        confidence: 1,
        needsReview: false,
      };
    }
  }

  const hit = lookupDictionary(tx.descriptionRaw);
  if (hit) {
    let cat = findCategoryByName(categories, hit.category);
    // Ingresos con patrón de nómina → Nómina; otros ingresos que casan con un comercio son devoluciones:
    // se quedan en la categoría del comercio (restan gasto). Un gasto que casa con "nómina" no tiene sentido → IA.
    if (cat && cat.kind === 'income' && tx.amount < 0) cat = undefined;
    if (cat) {
      return {
        categoryId: cat.id,
        merchant: hit.merchant || merchantGuess,
        categorizedBy: 'dictionary',
        confidence: 0.95,
        needsReview: false,
      };
    }
  }

  // Capa 2b: la categoría que exporta el banco, si la trae.
  const fromBank = mapBankCategory(tx.bankCategory, tx.amount);
  const bankCat = fromBank ? findCategoryByName(categories, fromBank) : undefined;
  if (bankCat) {
    return { categoryId: bankCat.id, merchant: merchantGuess, categorizedBy: 'bank', confidence: 0.85, needsReview: false };
  }

  return { categoryId: null, merchant: merchantGuess, categorizedBy: 'none', confidence: null, needsReview: false };
}

/** Aplica la respuesta de la IA a un movimiento. */
export function fromAi(
  categories: Category[],
  ai: { category_name: string; merchant?: string; confidence: number },
  fallbackMerchant: string,
): CategorizationResult {
  const cat = findCategoryByName(categories, ai.category_name) ?? findCategoryByName(categories, 'Otros');
  const confidence = Math.max(0, Math.min(1, Number(ai.confidence) || 0));
  return {
    categoryId: cat?.id ?? null,
    merchant: ai.merchant?.trim() || fallbackMerchant,
    categorizedBy: 'ai',
    confidence,
    needsReview: confidence < REVIEW_THRESHOLD,
  };
}

/**
 * Al corregir a mano: ¿a cuántos movimientos más aplicaría la misma regla?
 * Se propone una regla "contiene <comercio>" con el nombre limpio del comercio.
 */
export function suggestRule(tx: Transaction, all: Transaction[], categoryId: string) {
  const pattern = normalizeForMatch(tx.merchant || cleanMerchant(tx.descriptionRaw));
  const rule: Omit<CategoryRule, 'id' | 'createdAt'> = { pattern, matchType: 'contains', categoryId, priority: 10 };
  const fake = { ...rule, id: '', createdAt: '' } as CategoryRule;
  const affected = all.filter(
    (t) => t.id !== tx.id && !t.isTransfer && t.categoryId !== categoryId && ruleMatches(fake, t.descriptionRaw, t.merchant),
  );
  return { rule, affected, label: tx.merchant || pattern };
}
