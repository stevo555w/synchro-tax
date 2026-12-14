/**
 * Rôle : **Boutons OAuth login/register — présentation pure**. 3
 * providers (Google, Facebook, Apple) empilés en **colonne**, avec
 * un séparateur « ou continuer avec » au-dessus. Icônes chargées
 * depuis **devicon CDN** (aucun asset local à versionner).
 *
 * **Composant purement présentationnel** — n'ouvre PAS la popup
 * OAuth, ne gère PAS de state, ne fait AUCUNE mutation. Le caller
 * (via `<OAuthFlow>`) passe une callback `onProviderClick` qui
 * déclenche la navigation browser (`window.location.href = …`).
 *
 * **3 providers — ordre stable** `[google, facebook, apple]` :
 *
 *   1. **Google** — Google Identity Platform (OIDC) — icône
 *      `google-original.svg` (multicolore).
 *   2. **Facebook** — Meta / Facebook Login (OAuth 2.0) — icône
 *      `facebook-original.svg` (bleu officiel).
 *   3. **Apple** — Apple Sign In (OIDC) — icône `apple-original.svg`
 *      (noir — `dark:invert` pour lisibilité en dark mode).
 *
 * ⚠️ **Devicon CDN — pas d'assets locaux** — les icônes sont
 *    chargées via `https://cdn.jsdelivr.net/gh/devicons/devicon/...`
 *    (cache CDN jsDelivr, ~1-2 KB par SVG). Ne PAS héberger ces SVG
 *    dans `/public` — la CDN est plus rapide ET reste à jour avec
 *    les chartes graphiques officielles.
 *
 * ⚠️ **`rounded-md` uniformisé** — décision design : tous les
 *    boutons OAuth utilisent `h-12 rounded-md` (cohérent avec les
 *    inputs et le CTA submit des forms auth). Pas de `rounded-full`.
 *
 * ⚠️ **Layout responsive — colonne sur mobile, row sur desktop** :
 *      - **`< sm`** (mobile) → `flex-col` + label LONG
 *        (« Continuer avec Google ») + `justify-start`. Le label long
 *        ne rentre pas dans un bouton étroit, donc colonne pleine
 *        largeur = lisibilité maximale.
 *      - **`sm+`** (desktop) → `flex-row` + label COURT (« Google »)
 *        + `justify-center` + `flex-1`. Les 3 boutons se partagent
 *        la largeur en 3 colonnes égales (moins les `gap-2`).
 *
 *    Le swap de label est **CSS-only** (`sm:hidden` / `hidden sm:inline`)
 *    — pas de `useMediaQuery`, pas de flash SSR. Les deux `<span>`
 *    sont rendus côté serveur ; un seul est visible selon le breakpoint.
 *
 * ⚠️ **`Separator` — masqué par `bg-card`** — le séparateur
 *    horizontal est un `<Separator />` shadcn avec un `<span>`
 *    centré (`bg-card`) qui MASQUE la ligne derrière le texte
 *    « ou continuer avec ». Le caller doit être dans un contexte
 *    `bg-card` (card classique) sinon override via
 *    `separatorClassName`.
 *
 * ⚠️ **`pendingProvider` — indicateur granular** — pendant qu'un
 *    provider OAuth est en cours, SEUL son bouton affiche un
 *    spinner et se désactive. Les 2 autres restent cliquables
 *    (l'utilisateur peut annuler et essayer un autre provider).
 *    Plus flexible qu'un `isPending` global qui gèlerait tout.
 *
 * ⚠️ **Icônes `aria-hidden="true"`** — les SVG devicon sont
 *    décoratifs (le label texte « Continuer avec X » suffit aux
 *    lecteurs d'écran). L'image porte `alt=""` +
 *    `aria-hidden="true"` — ne PAS dupliquer l'information.
 *
 * Dépend de :
 *   - `@workspace/ui/components/button` (`Button`)
 *   - `@workspace/ui/components/badge` (`Badge`)
 *   - `@workspace/ui/components/separator` (`Separator`)
 *   - `@hugeicons/core-free-icons` (`Loading03Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `next-intl` (`useTranslations`)
 *   - `@workspace/contracts` (`OAuthIdentityResponseProvider`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/auth/flows/oauth-flow.tsx`
 *   - `app/[locale]/(auth)/login/page.tsx` (via OAuthFlow)
 *   - `app/[locale]/(auth)/login/[slug]/page.tsx` (via OAuthFlow)
 *   - `app/[locale]/(auth)/register/page.tsx` (via OAuthFlow)
 *   - `app/[locale]/(auth)/register/[slug]/page.tsx` (via OAuthFlow)
 *
 * Migrations d'origine :
 *   - `0002_identity` (`oauth_identities` — Google, Facebook, Apple)
 */

'use client';

import { useTranslations } from 'next-intl';

import type { OAuthIdentityResponseProvider } from '@workspace/contracts';

