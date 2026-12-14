/**
 * Rôle : **Dialog de confirmation d'accès au portail d'une organisation** —
 * présenté après un login org-scoped réussi quand le compte existe déjà
 * (utilisateur authentifié) mais n'est pas encore rattaché à l'org cible
 * (`needsOnboarding: true` dans la réponse backend).
 *
 * **Contexte métier** — au login `/login/<slug>`, deux cas :
 *
 *   1. **Rattachement existant** → login standard, redirection directe
 *      vers l'espace de l'org. Ce dialog n'est PAS monté.
 *   2. **Pas de rattachement** → le backend renvoie
 *      `{ needsOnboarding: true, organization, user }`. Ce dialog
 *      présente la situation à l'utilisateur : il est authentifié,
 *      mais rejoindre l'org crée une adhésion (`membership`) avec un
 *      rôle par défaut. L'utilisateur peut **accepter** (créer le
 *      rattachement) ou **refuser** (retour à son home authentifié
 *      sans rejoindre cette org).
 *
 * **Composition visuelle** (3 sections verticales) :
 *
 *   ```
 *   ┌────────────────────────────────────────────────────┐
 *   │  [org logo]  PORTAL ACCESS                         │
 *   │              Acme Distribution                     │
 *   │              ─────────────────────────             │
 *   │              Vous êtes sur le point de rejoindre   │
 *   │              l'espace Acme Distribution.           │
 *   ├────────────────────────────────────────────────────┤
 *   │  VOTRE COMPTE                                       │
 *   │  ┌────────────────────────────────────────────┐    │
 *   │  │ [AV]  Amadou Koné                          │    │
 *   │  │       amadou@example.cm                    │    │
 *   │  │       +237 6XX XX XX XX                    │    │
 *   │  └────────────────────────────────────────────┘    │
 *   │                                                     │
 *   │  CE QUI VA SE PASSER                                │
 *   │  ✓ Votre compte sera rattaché à Acme Distribution.  │
 *   │  ✓ Vous aurez accès à toutes les fonctionnalités…   │
 *   │                                                     │
 *   │  [bandeau consentement muted — 2 lignes]           │
 *   ├────────────────────────────────────────────────────┤
 *   │                       [Plus tard]  [Rejoindre →]   │
 *   └────────────────────────────────────────────────────┘
 *   ```
 *
 * **Design system** — tous les espacements suivent `px-6 sm:px-8`,
 * les radii sont plafonnés par le thème (`rounded-2xl` sur le dialog
 * → reste 32px même si le tenant pick `borderRadius: 'full'`), et
 * les couleurs héritent du thème org appliqué par le parent via
 * `organizationTheme` (dérivation OKLCH, voir
 * `lib/utils/organization-theme.ts`).
 *
 * ⚠️ **Pas de `DialogClose`** — le bouton `X` en haut à droite est
 *    masqué (`showCloseButton={false}`). L'utilisateur ferme via
 *    `Plus tard` (action explicite) ou `Échap` (comportement shadcn
 *    par défaut, mappé sur `onOpenChange(false)`). Raison : une
 *    fermeture accidentelle (clic à côté) ne doit pas laisser
 *    l'utilisateur dans un état ambigu. Il doit choisir explicitement
 *    « rejoindre » ou « plus tard ».
 *
 * ⚠️ **`onOpenChange` — contrat** — le parent (login-flow) reçoit
 *    `false` quand l'utilisateur ferme (bouton `Plus tard`, `Échap`,
 *    ou `onConfirm` après succès). Il DOIT :
 *      1. fermer le dialog (`setOnboarding(null)`),
 *      2. rediriger vers le home authentifié (`fetchAuthenticatedHomePath`
 *         + `router.replace`). Raison : refuser le rattachement
 *         n'annule PAS la session — l'utilisateur reste connecté,
 *         juste sans cette org.
 *
 *    Le dialog N'EST PAS responsable de la navigation. Il reporte
 *    juste l'intent. Le flow gère la suite (routing, session refresh,
 *    fallback).
 *
 * ⚠️ **`onConfirm` — contrat** — le parent DOIT :
 *      1. appeler `joinOrganization.mutateAsync()` (hook BFF),
 *      2. afficher `isJoining=true` pendant l'appel (le dialog bloque
 *         les boutons, affiche un spinner, désactive la fermeture) ;
 *      3. en cas de succès : fermer (`onOpenChange(false)`) + rediriger ;
 *      4. en cas d'échec : `setJoinError(message)` + `isJoining=false`,
 *         le dialog affiche la bannière d'erreur sous le consentement.
 *
 *    Le dialog NE connaît PAS l'API join — il est purement présentationnel.
 *
 * ⚠️ **Thème org appliqué** — `organizationTheme` est calculé par le
 *    parent via `useOrganizationTheme(organization?.theme)`. Le dialog
 *    pose `style={organizationTheme.style}` sur `DialogContent` — les
 *    tokens CSS custom (`--primary`, `--background`, `--radius-*`,
 *    `--font-sans` override) cascadent dans le sous-arbre du dialog.
 *    Si `isCustom: false` (pas de branding org), aucun style inline
 *    n'est posé : le thème GUC par défaut joue.
 *
 * ⚠️ **Loading state bloquant** — pendant `isJoining` :
 *      - tous les boutons sont `disabled` ;
 *      - le bouton confirmer affiche un spinner à la place de l'icône ;
 *      - `Échap` et clic extérieur n'ont plus d'effet (le
 *        `onOpenChange` du parent ignore les changements pendant
 *        pending — défense en profondeur côté parent).
 *
 * ⚠️ **Error state** — `joinError` non-null affiche `FormAlert`
 *    sous le consentement. Les détails d'API restent disponibles et
 *    sont traduits par le composant ; `null` efface l'alerte.
 *
 * ⚠️ **i18n — namespace `auth.login.organizationAccess`** — clés
 *    utilisées :
 *      - `portalLabel` — eyebrow (« Portail organisation ») ;
 *      - `title` — titre du dialog (`{organization}`) ;
 *      - `description` — sous-titre (`{organization}`) ;
 *      - `accountSectionLabel` — label « Votre compte » ;
 *      - `benefitsSectionLabel` — label « Ce qui va se passer » ;
 *      - `benefitLinked` — 1ʳᵉ ligne bénéfice (`{organization}`) ;
 *      - `benefitAccess` — 2ᵉ ligne bénéfice ;
 *      - `consent` — bandeau consentement ;
 *      - `notNow` — bouton annuler ;
 *      - `join` — bouton confirmer ;
 *      - `joining` — bouton confirmer pendant pending ;
 *      - `joinFailure` — bannière d'erreur (rendue côté parent).
 *
 * Dépend de :
 *   - `react` (rien — pas de state interne, contrôlé par props)
 *   - `next-intl` (`useTranslations`)
 *   - `@hugeicons/core-free-icons` (`ArrowRight01Icon`,
 *     `CheckmarkCircle02Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/contracts` (`LoginWithOrganizationResponse`)
 *   - `@workspace/ui/components/avatar` (`Avatar`, `AvatarFallback`)
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@workspace/ui/components/dialog` (`Dialog`, `DialogContent`,
 *     `DialogDescription`, `DialogFooter`, `DialogHeader`,
 *     `DialogTitle`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *   - `@/components/auth/organization-auth-logo`
 *     (`OrganizationAuthLogo`)
 *   - `@/lib/utils/organization-theme`
 *     (`DerivedOrganizationTheme`)
 *
 * Utilisé par :
 *   - `apps/web/features/auth/flows/login-flow.tsx`
 *
 * Migrations d'origine :
 *   - `0002_identity` (users)
 *   - `0003_organizations_access` (memberships)
 *   - `0024_organization_marketplace` (login org-scoped)
 */

