/**
 * Rôle : **État de transition de formulaire** — affiché lorsqu'une
 * mutation a réussi et que le flow attend une navigation
 * (`router.push` / `router.replace`) déclenchée par `onSuccess`.
 *
 * **Contexte d'utilisation** — le composant REMPLACE le contenu du
 * form (pas une bannière au-dessus). Cas typiques :
 *
 *   - **Login** — lors du transfert vers MFA ou activation de compte.
 *     La confirmation d'une connexion réussie utilise
 *     `<AuthSuccessTimeline>`.
 *   - **Register** — après `onSuccess`, en attendant la redirection
 *     vers `/verify?email=…`.
 *   - **Logout** — pendant la mutation, avant le `router.push('/login')`.
 *   - **MFA** — lors d'une redirection vers la connexion après un
 *     challenge invalide. La confirmation MFA réussie utilise
 *     `<AuthSuccessTimeline>`.
 *   - **Cancel-contact-change** — pendant l'annulation (état `pending`).
 *   - **Verify-link / reset-link** — pendant la consommation du token
 *     au mount (avant le redirect).
 *
 * **Design — 3 couches d'animation fluides** :
 *
 *   1. **Entry/exit** — `motion.div` wrapper (`opacity 0→1` +
 *      `y 8→0` en 0.3s easeOut). Le caller peut envelopper dans
 *      `<AnimatePresence>` pour obtenir l'exit animée. Cohérent
 *      avec le pattern utilisé dans `FormAlert` et les bannières
 *      de tous les forms (login, register, etc.).
 *
 *   2. **Spinner pulsation** — `<Spinner>` (cercle `animate-spin`)
 *      wrappé dans un `motion.div` qui pulse subtilement
 *      (`scale [1, 1.06, 1]` en 2s easeInOut, infini). Effet
 *      « respiration » qui rend l'attente moins statique.
 *
 *   3. **Shimmer text** — le `<p>` label porte la classe `shimmer`
 *      (CSS défini dans `globals.css`) : une bande lumineuse balaye
 *      le texte en continu (2s linéaire). La couleur de base reste
 *      `muted-foreground` (lisible), le highlight passe à
 *      `foreground`. Effet « live » sans distraire.
 *
 *   4. **Progressive dots** — 3 points animés sous le texte
 *      (stagger 200ms, `opacity [0.3, 1, 0.3]` + `scale [0.8, 1, 0.8]`
 *      en 1.4s easeInOut). Renforce le sentiment de « traitement en
 *      cours » sans surcharger visuellement.
 *
 * **Layout** — 2 variants :
 *
 *   - **`default`** (défaut) — empilé verticalement (spinner + label
 *     + dots), centré dans une zone `min-h-40` (= hauteur d'un form
 *     court, évite le saut visuel). Utilisé pour un flow d'auth qui
 *     remplace tout le formulaire.
 *   - **`compact`** — horizontal (spinner + label côte à côte),
 *     hauteur naturelle (`py-4`). Utilisé pour un état transitoire
 *     dans une section existante (sans remplacer tout le contenu).
 *
 * ⚠️ **`aria-label` sur le Spinner + `aria-hidden` sur le texte** —
 *    le lecteur d'écran annonce « Chargement… [label] » UNE SEULE
 *    fois via le spinner. Le texte visible reste `aria-hidden`
 *    pour éviter la double annonce. Pattern standard (spinner avec
 *    `role="status"` + `aria-live="polite"` implicite).
 *
 * ⚠️ **`prefers-reduced-motion`** — les 3 animations respectent la
 *    préférence système :
 *      - le `motion.div` de pulsation est désactivé automatiquement
 *        par framer-motion SI un `<MotionConfig reducedMotion="user">`
 *        est configuré au root (à vérifier côté `providers/`) ;
 *      - le `shimmer` CSS est désactivé via la media query dans
 *        `globals.css` ;
 *      - le `Spinner` respecte `motion-safe:animate-spin` (déjà en
 *        place) ;
 *      - les dots : à wrapper dans `<MotionConfig reducedMotion>`
 *        si la préférence utilisateur doit les couper aussi.
 *
 * ⚠️ **`exit` — caller responsible** — le composant porte un `exit`
 *    (`opacity 0, y -8`), mais il ne l'anime QUE si le caller
 *    l'enveloppe dans `<AnimatePresence>`. Sans wrapper, le composant
 *    unmount instantanément (comportement standard React). Les
 *    flows qui utilisent ce composant le font dans un contexte où
 *    le redirect est immédiat — l'exit animée n'est donc PAS
 *    critique. Mais elle est disponible pour les cas où l'attente
 *    est longue (network slow, BFF).
 *
 * ⚠️ **`subtitle` optionnel** — utile pour un hint secondaire
 *    (« Préparation de votre session… », « Chargement de vos
 *    organisations… »). N'est PAS shimmeré (texte muted statique)
 *    pour ne pas surcharger visuellement — le focus reste sur le
 *    label principal.
 *
 * Dépend de :
 *   - `framer-motion` (`motion` — entry/exit + pulsation + dots)
 *   - `@/components/common/loading` (`Spinner`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `features/auth/flows/login-flow.tsx` (pendant les transferts MFA/activation)
 *   - `features/auth/flows/register-flow.tsx` (pendant le redirect verify)
 *   - `components/auth/logout-confirm.tsx` (pendant logout.isPending)
 *   - `features/auth/flows/mfa-challenge-flow.tsx` (redirection après erreur MFA)
 *   - `features/auth/flows/cancel-contact-change-flow.tsx`
 *     (pendant `cancel.isPending`)
 *   - `features/auth/flows/verify-link-flow.tsx` (pending token)
 *   - `features/auth/flows/password-reset-link-flow.tsx` (pending token)
 *   - `features/auth/flows/verify-contact-change-flow.tsx` (pending token)
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { motion } from 'framer-motion';

import { Spinner } from '@/components/common/loading';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variantes de layout.
 *
 *   - `'default'` — empilé verticalement, centré, `min-h-40` (remplace
 *     un form complet) ;
 *   - `'compact'` — horizontal, hauteur naturelle (section transitoire
 *     dans un form existant).
 */
