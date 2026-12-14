/**
 * Présentation commune des domaines et types de valeur des attributs.
 *
 * Les mêmes icônes et couleurs sont utilisées dans les facettes, le tableau
 * et la fiche détaillée afin de garder une lecture cohérente de la ressource.
 */

import {
  Briefcase01Icon,
  CheckmarkCircle02Icon,
  ClothesIcon,
  FileDownIcon,
  LaptopIcon,
  Menu01Icon,
  Package01Icon,
  PaletteIcon,
  ShoppingBasketIcon,
  SofaIcon,
  SparklesIcon,
  SneakerIcon,
  Tag01Icon,
  Wallet02Icon,
} from '@hugeicons/core-free-icons';
import type { IconSvgElement } from '@hugeicons/react';

import type { AttributeDefinitionResponse, ProductTypeResponseScope } from '@workspace/contracts';

import { PRODUCT_TYPE_SCOPES } from '@/features/marketplace/product-types/scopes';

export interface AttributePresentation {
  /** Icône sémantique du domaine ou du type de valeur. */
  icon: IconSvgElement;
  /** Couleurs du badge, lisibles en thème clair et sombre. */
  badgeClassName: string;
}

/** Types de valeur autorisés par le schéma des définitions d'attributs. */
export const ATTRIBUTE_VALUE_TYPES = [
  'text',
  'number',
  'color',
  'select',
  'multiselect',
  'boolean',
] as const satisfies readonly AttributeDefinitionResponse['valueType'][];

/** Présentation des neuf domaines du référentiel Marketplace. */
export const ATTRIBUTE_SCOPE_PRESENTATION: Record<ProductTypeResponseScope, AttributePresentation> =
  {
    fashion: {
      icon: ClothesIcon,
      badgeClassName: 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300',
    },
    footwear: {
      icon: SneakerIcon,
      badgeClassName: 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300',
    },
    electronics: {
      icon: LaptopIcon,
      badgeClassName: 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300',
    },
    food: {
      icon: ShoppingBasketIcon,
      badgeClassName: 'border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300',
    },
    home: {
      icon: SofaIcon,
      badgeClassName: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
    },
    beauty: {
      icon: SparklesIcon,
      badgeClassName:
        'border-fuchsia-500/30 bg-fuchsia-500/10 text-fuchsia-700 dark:text-fuchsia-300',
    },
    service: {
      icon: Briefcase01Icon,
      badgeClassName: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300',
    },
    digital: {
      icon: FileDownIcon,
      badgeClassName: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
    },
    other: {
      icon: Tag01Icon,
      badgeClassName: 'border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300',
    },
  };

/** Présentation colorée des types de valeur définis par le contrat API. */
export const ATTRIBUTE_VALUE_TYPE_PRESENTATION: Record<
  AttributeDefinitionResponse['valueType'],
  AttributePresentation
> = {
  text: {
    icon: Tag01Icon,
    badgeClassName: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
  number: {
    icon: Wallet02Icon,
    badgeClassName: 'border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300',
  },
  color: {
    icon: PaletteIcon,
    badgeClassName: 'border-pink-500/30 bg-pink-500/10 text-pink-700 dark:text-pink-300',
  },
  select: {
    icon: Menu01Icon,
    badgeClassName: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  },
  multiselect: {
    icon: Package01Icon,
    badgeClassName: 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-300',
  },
  boolean: {
    icon: CheckmarkCircle02Icon,
    badgeClassName:
      'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  },
};

/**
 * Vérifie qu'une valeur externe appartient aux domaines de types supportés.
 *
 * @param value Valeur à valider avant de la transmettre à un endpoint.
 * @returns Le type guard permet d'utiliser la valeur comme scope contractuel.
 */
export function isProductTypeScope(
  value: string | null | undefined,
): value is ProductTypeResponseScope {
  return PRODUCT_TYPE_SCOPES.some((scope) => scope === value);
}

/**
 * Construit l'identifiant overlay d'une définition, qui doit inclure son scope.
 *
 * @param definition Définition globale issue du contrat API.
 * @returns Identifiant stable à placer dans les paramètres `view` ou `edit`.
 */
export function createAttributeDefinitionOverlayId(
  definition: Pick<AttributeDefinitionResponse, 'id' | 'productTypeScope'>,
): string {
  return `${definition.productTypeScope}:${definition.id}`;
}

/**
 * Décode et valide un identifiant overlay de définition.
 *
 * @param value Valeur reçue du paramètre de query `view` ou `edit`.
 * @returns Scope et ID séparés, ou `null` si l'identifiant est invalide.
 */
export function parseAttributeDefinitionOverlayId(
  value: string,
): { productTypeScope: ProductTypeResponseScope; id: string } | null {
  const [scopeValue, id, ...extra] = value.split(':');
  if (!id || extra.length > 0 || !isProductTypeScope(scopeValue)) return null;
  return { productTypeScope: scopeValue, id };
}
