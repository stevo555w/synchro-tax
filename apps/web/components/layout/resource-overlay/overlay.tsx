'use client';

/**
 * **Overlay Sheet/Drawer générique** — composant unique
 * qui gère l'ouverture des détails / formulaires en overlay par-dessus
 * la page liste courante, sans navigation.
 *
 * **Utilisation** — Monté dans un layout de route (ex.
 * `admin/reference/layout.tsx`) :
 *
 *   ```tsx
 *   <Suspense fallback={null}>
 *     <ResourceOverlay
 *       registry={referenceRegistry}
 *       basePath="/admin/reference"
 *     />
 *   </Suspense>
 *   ```
 *
 * **Détection des paramètres URL** :
 *   - `?view=<id>`   → mode `view`   (rend `<Details id>`)
 *   - `?edit=<id>`   → mode `edit`   (rend `<Form mode="edit" id>`)
 *   - `?create`      → mode `create` (rend `<Form mode="create">`)
 *
 * **Résolution de la ressource** — `usePathname()` (locale-free via
 * `@/i18n/navigation`) → strip `basePath` → premier segment =
 * `resource`. Exemple :
 *   - `pathname="/admin/reference/countries"`
 *   - `basePath="/admin/reference"`
 *   - → `resource="countries"`
 *
 * **Responsive** :
 *   - **Desktop** (`!isMobile`) → `<Sheet side="right">` max-w-6xl.
 *   - **Mobile**  (`isMobile`)  → `<Drawer>` ouvert en pleine hauteur,
 *     avec points d’arrêt manipulables au doigt et poignée visible.
 *
 * ⚠️ **Viewport responsive** — un snapshot `useSyncExternalStore` unique
 *    renvoie `null` pendant SSR/hydratation puis la media query réelle.
 *    L'overlay attend cette valeur afin de ne jamais monter un Sheet
 *    desktop avant le Drawer mobile.
 *
 * ⚠️ **Loading N'EST PAS géré ici** — Chaque `Details` / `Form`
 *    gère son propre `isPending` via `<LoadingState>`. L'overlay
 *    est UI pur.
 *
 * ⚠️ **Fermeture de l'overlay** — le Sheet expose son bouton de fermeture
 *    natif; ses paramètres restent montés le temps de l'animation de sortie.
 *    Sur mobile, la Drawer se ferme par glissement vers le bas.
 *
 * ⚠️ **Historique natif du navigateur** — `setOverlayTarget` met à jour
 *    les paramètres d'overlay avec `history.pushState` / `replaceState`.
 *    Next.js synchronise `useSearchParams` avec ces changements sans
 *    relancer la navigation de la page ni ses chargements de données.
 *    La fermeture utilise `replaceState` pour ne pas ajouter d'entrée
 *    d'historique; l'ouverture utilise `pushState` pour rester navigable.
 *
 * ⚠️ **Position de défilement** — La mise à jour native de l'URL ne
 *    remonte pas la page liste et conserve sa position de défilement.
 *
 * ⚠️ **i18n — `admin.reference.overlay.*`** (namespace générique,
 *    partagé entre toutes les sections) :
 *      - `viewTitle`, `editTitle`, `createTitle` (avec `{resource}`)
 *      - `viewDescription` (avec `{id}`)
 *      - `notRegistered.{title,description}` (fallback)
 *
 * Dépend de :
 *   - **react** : `useState`, `useSyncExternalStore`, `ReactNode`
 *   - **next-intl** : `useTranslations`
 *   - **@workspace/ui/hooks/use-mobile** : `useIsMobile`
 *   - **@workspace/ui/components/drawer** : `Drawer`,
 *     `DrawerContent`, `DrawerDescription`, `DrawerHeader`,
 *     `DrawerTitle`
 *   - **@workspace/ui/components/sheet** : `Sheet`, `SheetContent`,
 *     `SheetDescription`, `SheetHeader`, `SheetTitle`
 *   - **@workspace/ui/lib/utils** : `cn`
 *   - **@hugeicons/core-free-icons** : `InformationCircleIcon`
 *   - **@hugeicons/react** : `HugeiconsIcon`
 *   - **@/i18n/navigation** : `usePathname`
 *   - **@/lib/constants/routes** : `setOverlayTarget`
 *   - **./types** : `ResourceOverlayParams`, `ResourceOverlayProps`,
 *     `ResourceRegistry`
 *
 * Utilisé par :
 *   - `app/[locale]/(app)/admin/reference/layout.tsx`
 *   - Toute autre route admin souhaitant activer l'overlay
 */

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';

