'use client';

/**
 * Carte visuelle d'une catégorie Marketplace, réutilisée par l'administration,
 * les organisations et le sélecteur de catégories disponibles.
 *
 * L'image est présentée comme une couverture 16:9 pleine largeur, jamais
 * comme un avatar. Les badges identifient le statut et le niveau hiérarchique;
 * le fil expose les ancêtres, et le compteur n'apparaît que si la réponse
 * organisationnelle le fournit.
 *
 * Dépend de `CategoryResponse`, `ReferenceLink`, `Badge`, `Checkbox` et des
 * messages `marketplace.categories`.
 */

import Image from 'next/image';
import {
  CancelCircleIcon,
  CheckmarkCircle02Icon,
  ChevronRightIcon,
  Clock01Icon,
  StructureIcon,
  Tag01Icon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';
import { useTranslations } from 'next-intl';

import type { CategoryResponse } from '@workspace/contracts';
import { Badge } from '@workspace/ui/components/badge';
import { Checkbox } from '@workspace/ui/components/checkbox';

import { Icon } from '@/components/common/icon';
import { ReferenceLink } from '@/components/tables/factory';

export interface CategoryCardProps {
  /** Catégorie représentée. */
  category: CategoryResponse;
  /** Noms des ancêtres, de la racine au parent direct. */
  ancestorNames?: string[];
  /** Nombre de sous-catégories directes dans l'arbre chargé. */
  childCount?: number;
  /** URL localisée ouvrant la fiche dans un overlay. */
  href?: string;
  /** Contrôle de sélection affiché dans les vues à cases à cocher. */
  selection?: {
    /** État de la case. */
    checked: boolean;
    /** Désactive la case si l'action est interdite ou en cours. */
    disabled?: boolean;
    /** Libellé visible et accessible de la case. */
    label: string;
    /** Explication facultative lorsque la sélection est bloquée. */
    hint?: string;
    /** Appelé après une modification de la case. */
    onCheckedChange: (checked: boolean) => void;
  };
}

/**
 * Affiche une catégorie comme carte éditoriale avec sa couverture et sa
 * hiérarchie lisible.
 *
 * @param props Catégorie, ancêtres et comportement de navigation/sélection.
 * @returns Carte responsive à image de couverture visible.
 */
export function CategoryCard({
  category,
  ancestorNames = [],
  childCount,
  href,
  selection,
}: CategoryCardProps) {
  const t = useTranslations('marketplace.categories');
  const content = (
    <article
      className={`bg-card/20 border-border/70 hover:border-primary/40 hover:bg-card/40 group min-w-0 overflow-hidden rounded-sm border shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-md ${
        selection?.checked ? 'border-primary ring-primary/30 ring-2' : ''
      }`}
    >
      <div className="bg-muted ring-border relative aspect-video overflow-hidden ring-1 ring-inset">
        {category.imageUrl ? (
          <Image
            src={category.imageUrl}
            alt=""
            fill
            unoptimized
            sizes="(max-width: 640px) 100vw, (max-width: 1280px) 50vw, 33vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="from-primary/15 via-muted to-accent/25 bg-linear-to-br flex size-full items-center justify-center">
            <Icon name={category.iconName ?? 'tag'} size={48} className="text-primary/45" />
          </div>
        )}
        <div
          aria-hidden="true"
          className="bg-linear-to-t absolute inset-0 from-black/70 via-black/10 to-black/20"
        />
        <div className="absolute inset-x-3 top-3 flex items-start justify-between gap-2">
          <Badge className="max-w-[80%] gap-1.5 truncate rounded-full border-white/20 bg-black/45 text-white backdrop-blur-md">
            <HugeiconsIcon icon={StructureIcon} className="size-3.5 shrink-0" aria-hidden />
            {t(category.parentId ? 'cards.childCategory' : 'cards.rootCategory')}
          </Badge>
          <Badge
            variant={category.isActive ? 'default' : 'outline'}
            className={
              category.isActive
                ? 'shrink-0 gap-1.5 rounded-full border-white/20 bg-emerald-500/90 text-white'
                : 'shrink-0 gap-1.5 rounded-full border-white/30 bg-black/40 text-white'
            }
          >
            <HugeiconsIcon
              icon={category.isActive ? CheckmarkCircle02Icon : CancelCircleIcon}
              className="size-3.5"
              aria-hidden
            />
            {t(category.isActive ? 'table.values.active' : 'table.values.inactive')}
          </Badge>
        </div>
        <div className="absolute bottom-4 left-4 right-4">
          {ancestorNames.length > 0 && (
            <div className="mb-1 flex min-w-0 items-center gap-1 text-xs text-white/80">
              {ancestorNames.map((name, index) => (
                <span key={`${name}-${index}`} className="flex min-w-0 items-center gap-1">
                  {index > 0 && (
                    <HugeiconsIcon
                      icon={ChevronRightIcon}
                      className="size-3 shrink-0"
                      aria-hidden
                    />
                  )}
                  <span className="truncate">{name}</span>
                </span>
              ))}
            </div>
          )}
          <h3 className="line-clamp-1 text-lg font-semibold text-white">{category.name}</h3>
        </div>
      </div>

      <div className="space-y-2.5 p-3">
        <div className="flex min-w-0 items-center justify-between gap-3">
          <code className="bg-muted text-foreground max-w-[70%] truncate rounded-md px-2 py-1 font-mono text-xs">
            {category.code}
          </code>
          <Badge variant="outline" className="shrink-0 gap-1.5 rounded-full tabular-nums">
            <HugeiconsIcon icon={Clock01Icon} className="size-3.5" aria-hidden />
            {t('cards.sortOrder', { order: category.sortOrder })}
          </Badge>
        </div>
        <p className="text-muted-foreground line-clamp-2 min-h-10 text-sm leading-relaxed">
          {category.description || t('cards.noDescription')}
        </p>
        <div className="border-border/70 flex items-center justify-between gap-2 border-t pt-2.5">
          <span className="bg-muted text-primary flex size-8 shrink-0 items-center justify-center rounded-sm">
            <Icon name={category.iconName ?? 'tag'} size={16} />
          </span>
          <div className="flex min-w-0 flex-wrap justify-end gap-2">
            {typeof childCount === 'number' && (
              <Badge variant="outline" className="gap-1.5 rounded-full tabular-nums">
                <HugeiconsIcon icon={StructureIcon} className="size-3.5" aria-hidden />
                {t('cards.subcategoryCount', { count: childCount })}
              </Badge>
            )}
            {typeof category.productCount === 'number' && (
              <Badge variant="secondary" className="gap-1.5 rounded-full tabular-nums">
                <HugeiconsIcon icon={Tag01Icon} className="size-3.5" aria-hidden />
                {t('cards.productCount', { count: category.productCount })}
              </Badge>
            )}
          </div>
        </div>
      </div>
    </article>
  );

  return (
    <div className="min-w-0">
      {href ? (
        <ReferenceLink
          href={href}
          className="focus-visible:ring-ring block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
        >
          {content}
        </ReferenceLink>
      ) : (
        content
      )}
      {selection && (
        <label
          className={`mt-3 flex items-start gap-3 rounded-md border px-3 py-3 transition-colors ${
            selection.disabled
              ? 'cursor-not-allowed opacity-60'
              : 'hover:border-primary/50 hover:bg-muted/40 cursor-pointer'
          } ${selection.checked ? 'border-primary/40 bg-primary/5' : 'border-border'}`}
        >
          <Checkbox
            checked={selection.checked}
            disabled={selection.disabled}
            aria-label={selection.label}
            className="mt-0.5 size-5"
            onCheckedChange={(checked) => selection.onCheckedChange(checked === true)}
          />
          <span className="min-w-0">
            <span className="block text-sm font-medium">{selection.label}</span>
            {selection.hint && (
              <span className="text-muted-foreground mt-1 block text-xs leading-relaxed">
                {selection.hint}
              </span>
            )}
          </span>
        </label>
      )}
    </div>
  );
}

CategoryCard.displayName = 'CategoryCard';
