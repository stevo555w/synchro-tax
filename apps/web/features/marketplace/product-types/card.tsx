'use client';

/**
 * Carte visuelle d'un type de produit du référentiel Marketplace.
 *
 * La carte présente l'icône métier, le libellé, le code stable, le statut,
 * le scope et le nombre de définitions d'attributs associées. Le nom ouvre la
 * fiche; le compteur ouvre directement la sous-vue de gestion des attributs.
 *
 * Dépend de :
 *   - `ProductTypeResponse` pour les données du type;
 *   - `Badge` et `Button` de `@workspace/ui`;
 *   - `Icon` pour résoudre l'icône à partir de son nom ou code;
 *   - `Link` et des messages `marketplace.productTypes`.
 *
 * Utilisé par :
 *   - `./list.tsx` pour chaque type de produit en vue cartes.
 */

import { ArrowRight01Icon, PencilEdit01Icon, Tag01Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import type { ProductTypeResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';
import { Button } from '@workspace/ui/components/button';

import { Icon } from '@/components/common/icon';
import { Link } from '@/i18n/navigation';

/**
 * Propriétés de la carte d'un type de produit.
 */
export interface ProductTypeCardProps {
  /** Type de produit à présenter. */
  productType: ProductTypeResponse;
  /** URL localisée ouvrant la fiche du type dans un overlay. */
  href: string;
  /** Ouvre la sous-vue de gestion des attributs de ce type. */
  manageAttributesHref: string;
  /** Ouvre le formulaire d'édition du type. */
  onEdit: () => void;
}

/**
 * Affiche une carte compacte et navigable dans le référentiel global.
 *
 * @param props Type de produit, lien vers sa fiche et action d'édition.
 * @returns Carte avec statut, scope, icône et compte d'attributs.
 */
export function ProductTypeCard({
  productType,
  href,
  manageAttributesHref,
  onEdit,
}: ProductTypeCardProps) {
  const t = useTranslations('marketplace.productTypes');

  return (
    <article className="group/card bg-card/20 border-border/70 hover:border-primary/40 hover:bg-card/40 relative isolate flex min-h-40 flex-col rounded-sm border shadow-sm transition-colors">
      <Link
        href={href}
        aria-label={productType.label}
        className="focus-visible:ring-ring absolute inset-0 z-0 rounded-sm focus-visible:outline-none focus-visible:ring-2"
      />
      <div className="pointer-events-none relative z-10 flex min-h-40 flex-1 flex-col p-4">
        <div className="flex min-w-0 items-start gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-sm dark:bg-blue-500/25 dark:text-white">
              <Icon name={productType.iconName ?? productType.code} size={19} />
            </div>
            <div className="min-w-0">
              <h2 className="text-foreground truncate font-semibold">{productType.label}</h2>
              <p className="text-muted-foreground mt-1 truncate font-mono text-xs">
                {productType.code}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Badge variant={productType.isActive ? 'default' : 'secondary'}>
              {t(productType.isActive ? 'status.active' : 'status.inactive')}
            </Badge>
            <Button
              type="button"
              variant="secondary"
              size="icon"
              aria-label={t('actions.edit')}
              title={t('actions.edit')}
              className="pointer-events-auto size-0 shrink-0 overflow-hidden p-0 opacity-0 transition-[width,height,opacity] duration-200 group-focus-within/card:size-8 group-focus-within/card:opacity-100 group-hover/card:size-8 group-hover/card:opacity-100"
              onClick={onEdit}
            >
              <HugeiconsIcon icon={PencilEdit01Icon} className="size-4" aria-hidden />
            </Button>
          </div>
        </div>
        <div className="text-muted-foreground mt-auto flex items-center justify-between gap-2 pt-4 text-sm">
          <Badge variant="outline" className="max-w-[65%] gap-1.5 truncate rounded-full">
            <HugeiconsIcon icon={Tag01Icon} className="size-3.5" aria-hidden />
            <span className="truncate">{t(`scopes.${productType.scope}`)}</span>
          </Badge>
          <Link
            href={manageAttributesHref}
            className="text-primary hover:text-primary/80 focus-visible:ring-ring pointer-events-auto relative z-20 inline-flex items-center gap-1 rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2"
            aria-label={t('page.manageAttributeCount', {
              count: productType.attributeDefinitionCount,
              name: productType.label,
            })}
          >
            <HugeiconsIcon icon={Tag01Icon} className="size-4" aria-hidden />
            {t('page.attributeCount', { count: productType.attributeDefinitionCount })}
            <HugeiconsIcon
              icon={ArrowRight01Icon}
              className="size-4 transition-transform group-hover:translate-x-0.5"
              aria-hidden
            />
          </Link>
        </div>
      </div>
    </article>
  );
}

ProductTypeCard.displayName = 'ProductTypeCard';