export type FormTransitionStatusVariant = 'default' | 'compact';

/**
 * Props du `<FormTransitionStatus>`.
 *
 * ⚠️ **JSDoc obligatoire sur chaque attribut**.
 */
export interface FormTransitionStatusProps {
  /**
   * Message principal (label) — DÉJÀ TRADUIT par le caller.
   * Porte l'animation `shimmer` et le `aria-label` du Spinner.
   *
   * ⚠️ **Concis** — 1 ligne, pas de ponctuation finale inutile
   *    (« Vérification… », « Préparation… », « Annulation… »).
   *    Un message trop long casserait le shimmer visuellement.
   */
  label: string;

  /**
   * Message secondaire optionnel — affiché SOUS le label, sans
   * shimmer (texte muted statique). Utile pour un hint contextuel
   * (« Nous préparons votre tableau de bord… »).
   *
   * ⚠️ **`undefined` = pas de subtitle** — le bloc n'est pas rendu.
   */
  subtitle?: string;

  /**
   * Variante de layout (défaut `'default'`).
   *
   * ⚠️ **`'compact'`** — utilisé quand le composant s'insère dans un
   *    contexte existant (ex. bouton pending, badge inline). Spinner
   *    `md` + label `text-sm` sur une seule ligne.
   */
  variant?: FormTransitionStatusVariant;

