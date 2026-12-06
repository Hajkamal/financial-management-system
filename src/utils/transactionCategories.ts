import { INITIAL_CUSTOM_CATEGORIES } from '../data/initialData';
import type { CustomCategoryDefinition } from '../types';
import { isPassThroughCategoryId } from './passThroughCategories';

/**
 * Empty/missing configuration uses the official defaults. A saved list stays authoritative
 * for labels, custom entries and deleted defaults. Only the built-in custodial/pass-through
 * categories are appended when missing, so existing databases get the new feature without
 * resurrecting defaults the user intentionally removed.
 */
export function resolveTransactionCategories(list: CustomCategoryDefinition[] | null | undefined): CustomCategoryDefinition[] {
  if (!Array.isArray(list) || list.length === 0) return INITIAL_CUSTOM_CATEGORIES;
  const known = new Set(list.map(c => c?.id).filter(Boolean));
  const missingCustodial = INITIAL_CUSTOM_CATEGORIES.filter(
    c => isPassThroughCategoryId(c.id) && !known.has(c.id),
  );
  return missingCustodial.length > 0 ? [...list, ...missingCustodial] : list;
}
