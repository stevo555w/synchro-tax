/**
 * Scopes valides du référentiel Marketplace des types de produits.
 *
 * Cette liste alimente les sélecteurs, filtres et schémas de validation afin
 * que les domaines exposés par l'interface restent alignés sur le contrat API.
 *
 * Dépend de :
 *   - `@workspace/contracts` (`ProductTypeResponseScope`).
 *
 * Utilisé par :
 *   - les formulaires et tableaux des types de produits;
 *   - la route et le tableau des définitions d'attributs.
 */

import type { ProductTypeResponseScope } from '@workspace/contracts';

/** Valeurs métier exactes acceptées par `product_type_scope`. */
export const PRODUCT_TYPE_SCOPES = [
  'fashion',
  'footwear',
  'electronics',
  'food',
  'home',
  'beauty',
  'service',
  'digital',
  'other',
] as const satisfies readonly ProductTypeResponseScope[];