'use client';

import { useTranslations } from 'next-intl';

import { ArrowRight01Icon, CheckmarkCircle02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type { LoginWithOrganizationResponse } from '@workspace/contracts';

import { Avatar, AvatarFallback } from '@workspace/ui/components/avatar';
import { Button } from '@workspace/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@workspace/ui/components/dialog';
import { cn } from '@workspace/ui/lib/utils';

import { OrganizationAuthLogo } from '@/components/auth/organization-auth-logo';
import { FormAlert, type FormAlertValue } from '@/components/form/form-alert';
import type { DerivedOrganizationTheme } from '@/lib/utils/organization-theme';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Clés i18n des bénéfices affichés dans la section « Ce qui va se
 * passer ». Ordonnées du plus concret au plus abstrait.
 *
 * ⚠️ **Statiques** — pas de bénéfices dynamiques (l'utilisateur ne
 *    voit que 2 lignes, stables entre rendus). Si le backend renvoie
 *    des `permissions` ou `roles` spécifiques au rattachement, une
 *    V2 pourrait les injecter dynamiquement. En V1, on reste
 *    générique pour éviter de promettre des droits qui n'existent
 *    pas encore.
 */
const BENEFIT_KEYS = ['benefitLinked', 'benefitAccess'] as const;

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<OrganizationPortalOnboardingDialog>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — le dialog est un
 *    composant contrôlé utilisé dans un seul contexte (login-flow),
 *    mais chaque prop a un contrat précis (voir le JSDoc de fichier).
 */
export interface OrganizationPortalOnboardingDialogProps {
  /**
   * Données du rattachement en attente, ou `null` si aucun dialog
   * n'est ouvert.
   *
   * ⚠️ **Source unique de vérité de l'ouverture** — `open` est
   *    dérivé : `open={onboarding !== null}`. Pas de prop `open`
   *    séparée — impossible de désynchroniser l'état du dialog et
   *    les données affichées.
   *
   * ⚠️ **Shape** — `LoginWithOrganizationResponse` contient :
   *      - `needsOnboarding: true` — discriminant ;
   *      - `organization: { displayName, slug, logoUrl, ... }` ;
   *      - `user: { fullName, email, phoneE164, ... }`.
   *    Les champs `email` et `phoneE164` sont optionnels côté user ;
   *    le dialog ne les rend que s'ils sont présents.
   */
  onboarding: LoginWithOrganizationResponse | null;

  /**
   * Callback de changement d'état du dialog — appelé avec `false`
   * quand l'utilisateur :
   *      - clique sur `Plus tard` ;
   *      - presse `Échap` ;
   *      - clique hors du dialog (overlay).
   *
   * ⚠️ **Bloqué pendant `isJoining`** — le dialog ne déclenche PAS
   *    ce callback pendant un pending. Le parent peut aussi
   *    l'ignorer pour défense en profondeur. Résultat : impossible
   *    de fermer le dialog pendant l'appel `joinOrganization`.
   *
   * ⚠️ **Contrat du parent** — DOIT fermer le dialog ET rediriger
   *    vers le home authentifié (via `fetchAuthenticatedHomePath` +
   *    `router.replace`). Refuser le rattachement n'annule PAS la
   *    session.
   */
  onOpenChange: (open: boolean) => void;

  /**
   * Callback de confirmation — déclenché quand l'utilisateur clique
   * sur `Rejoindre`.
   *
   * ⚠️ **Contrat du parent** — DOIT lancer l'appel
   *    `joinOrganization.mutateAsync()`, gérer `isJoining` et
   *    `joinError`. Le dialog NE fait PAS l'appel lui-même.
   */
  onConfirm: () => void | Promise<void>;

  /**
   * `true` pendant l'appel `joinOrganization` côté parent.
   *
   * ⚠️ **Effets visuels** :
   *    - tous les boutons `disabled` ;
   *    - bouton confirmer affiche un spinner à la place de l'icône ;
   *    - la fermeture (Échap / overlay) est bloquée par le parent.
   */
  isJoining: boolean;

  /**
   * Erreur de rattachement à afficher sous le consentement, ou `null`
   * s'il n'y a pas d'erreur. Les `ApiError` conservent le détail métier
   * traduit par le backend ; les erreurs non API restent localisées par
   * le parent avant leur transmission.
   */
  joinError: FormAlertValue;

  /**
   * Thème dérivé de l'organisation, calculé par le parent via
   * `useOrganizationTheme(organization?.theme)`.
   *
   * ⚠️ **Override complet** — quand `isCustom: true`, le dialog pose
   *    `style={theme.style}` sur `DialogContent`. Tous les tokens CSS
   *    (`--primary`, `--background`, `--radius-*`, `fontFamily`)
   *    cascadent dans le sous-arbre.
   *
   * ⚠️ **Quand `isCustom: false`** — aucun style inline n'est posé,
   *    le thème GUC par défaut joue. Le dialog reste visuellement
   *    cohérent avec le reste de l'app.
   */
  organizationTheme: DerivedOrganizationTheme;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Calcule les initiales de l'utilisateur (2 lettres max) pour
 * l'avatar fallback.
 *
 * ⚠️ **Cas couverts** :
 *    - `"Amadou Koné"` → `"AK"` (2 mots, 2 initiales) ;
 *    - `"Amadou"` → `"A"` (1 mot, 1 initiale) ;
 *    - `"  "` ou `null` → `"U"` (fallback neutre).
 *
 * ⚠️ **Locale-agnostique** — `toUpperCase()` sans locale. Pour
 *    l'arabe ou les scripts non-Latin, l'initiale restera cohérente
 *    (premier codepoint). Pas de problème de rendu.
 *
 * @internal
 */
function computeInitials(fullName: string | null | undefined): string {
  if (!fullName) return 'U';
  const parts = fullName.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  const initials = parts.map((part) => part[0]?.toUpperCase() ?? '').join('');
  return initials || 'U';
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Dialog de confirmation d'accès au portail d'une organisation.
 *
 * @example Intégration dans `<LoginFlow>`
 *   ```tsx
 *   <OrganizationPortalOnboardingDialog
 *     onboarding={onboarding}
 *     onOpenChange={handleCloseOnboarding}
 *     onConfirm={handleJoinOrganization}
 *     isJoining={joinOrganization.isPending}
 *     joinError={joinError}
 *     organizationTheme={organizationTheme}
 *   />
 *   ```
 */
export function OrganizationPortalOnboardingDialog({
  onboarding,
  onOpenChange,
  onConfirm,
  isJoining,
  joinError,
  organizationTheme,
}: OrganizationPortalOnboardingDialogProps) {
  const t = useTranslations('auth.login.organizationAccess');

  return (
    <Dialog
      open={onboarding !== null}
      onOpenChange={(open) => {
        // ⚠️ Bloque la fermeture pendant pending (Échap, overlay).
        //    Le bouton "Plus tard" est déjà disabled côté JSX, mais
        //    ce garde-fou couvre aussi Échap et clic extérieur.
        if (!open && isJoining) return;
        onOpenChange(open);
      }}
    >
      {onboarding ? (
        <DialogContent
          showCloseButton={false}
          className={cn(
            organizationTheme.isCustom && 'organization-theme',
            // ── Cadre ──────────────────────────────────────────────
            'border-border bg-popover text-popover-foreground',
            'max-h-[min(90dvh,50rem)] w-[calc(100%-1rem)] gap-0 overflow-hidden rounded-sm p-0 shadow-2xl',
            'sm:max-w-2xl',
            // ── Grille verticale : header / scroll / footer ────────
            'grid grid-rows-[auto_minmax(0,1fr)_auto]',
          )}
          style={organizationTheme.isCustom ? organizationTheme.style : undefined}
        >
          {/* ═══════════════════════════════════════════════════════════
           *  HERO — accent bar + logo + titre
           * ═══════════════════════════════════════════════════════════ */}
          <div className="border-border relative shrink-0 border-b">
            {/* Accent bar — gradient primary subtil en haut */}
            <div
              aria-hidden="true"
              className="from-primary/60 via-primary/30 to-primary/0 bg-linear-to-r h-1 w-full"
            />

            <DialogHeader className="space-y-3 px-6 pb-5 pt-6 text-left sm:px-8 sm:pb-6 sm:pt-7">
              <div className="flex items-start gap-4">
                {/* Org logo — rounded square, fallback icône fourni par OrganizationAuthLogo */}
                <div className="bg-primary/8 ring-primary/15 flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl ring-1 sm:size-16">
                  <OrganizationAuthLogo
                    src={onboarding.organization.logoUrl}
                    className="size-full"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-primary text-[10px] font-semibold uppercase tracking-[0.16em]">
                    {t('portalLabel')}
                  </p>
                  <DialogTitle className="font-heading text-lg font-semibold leading-tight tracking-tight sm:text-xl">
                    {t('title', { organization: onboarding.organization.displayName })}
                  </DialogTitle>
                </div>
              </div>

              <DialogDescription className="text-sm leading-relaxed">
                {t('description', { organization: onboarding.organization.displayName })}
              </DialogDescription>
            </DialogHeader>
          </div>

          {/* ═══════════════════════════════════════════════════════════
           *  BODY — identité, bénéfices, consentement, erreur
           * ═══════════════════════════════════════════════════════════ */}
          <div className="min-h-0 overflow-y-auto px-6 py-6 sm:px-8 sm:py-7">
            <div className="space-y-6">
              {/* ── Votre compte ──────────────────────────────────── */}
              <section aria-labelledby="onboarding-account-label" className="space-y-2.5">
                <h3
                  id="onboarding-account-label"
                  className="text-muted-foreground text-[10px] font-semibold uppercase tracking-[0.14em]"
                >
                  {t('accountSectionLabel')}
                </h3>

                <div className="border-border border-l-3 bg-card/40 flex items-center gap-3 rounded-none p-3.5">
                  <Avatar size="default" className="size-11 shrink-0">
                    <AvatarFallback className="bg-secondary text-secondary-foreground text-sm font-semibold">
                      {computeInitials(onboarding.user.fullName)}
                    </AvatarFallback>
                  </Avatar>

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-foreground truncate text-sm font-semibold">
                      {onboarding.user.fullName}
                    </p>
                    {onboarding.user.email ? (
                      <p className="text-muted-foreground truncate text-xs">
                        {onboarding.user.email}
                      </p>
                    ) : null}
                    {onboarding.user.phoneE164 ? (
                      <p className="text-muted-foreground truncate text-xs tabular-nums">
                        {onboarding.user.phoneE164}
                      </p>
                    ) : null}
                  </div>
                </div>
              </section>

              {/* ── Ce qui va se passer ───────────────────────────── */}
              <section aria-labelledby="onboarding-benefits-label" className="space-y-2.5">
                <h3
                  id="onboarding-benefits-label"
                  className="text-muted-foreground text-[10px] font-semibold uppercase tracking-[0.14em]"
                >
                  {t('benefitsSectionLabel')}
                </h3>

                <ul className="space-y-2">
                  {BENEFIT_KEYS.map((key) => (
                    <li
                      key={key}
                      className="text-foreground/90 flex items-start gap-2.5 text-sm leading-relaxed"
                    >
                      <HugeiconsIcon
                        icon={CheckmarkCircle02Icon}
                        className="text-primary mt-0.5 size-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{t(key, { organization: onboarding.organization.displayName })}</span>
                    </li>
                  ))}
                </ul>
              </section>

              {/* ── Consentement ──────────────────────────────────── */}
              <p className="border-border/60 border-l-3 bg-muted/40 text-muted-foreground rounded-none px-3.5 py-3 text-xs leading-relaxed">
                {t('consent', { organization: onboarding.organization.displayName })}
              </p>

              {/* ── Erreur de rattachement ───────────────────────── */}
              <FormAlert alert={joinError} />
            </div>
          </div>

          {/* ═══════════════════════════════════════════════════════════
           *  FOOTER — annuler / rejoindre
           * ═══════════════════════════════════════════════════════════ */}
          <DialogFooter className="border-border bg-muted/20 shrink-0 flex-row justify-end gap-2 border-t px-6 py-4 sm:px-8">
            <Button
              type="button"
              variant="outline"
              className="h-10 px-4"
              disabled={isJoining}
              onClick={() => onOpenChange(false)}
            >
              {t('notNow')}
            </Button>

            <Button
              type="button"
              className="h-10 px-5"
              disabled={isJoining}
              aria-busy={isJoining}
              onClick={() => void onConfirm()}
            >
              {isJoining ? (
                <span
                  aria-hidden="true"
                  className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent"
                />
              ) : (
                <HugeiconsIcon icon={ArrowRight01Icon} className="size-4" aria-hidden="true" />
              )}
              {isJoining ? t('joining') : t('join')}
            </Button>
          </DialogFooter>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}

OrganizationPortalOnboardingDialog.displayName = 'OrganizationPortalOnboardingDialog';