import { Loading03Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { Button } from '@workspace/ui/components/button';
import { Badge } from '@workspace/ui/components/badge';
import { Separator } from '@workspace/ui/components/separator';
import { cn } from '@workspace/ui/lib/utils';
import { OAuthProviderIcon, OAUTH_PROVIDER_ORDER } from './provider-icons';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Alias pour `OAuthIdentityResponseProvider` (contrat OpenAPI).
 *
 * ⚠️ **Ensemble strict** — `'google' | 'facebook' | 'apple'`. Un
 *    nouveau provider doit être ajouté côté backend (`OAUTH_PROVIDERS`
 *    dans `auth.dto.ts`) + régénéré via `pnpm contracts:all` pour
 *    apparaître dans ce type.
 */
type OAuthProvider = OAuthIdentityResponseProvider;

/**
 * Props du `<OAuthButtons>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut** — ce composant est
 *    utilisé dans plusieurs contexts (login, register, link). Chaque
 *    prop doit être auto-documentée pour que le caller sache
 *    exactement quoi passer.
 */
export interface OAuthButtonsProps {
  /**
   * Callback déclenché au clic sur un provider. Reçoit l'identifiant
   * typé `OAuthProvider`.
   *
   * ⚠️ **Responsabilité du caller** — le composant n'ouvre PAS la
   *    navigation OAuth. Le caller passe typiquement :
   *    `(provider) => signIn(provider)` (via `useOAuthSignIn`) qui
   *    fait `window.location.href = oauthApi.authorizeUrl(provider)`.
   *
   * ⚠️ **`undefined` autorisé** — le bouton reste cliquable mais ne
   *    fait rien. Cas utilisé en Storybook / preview.
   */
  onProviderClick?: (provider: OAuthProvider) => void;

  /**
   * Désactive TOUS les boutons indépendamment du `pendingProvider`.
   *
   * ⚠️ **Cas d'usage** — formulaire email/phone en cours de
   *    soumission (évite la fuite vers OAuth pendant une mutation
   *    en cours). `disabled=true` grise les 3 boutons + désactive
   *    `onProviderClick`.
   */
  disabled?: boolean;

  /**
   * Provider actuellement en cours (navigation OAuth déclenchée).
   * SEUL ce bouton affiche un spinner et se désactive.
   *
   * ⚠️ **`undefined` — aucun pending** — les 3 boutons sont actifs
   *    et cliquables.
   *
   * ⚠️ **Priorité sur `disabled`** — si `disabled=true` ET
   *    `pendingProvider` fourni, les 3 sont désactivés ET seul le
   *    pending affiche un spinner.
   */
  pendingProvider?: OAuthProvider;

  /** Provider précédemment utilisé sur cet appareil. */
  lastUsedProvider?: OAuthProvider;

  /**
   * Classe CSS additionnelle sur le conteneur racine (`space-y-4`).
   * Utile pour ajuster le margin-top en fonction du contexte.
   */
  className?: string;

  /**
   * Classe CSS additionnelle sur le `<span>` « ou continuer avec »
   * qui masque le séparateur. Override `bg-card` si le composant
   * est rendu dans un contexte `bg-background` (card transparente).
   */
  separatorClassName?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Boutons OAuth — colonne de 3 providers + séparateur.
 *
 * @example Login standard
 *   ```tsx
 *   <OAuthButtons onProviderClick={(provider) => signIn(provider)} />
 *   ```
 *
 * @example Avec pending sur Google
 *   ```tsx
 *   <OAuthButtons pendingProvider="google" onProviderClick={handleOAuth} />
 *   ```
 *
 * @example En mode disabled global (form en cours)
 *   ```tsx
 *   <OAuthButtons disabled={login.isPending} onProviderClick={handleOAuth} />
 *   ```
 */
export function OAuthButtons({
  onProviderClick,
  disabled = false,
  pendingProvider,
  lastUsedProvider,
  className,
  separatorClassName,
}: OAuthButtonsProps) {
  const t = useTranslations('auth.oauth');

  return (
    <div className={cn('space-y-4', className)}>
      {/* Séparateur — « ou continuer avec » (masqué par bg-card) */}
      <div className="relative">
        <Separator className="bg-border" />
        <span
          className={cn(
            'bg-background text-muted-foreground absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-2 text-[11px] font-medium uppercase tracking-wider',
            separatorClassName,
          )}
        >
          {t('orContinue')}
        </span>
      </div>

      {/* Providers — colonne, bouton pleine largeur par provider */}
      <div className="flex flex-col gap-2 sm:flex-row">
        {OAUTH_PROVIDER_ORDER.map((provider) => {
          const isPending = pendingProvider === provider;
          const isDisabled = disabled || isPending;
          const wasLastUsed = lastUsedProvider === provider;

          return (
            <div key={provider} className="relative w-full sm:min-w-0 sm:flex-1">
              <Button
                type="button"
                variant="outline"
                onClick={() => onProviderClick?.(provider)}
                disabled={isDisabled}
                aria-busy={isPending}
                className={cn(
                  'border-border bg-background hover:bg-muted/50 h-12 w-full justify-start gap-3 rounded-md px-4 text-sm font-medium transition-colors',
                  'sm:justify-center',
                  'focus-visible:border-ring focus-visible:ring-ring/20 focus-visible:ring-2',
                )}
              >
                {isPending ? (
                  <HugeiconsIcon
                    icon={Loading03Icon}
                    className="text-muted-foreground size-5 shrink-0 motion-safe:animate-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <OAuthProviderIcon provider={provider} />
                )}
                <span className="sm:hidden">{t(`providersLong.${provider}`)}</span>
                {/* Desktop (sm+) : label court */}
                <span className="hidden truncate sm:inline">{t(`providers.${provider}`)}</span>
              </Button>
              {wasLastUsed && (
                <Badge variant="secondary" className="absolute -top-2 right-2 z-10">
                  {t('lastUsed')}
                </Badge>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

OAuthButtons.displayName = 'OAuthButtons';