import { InformationCircleIcon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from '@workspace/ui/components/drawer';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@workspace/ui/components/sheet';

import { CopyButton } from '@/components/common/copy-button';
import { IdBadge } from '@/components/common/id-badge';
import { usePathname } from '@/i18n/navigation';
import { setOverlayTarget } from '@/lib/constants/routes';

import type { ResourceOverlayParams, ResourceOverlayProps, ResourceRegistry } from './types';

// ════════════════════════════════════════════════════════════════════════════
// HOOK — viewport responsive (SSR-safe, single hydration snapshot)
// ════════════════════════════════════════════════════════════════════════════

const MOBILE_VIEWPORT_QUERY = '(max-width: 767px)';

function subscribeToViewport(callback: () => void): () => void {
  const mediaQuery = window.matchMedia(MOBILE_VIEWPORT_QUERY);
  mediaQuery.addEventListener('change', callback);
  return () => mediaQuery.removeEventListener('change', callback);
}

function getViewportSnapshot(): boolean | null {
  return window.matchMedia(MOBILE_VIEWPORT_QUERY).matches;
}

function getServerViewportSnapshot(): boolean | null {
  return null;
}

function useOverlayViewport(): boolean | null {
  return useSyncExternalStore(subscribeToViewport, getViewportSnapshot, getServerViewportSnapshot);
}

const MOBILE_DRAWER_SNAP_POINTS = [0.55, 0.85, 1];

// ════════════════════════════════════════════════════════════════════════════
// HELPERS — parsing URL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Extrait le nom de ressource depuis un pathname locale-free.
 *
 * `pathname="/admin/reference/countries"`, `basePath="/admin/reference"`
 * → `"countries"`
 *
 * `pathname="/admin/reference"`, `basePath="/admin/reference"`
 * → `null` (landing, pas d'overlay)
 */
function extractResource(
  pathname: string,
  basePath: string,
  registry: ResourceRegistry,
  resourceAtBasePath?: string,
  strictResourceMatch = false,
): string | null {
  const normalizedPath = pathname.replace(/\/+$/, '');
  const normalizedBase = basePath.replace(/\/+$/, '');

  if (normalizedPath === normalizedBase) return resourceAtBasePath ?? null;
  if (!normalizedPath.startsWith(`${normalizedBase}/`)) return null;

  const segments = normalizedPath
    .slice(normalizedBase.length + 1)
    .split('/')
    .filter(Boolean);

  if (isPlanLedgerAccountsRoute(segments, registry)) return 'accounts';

  if (strictResourceMatch) {
    return segments.length === 1 &&
      segments[0] &&
      Object.prototype.hasOwnProperty.call(registry, segments[0])
      ? segments[0]
      : null;
  }

  if (segments[0] === 'tax-authorities' && segments[2] === 'tax-centres') {
    return 'tax-centres';
  }
  if (segments[0] && Object.prototype.hasOwnProperty.call(registry, segments[0])) {
    return segments[0];
  }
  if (segments[1] && Object.prototype.hasOwnProperty.call(registry, segments[1])) {
    return segments[1];
  }
  return segments[0] ?? null;
}

/**
 * Reconnaît la liste de comptes du grand livre imbriquée sous un plan.
 *
 * Cette route utilise la ressource `accounts` du registre Accounting même si
 * son URL commence par `plans` : `/plans/:planId/accounts`.
 */
function isPlanLedgerAccountsRoute(segments: string[], registry: ResourceRegistry): boolean {
  return (
    segments.length === 3 &&
    segments[0] === 'plans' &&
    Boolean(segments[1]) &&
    segments[2] === 'accounts' &&
    Object.prototype.hasOwnProperty.call(registry, 'accounts')
  );
}

/**
 * Décode les params overlay depuis `useSearchParams`.
 *
 * ⚠️ Priorité : `edit` > `view` > `create`. Une URL bien formée ne
 *    devrait contenir qu'un seul de ces params.
 */
function parseParams(
  searchParams: URLSearchParams,
  pathname: string,
  basePath: string,
  registry: ResourceRegistry,
  resourceAtBasePath?: string,
  parentIdAtBasePath?: string,
  strictResourceMatch?: boolean,
  resourceParam?: string,
): ResourceOverlayParams | null {
  const foreignResource = searchParams.get('ref');
  if (resourceParam && !foreignResource) return null;
  if (foreignResource && resourceParam !== 'ref') return null;

  const resource = extractResource(
    pathname,
    basePath,
    registry,
    resourceAtBasePath,
    strictResourceMatch,
  );
  const resolvedResource = foreignResource
    ? resourceParam === 'ref' && Object.prototype.hasOwnProperty.call(registry, foreignResource)
      ? foreignResource
      : null
    : resource;
  if (!resolvedResource) return null;

  if (foreignResource) {
    const viewId = searchParams.get('view');
    const editId = searchParams.get('edit');
    if (editId) {
      return {
        mode: 'edit',
        resource: resolvedResource,
        id: editId,
        parentId: searchParams.get('overlayParent') ?? undefined,
        formView: searchParams.get('form') ?? undefined,
        foreignResource: resolvedResource,
      };
    }
    if (viewId) {
      return {
        mode: 'view',
        resource: resolvedResource,
        id: viewId,
        parentId: searchParams.get('overlayParent') ?? undefined,
        foreignResource: resolvedResource,
      };
    }
    if (searchParams.has('create')) {
      return {
        mode: 'create',
        resource: resolvedResource,
        parentId: searchParams.get('overlayParent') ?? undefined,
        formView: searchParams.get('form') ?? undefined,
        foreignResource: resolvedResource,
      };
    }
    return null;
  }

  const normalizedPath = pathname.replace(/\/+$/, '');
  const normalizedBase = basePath.replace(/\/+$/, '');
  const segments = normalizedPath
    .slice(normalizedBase.length + 1)
    .split('/')
    .filter(Boolean);
  const isTaxCentreRoute = segments[0] === 'tax-authorities' && segments[2] === 'tax-centres';
  const isPlanLedgerAccounts = isPlanLedgerAccountsRoute(segments, registry);
  const isNestedRegisteredResource =
    Boolean(segments[0] && segments[1]) &&
    !Object.prototype.hasOwnProperty.call(registry, segments[0] ?? '') &&
    Object.prototype.hasOwnProperty.call(registry, segments[1] ?? '');
  const nestedParentId = isTaxCentreRoute
    ? segments[1]
    : isPlanLedgerAccounts
      ? segments[1]
      : isNestedRegisteredResource
        ? segments[0]
        : parentIdAtBasePath;
  const parentId = searchParams.get('parentId') ?? nestedParentId;

  const viewId = searchParams.get('view');
  const editId = searchParams.get('edit');
  const hasCreate = searchParams.has('create');

  if (editId) {
    return {
      mode: 'edit',
      resource: resolvedResource,
      id: editId,
      parentId,
      formView: searchParams.get('form') ?? undefined,
    };
  }
  if (viewId) return { mode: 'view', resource: resolvedResource, id: viewId, parentId };
  if (hasCreate) {
    return {
      mode: 'create',
      resource: resolvedResource,
      parentId,
      formView: searchParams.get('form') ?? undefined,
    };
  }

  return null;
}

// ════════════════════════════════════════════════════════════════════════════
// HOOK — titre & description
// ════════════════════════════════════════════════════════════════════════════

/**
 * Résout le titre et la description de l'overlay depuis le registry.
 *
 * Ordre de priorité (titre) :
 *   1. Titre du sous-formulaire `validate`, s'il est demandé.
 *   2. `config.titles[mode]` (override)
 *   3. Composite `t('overlay.{mode}Title', { resource: label })`
 *
 * Ordre de priorité (description) :
 *   1. `config.descriptions[mode]` (override)
 *   2. `undefined` (l'identifiant est affiché séparément dans l'en-tête)
 */
function useOverlayTitle(params: ResourceOverlayParams, registry: ResourceRegistry) {
  const tOverlay = useTranslations('admin.reference.overlay');
  const t = useTranslations();

  const config = registry[params.resource];
  const label = config ? t(config.labelKey) : params.resource;

  // Titre
  const titleOverride = config?.titles?.[params.mode];
  const testTitle =
    params.mode === 'edit' && params.formView === 'test'
      ? tOverlay('testTitle', { resource: label })
      : undefined;
  const title =
    (params.mode === 'edit' && params.formView === 'validate'
      ? tOverlay('validateTitle', { resource: label })
      : (testTitle ?? titleOverride)) ??
    (params.mode === 'view'
      ? tOverlay('viewTitle', { resource: label })
      : params.mode === 'edit'
        ? tOverlay('editTitle', { resource: label })
        : tOverlay('createTitle', { resource: label }));

  // Description
  const descriptionOverride = config?.descriptions?.[params.mode];

  return { title, description: descriptionOverride };
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT PRINCIPAL
// ════════════════════════════════════════════════════════════════════════════

/**
 * Overlay générique — voir JSDoc de fichier pour la vue d'ensemble.
 */
export function ResourceOverlay({
  registry,
  basePath,
  resourceAtBasePath,
  parentIdAtBasePath,
  strictResourceMatch,
  resourceParam,
}: ResourceOverlayProps) {
  const viewportIsMobile = useOverlayViewport();
  const mounted = viewportIsMobile !== null;
  const isMobile = viewportIsMobile ?? false;
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();

  // ── Décodage des params URL (lecture brute, décodée côté client) ──
  const params = useMemo(
    () =>
      mounted
        ? parseParams(
            new URLSearchParams(search),
            pathname,
            basePath,
            registry,
            resourceAtBasePath,
            parentIdAtBasePath,
            strictResourceMatch,
            resourceParam,
          )
        : null,
    [
      basePath,
      mounted,
      parentIdAtBasePath,
      pathname,
      registry,
      resourceAtBasePath,
      resourceParam,
      search,
      strictResourceMatch,
    ],
  );
  const [displayedParams, setDisplayedParams] = useState<ResourceOverlayParams | null>(null);
  if (params && params !== displayedParams) setDisplayedParams(params);
  const visibleParams = params ?? displayedParams;

  useEffect(() => {
    if (params || !displayedParams) return;
    const timeout = window.setTimeout(
      () => {
        setDisplayedParams(null);
      },
      isMobile ? 550 : 250,
    );

    return () => window.clearTimeout(timeout);
  }, [displayedParams, isMobile, params]);

  // ── Rendu serveur + première hydratation : null ───────────────────
  // ⚠️ Évite le flash Sheet → Drawer sur mobile.
  if (!mounted || !visibleParams) return null;

  // ── Fermeture : retire les params de l'URL ────────────────────────
  const handleClose = () => {
    setOverlayTarget(null, true);
  };

  // ── Passage view → edit ───────────────────────────────────────────
  const handleEdit = params?.id
    ? (formView?: string) => {
        setOverlayTarget(
          params.foreignResource
            ? {
                mode: 'foreign-edit',
                resource: params.foreignResource,
                id: params.id!,
                parentId: params.parentId,
                formView,
              }
            : { mode: 'edit', id: params.id!, formView },
          true,
        );
      }
    : undefined;

  // ── Rendu desktop (Sheet) ou mobile (Drawer) ──────────────────────
  if (isMobile) {
    return (
      <OverlayDrawer
        params={visibleParams}
        open={Boolean(params)}
        registry={registry}
        onClose={handleClose}
        onEdit={handleEdit}
        onSaved={handleClose}
      />
    );
  }

  return (
    <OverlaySheet
      params={visibleParams}
      open={Boolean(params)}
      registry={registry}
      onClose={handleClose}
      onEdit={handleEdit}
      onSaved={handleClose}
    />
  );
}

ResourceOverlay.displayName = 'ResourceOverlay';

// ════════════════════════════════════════════════════════════════════════════
// SOUS-COMPOSANT — contenu (partagé Sheet/Drawer)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Construit le contenu selon le mode et la ressource.
 */
function OverlayContent({
  params,
  registry,
  onClose,
  onEdit,
  onSaved,
}: {
  params: ResourceOverlayParams;
  registry: ResourceRegistry;
  onClose: () => void;
  onEdit?: (formView?: string) => void;
  onSaved: () => void;
}) {
  const tOverlay = useTranslations('admin.reference.overlay');
  const t = useTranslations();

  const config = registry[params.resource];
  const label = config ? t(config.labelKey) : params.resource;
  const component = params.mode === 'view' ? config?.Details : config?.Form;

  if (params.mode === 'create' && config?.allowCreate === false) {
    return (
      <div className="text-muted-foreground rounded-lg border border-dashed px-4 py-6 text-sm">
        {tOverlay('creationUnavailable')}
      </div>
    );
  }

  // ── Fallback : ressource ou mode non enregistré ───────────────────
  if (!config || !component) {
    return (
      <div className="flex flex-col items-start gap-3 py-2">
        <div className="flex size-10 items-center justify-center rounded-full bg-amber-500/10">
          <HugeiconsIcon
            icon={InformationCircleIcon}
            className="size-5 text-amber-600 dark:text-amber-400"
            aria-hidden
          />
        </div>
        <div className="space-y-1">
          <p className="text-foreground text-sm font-medium">{tOverlay('notRegistered.title')}</p>
          <p className="text-muted-foreground text-sm leading-relaxed">
            {tOverlay('notRegistered.description', {
              resource: label,
            })}
          </p>
        </div>
        <code className="bg-muted text-foreground block w-full overflow-x-auto rounded-md px-3 py-2 font-mono text-xs">
          {'features/<module>/overlay/registry.tsx'}
        </code>
      </div>
    );
  }

  // ── Rendu selon mode ──────────────────────────────────────────────
  if (params.mode === 'view' && params.id) {
    const Details = config.Details;
    if (!Details) return null;
    return <Details id={params.id} parentId={params.parentId} onClose={onClose} onEdit={onEdit} />;
  }

  if (params.mode === 'edit' && params.id) {
    const Form = config.Form;
    if (!Form) return null;
    return (
      <Form
        mode="edit"
        id={params.id}
        parentId={params.parentId}
        formView={params.formView}
        onSuccess={onSaved}
        onCancel={onClose}
      />
    );
  }

  const Form = config.Form;
  if (!Form) return null;
  return (
    <Form
      mode="create"
      parentId={params.parentId}
      formView={params.formView}
      onSuccess={onSaved}
      onCancel={onClose}
    />
  );
}

/**
 * Affiche l'identifiant complet dans l'en-tête avec son action de copie.
 *
 * @param id Identifiant fourni par les paramètres de l'overlay.
 * @returns Identifiant compact et bouton commun de copie.
 */
function OverlayResourceIdentity({ id }: { id: string }) {
  return (
    <div className="flex min-w-0 items-center gap-1">
      <IdBadge value={id} variant="pill" showCopy={false} className="max-w-full" />
      <CopyButton value={id} variant="ghost" size="icon-xs" />
    </div>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// SOUS-COMPOSANT — Desktop Sheet
// ════════════════════════════════════════════════════════════════════════════

function OverlaySheet({
  params,
  open,
  registry,
  onClose,
  onEdit,
  onSaved,
}: {
  params: ResourceOverlayParams;
  open: boolean;
  registry: ResourceRegistry;
  onClose: () => void;
  onEdit?: (formView?: string) => void;
  onSaved: () => void;
}) {
  const { title, description } = useOverlayTitle(params, registry);

  return (
    <Sheet open={open} onOpenChange={(nextOpen) => !nextOpen && onClose()}>
      <SheetContent
        side="right"
        className="md:max-w-2xl! flex w-full flex-col gap-0 overflow-hidden p-0 duration-300 ease-out"
      >
        <SheetHeader className="border-border border-b px-6 py-4">
          <SheetTitle className="truncate text-base font-semibold">{title}</SheetTitle>
          {params.id && <OverlayResourceIdentity id={params.id} />}
          {description && (
            <SheetDescription className="text-muted-foreground text-xs">
              {description}
            </SheetDescription>
          )}
        </SheetHeader>
        <div className="no-scrollbar min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-0 pt-3">
          <OverlayContent
            params={params}
            registry={registry}
            onClose={onClose}
            onEdit={onEdit}
            onSaved={onSaved}
          />
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ════════════════════════════════════════════════════════════════════════════
// SOUS-COMPOSANT — Mobile Drawer (vaul, snap points)
// ════════════════════════════════════════════════════════════════════════════

function OverlayDrawer({
  params,
  open,
  registry,
  onClose,
  onEdit,
  onSaved,
}: {
  params: ResourceOverlayParams;
  open: boolean;
  registry: ResourceRegistry;
  onClose: () => void;
  onEdit?: (formView?: string) => void;
  onSaved: () => void;
}) {
  const { title, description } = useOverlayTitle(params, registry);
  const [snapPoint, setSnapPoint] = useState<number | string | null>(1);

  return (
    <Drawer
      open={open}
      onOpenChange={(nextOpen) => !nextOpen && onClose()}
      showSwipeHandle
      snapPoints={MOBILE_DRAWER_SNAP_POINTS}
      snapPoint={snapPoint}
      onSnapPointChange={(value) => setSnapPoint(value)}
    >
      <DrawerContent className="m-0! h-dvh! max-h-dvh! w-full! flex flex-col overflow-hidden rounded-t-xl border-x-0 border-b-0 border-t [--drawer-inset:0px]">
        <DrawerHeader className="border-border/40 bg-background/95 sticky top-0 z-10 border-b px-2 pb-3 pt-4 backdrop-blur-sm">
          <DrawerTitle className="truncate text-base font-semibold">{title}</DrawerTitle>
          {params.id && <OverlayResourceIdentity id={params.id} />}
          {description && (
            <DrawerDescription className="text-muted-foreground text-xs">
              {description}
            </DrawerDescription>
          )}
        </DrawerHeader>
        <div className="no-scrollbar min-h-0 min-w-0 flex-1 touch-pan-y overflow-y-auto overflow-x-hidden overscroll-y-contain px-5 pb-0 pt-4">
          <OverlayContent
            params={params}
            registry={registry}
            onClose={onClose}
            onEdit={onEdit}
            onSaved={onSaved}
          />
        </div>
      </DrawerContent>
    </Drawer>
  );
}