  /**
   * Classe CSS additionnelle sur le wrapper `motion.div` racine.
   * Utile pour ajuster le padding ou centrer dans un conteneur
   * spécifique.
   */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * État de transition fluide — spinner pulsé + shimmer text + dots
 * progressifs.
 *
 * @example Transfert vers MFA
 *   ```tsx
 *   <FormTransitionStatus label="La double authentification est requise…" />
 *   ```
 *
 * @example Logout (dans un dialog)
 *   ```tsx
 *   {logout.isPending && (
 *     <FormTransitionStatus
 *       label="Déconnexion…"
 *       variant="compact"
 *     />
 *   )}
 *   ```
 *
 * @example Verify link (consommation du token)
 *   ```tsx
 *   <FormTransitionStatus
 *     label="Vérification en cours…"
 *     subtitle="Cela prendra quelques secondes."
 *   />
 *   ```
 */
export function FormTransitionStatus({
  label,
  subtitle,
  variant = 'default',
  className,
}: FormTransitionStatusProps) {
  const isCompact = variant === 'compact';

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className={cn(
        isCompact
          ? 'flex items-center gap-3 py-4'
          : 'flex min-h-40 flex-col items-center justify-center gap-5 py-12 text-center',
        className,
      )}
    >
      {/* ══════════════════════════════════════════════════════════════
       *  1. SPINNER — pulsation subtile « respiration »
       *
       *  ⚠️ `scale [1, 1.06, 1]` sur 2s — imperceptible seul, mais
       *     combiné au `animate-spin` du SVG interne et au shimmer
       *     du texte, donne une impression d'alive-ness fluide.
       *     En `prefers-reduced-motion`, framer-motion coupera
       *     l'anim SI `<MotionConfig reducedMotion="user">` est
       *     configuré (recommandé).
       * ══════════════════════════════════════════════════════════════ */}
      <motion.div
        animate={{ scale: [1, 1.06, 1] }}
        transition={{
          duration: 2,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="shrink-0"
      >
        <Spinner size={isCompact ? 'md' : 'lg'} ariaLabel={label} />
      </motion.div>

      {/* ══════════════════════════════════════════════════════════════
       *  2. LABEL + SUBTITLE — shimmer sur le label
       *
       *  ⚠️ `shimmer` = bande lumineuse qui balaye en continu.
       *    La couleur de base reste muted (lisible), le highlight
       *    passe par foreground (contraste optimal). Voir
       *    `globals.css` pour l'implémentation CSS complète.
       *
       *  ⚠️ `aria-hidden="true"` — le `aria-label` du Spinner
       *    annonce déjà le label. Doubler l'annonce via le texte
       *    visible est du bruit pour les lecteurs d'écran.
       * ══════════════════════════════════════════════════════════════ */}
      <div className={cn(isCompact ? 'flex min-w-0 flex-col gap-0.5' : 'flex flex-col gap-1.5')}>
        <p
          className={cn('shimmer font-medium', isCompact ? 'truncate text-sm' : 'text-sm')}
          aria-hidden="true"
        >
          {label}
        </p>
        {subtitle && (
          <p
            className={cn('text-muted-foreground text-xs', isCompact ? 'truncate' : 'max-w-sm')}
            aria-hidden="true"
          >
            {subtitle}
          </p>
        )}
      </div>

      {/* ══════════════════════════════════════════════════════════════
       *  3. PROGRESSIVE DOTS — 3 points pulsés en cascade
       *
       *  ⚠️ Uniquement en variant `default` — en `compact`, les
       *     dots seraient du bruit (état transitoire court).
       *
       *  ⚠️ Cascade (`delay i * 0.2s`) — effet de vague continue
       *     qui renforce le sentiment de « traitement ». Duration
       *     1.4s + stagger 0.2s = cycle complet en 2s (aligné avec
       *     le shimmer).
       * ══════════════════════════════════════════════════════════════ */}
      {!isCompact && (
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <motion.span
              key={i}
              className="bg-muted-foreground/50 size-1.5 rounded-full"
              animate={{
                opacity: [0.3, 1, 0.3],
                scale: [0.8, 1, 0.8],
              }}
              transition={{
                duration: 1.4,
                repeat: Infinity,
                delay: i * 0.2,
                ease: 'easeInOut',
              }}
            />
          ))}
        </div>
      )}
    </motion.div>
  );
}

FormTransitionStatus.displayName = 'FormTransitionStatus';
