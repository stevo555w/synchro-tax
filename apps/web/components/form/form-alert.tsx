/**
 * Rôle : **Bannière d'alerte de formulaire (niveau form)** — rend un
 * bloc `role="alert"` avec icône, titre, description optionnelle,
 * liste d'erreurs de validation (uniquement si `variant='error'`),
 * bouton fermer animé, et auto-dismiss optionnel (désactivé par
 * défaut). Supporte **4 variantes sémantiques** :
 *
 *   - **`error`** (défaut) — erreur bloquante (401 invalid credentials,
 *     409 email_taken, 422 validation, network KO…). Icône
 *     `AlertCircleIcon`, tokens `destructive`.
 *   - **`success`** — action réussie (compte créé, mot de passe
 *     changé, email vérifié…). Icône `CheckmarkCircle02Icon`,
 *     palette `emerald`.
 *   - **`info`** — information neutre (email envoyé, code expiré,
 *     nouvelle version disponible…). Icône `InformationCircleIcon`,
 *     palette `sky`.
 *   - **`warning`** — avertissement non bloquant (session bientôt
 *     expirée, champ optionnel non renseigné, code bientôt expiré…).
 *     Icône `AlertDiamondIcon`, palette `amber`.
 *
 * **3 shapes d'input acceptées** pour la prop `alert` — le composant
 * est flexible :
 *      - **`string`** — message simple (déjà traduit par le caller) ;
 *      - **`ApiError`** — issue d'un appel API (`toApiError(err)`).
 *        Les titres HTTP génériques sont remplacés par leurs
 *        traductions ; les erreurs métier conservent
 *        `problem.title` et `problem.detail`. Les `fieldErrors` sont
 *        rendus UNIQUEMENT avec `variant='error'` (une liste
 *        d'erreurs de champ n'a pas de sens pour un succès/info).
 *      - **`{ title, description? }`** — objet explicite pour
 *        contrôle total du texte.
 *
 * ⚠️ **Auto-dismiss DÉSACTIVÉ par défaut** — l'alerte reste visible
 *    jusqu'à ce que l'utilisateur la ferme manuellement (bouton X)
 *    OU qu'une nouvelle alerte la remplace OU que le composant soit
 *    démonté (navigation).
 *
 *    **Raison** — l'ancien défaut (5 s) disparaissait trop vite sur
 *    les forms longs avec `fieldErrors` (l'utilisateur n'avait pas
 *    le temps de lire toutes les lignes). Résultat : bugs de
 *    compréhension, resoumissions ratées.
 *
 *    **Comportement** :
 *      - `onDismiss` absent → pas de bouton X, pas de timer
 *        (composant purement affichage) ;
 *      - `onDismiss` fourni + `autoDismissMs` omis → timer DÉSACTIVÉ
 *        (= 0), bouton X affiché, l'utilisateur ferme manuellement ;
 *      - `onDismiss` fourni + `autoDismissMs > 0` → timer armé sur
 *        `autoDismissMs` (valeur suggérée : `8000` = 8 s pour une
 *        lecture confortable) ;
 *      - `autoDismissMs <= 0` → timer désactivé explicitement.
 *
 * ⚠️ **`onDismiss` — fermeture animée** — si fourni, un bouton `X`
 *    (`Cancel01Icon`) apparaît en haut à droite, aux couleurs de la
 *    variante courante. Le caller remet `alert` à `null`. Avec
 *    `<AnimatePresence>`, l'appel `setAlert(null)` (manuel OU via
 *    auto-dismiss si activé) déclenche l'animation **exit**
 *    (fade out + léger déplacement), puis unmount.
 *
 * ⚠️ **`<AnimatePresence>` — RECOMMANDÉ côté caller** — sans
 *    wrapper, le composant reste **pleinement fonctionnel**
 *    (affichage + auto-dismiss si activé + bouton fermer), seul
 *    l'effet de disparition animée est perdu (le DOM retire le nœud
 *    instantanément). Pas de casse.
 *
 * ⚠️ **Null-safe** — `alert={null}` ou `alert={undefined}` ne rend
 *    RIEN (retourne `null`). Le caller peut faire
 *    `{<FormAlert alert={alert} />}` sans guard conditionnel — le
 *    composant s'auto-masque. Avec `<AnimatePresence>`, le `null`
 *    déclenche aussi l'exit animation du nœud précédent.
 *
 * ⚠️ **`alertSignature` — narrowing TS** — les `useEffect` ne
 *    référencent QUE `alertSignature` (primitive stable : concat
 *    de `title`, `description`, `fieldErrors`, `variant`). Accéder
 *    à `normalized.title` dans un dep array est **impossible** :
 *    TypeScript perd la narrowing (le `if (!normalized) return`
 *    dans le corps de l'effet ne s'applique pas au tableau de
 *    deps évalué AVANT l'exécution de l'effet). D'où le pattern
 *    `const alertSignature = normalized ? … : null` + dep sur
 *    `alertSignature`.
 *
 * ⚠️ **`variant` inclus dans `alertSignature`** — un changement de
 *    variante (ex. `info` → `error`) déclenchera à nouveau le
 *    focus + scroll + ring. C'est intentionnel : une nouvelle
 *    alerte de sémantique différente doit attirer l'attention.
 *
 * ⚠️ **Focus + scroll + ring temporaire** — à chaque nouvelle
 *    `alertSignature`, le bloc reçoit le focus (`preventScroll:
 *    true`) puis le conteneur scrollable le plus proche est amené
 *    immédiatement à l'alerte. Un ring coloré (destructive /
 *    emerald / sky / amber) pulse puis disparaît pour attirer
 *    l'attention. Utile pour les forms longs où l'alerte peut
 *    apparaître hors viewport. Effet lié à `alertSignature`
 *    uniquement — pas de scroll si l'alerte est identique
 *    (re-render sans changement).
 *
 * ⚠️ **Layout `items-start`** — l'icône, le contenu et le bouton X
 *    sont alignés en HAUT, pas centrés verticalement. Raison :
 *    quand l'alerte contient une description et une liste de
 *    `fieldErrors` (5-10 lignes), un alignement centré ferait
 *    flotter l'icône au milieu du bloc (visuellement bizarre). En
 *    `items-start`, l'icône et le bouton restent collés à la
 *    PREMIÈRE ligne de texte — lecture naturelle.
 *
 *    Conséquence : sur une alerte d'une seule ligne (min-h-12 =
 *    48px), il y a du vide en dessous (~18px). Acceptable — le
 *    bloc reste compact et l'alerte est immédiatement lisible en
 *    haut du form.
 *
 * ⚠️ **Design — aligné sur `email-input` / `phone-input`** :
 *      - **`rounded-md`** (même radius que les inputs) ;
 *      - **`min-h-12`** (même hauteur minimum que les inputs, mais
 *        **S'ÉTEND** si `description` / `fieldErrors` fournis) ;
 *      - **tokens par variante** (cf. `VARIANT_STYLES` ci-dessous) —
 *        `destructive` pour error, `emerald` pour success, `sky`
 *        pour info, `amber` pour warning. Pas de `red-50` /
 *        `red-200` hardcodés ;
 *      - **`shadow-xs`** (même ombre subtile que les inputs) ;
 *      - **`px-3 py-2.5`** (padding naturel, pas de `h-12` fixe).
 *
 * ⚠️ **`role="alert"`** — annoncé immédiatement par les lecteurs
 *    d'écran (`aria-live="assertive"` implicite). Ne PAS l'omettre.
 *    Le bouton dismiss a son propre `aria-label="Fermer l'alerte"`.
 *
 * ⚠️ **Détection ApiError** — discriminant `'problem' in alert`
 *    (fiable). Un `{ title, description? }` explicite n'a pas de
 *    `problem`. L'ordre de vérification évite les faux positifs.
 *
 * ⚠️ **`fieldErrors` rendus UNIQUEMENT si `variant='error'`** —
 *    une liste d'erreurs de champ n'a de sens que dans un contexte
 *    d'erreur. Si un caller passe un `ApiError` avec `fieldErrors`
 *    et `variant='info'`, la liste est ignorée (seuls title +
 *    description sont rendus). Évite un rendu incohérent.
 *
 * ⚠️ **Distinct de `FormField.error`** — `FormField.error` est un
 *    message inline SOUS un champ précis. `FormAlert` est une
 *    bannière EN HAUT du form pour les messages non rattachés à un
 *    champ. Les deux peuvent coexister.
 *
 * Dépend de :
 *   - `framer-motion` (`motion` — animation fade + léger déplacement)
 *   - `@hugeicons/core-free-icons` (`AlertCircleIcon`,
 *     `AlertDiamondIcon`, `CheckmarkCircle02Icon`,
 *     `InformationCircleIcon`, `Cancel01Icon`)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@/lib/api/errors` (`ApiError`, `HttpErrorMessageKey`,
 *     `ProblemFieldError`, `getHttpErrorMessageKey`)
 *   - `next-intl` (`useTranslations('apiErrors')`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/auth/login-form.tsx`
 *   - `components/auth/register-form.tsx`
 *   - `components/auth/forgot-password-form.tsx`
 *   - `components/auth/reset-password-form.tsx`
 *   - `components/auth/mfa-challenge-form.tsx`
 *   - `components/auth/verify-form.tsx`
 *   - `components/auth/change-password-form.tsx`
 *   - `components/auth/contact-change-form.tsx` (futur)
 *   - Tout form auth
 *
 * Migrations d'origine : aucune (composant UI pur).
 */

'use client';

import { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { useTranslations } from 'next-intl';

import {
  AlertCircleIcon,
  AlertDiamondIcon,
  Cancel01Icon,
  CheckmarkCircle02Icon,
  InformationCircleIcon,
} from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import type { ApiError, HttpErrorMessageKey, ProblemFieldError } from '@/lib/api/errors';
import { getHttpErrorMessageKey } from '@/lib/api/errors';
import { cn } from '@workspace/ui/lib/utils';

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES INTERNES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Délai d'auto-dismiss par défaut — **0 = DÉSACTIVÉ**.
 *
 * ⚠️ **L'alerte reste visible jusqu'à fermeture manuelle**
 *    (`onDismiss`) OU nouvelle alerte OU unmount. Si tu veux
 *    activer l'auto-dismiss explicitement, passe
 *    `autoDismissMs={8000}` (valeur suggérée : plus confortable
 *    que l'ancien 5000 pour la lecture d'une description
 *    multi-lignes).
 *
 * ⚠️ **Changement V1.1 → V1.2** — l'ancien défaut était `5000`
 *    (5 s). L'alerte disparaissait trop vite sur les forms longs
 *    (liste de `fieldErrors` sur `register` par exemple), ce qui
 *    nuisait à la compréhension et provoquait des resoumissions
 *    inutiles.
 */
const DEFAULT_AUTO_DISMISS_MS = 0;

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Variantes sémantiques supportées.
 *
 * ⚠️ **`error`** est la valeur par défaut — rétrocompatibilité avec
 *    l'ancien `<FormError>`.
 */
export type FormAlertVariant = 'error' | 'success' | 'info' | 'warning';

/**
 * Valeur acceptée par la prop `alert` — 3 shapes + null/undefined.
 */
export type FormAlertValue =
  string | ApiError | { title: string; description?: string } | null | undefined;

/**
 * Props du `<FormAlert>`.
 */
export interface FormAlertProps {
  /**
   * Contenu de l'alerte — 3 shapes acceptées (voir union).
   *
   * ⚠️ **Nommé `alert`** (et non plus `error`) parce que la bannière
   *    sert aussi pour `success` / `info` / `warning`. Un
   *    `<FormAlert alert="Compte créé" variant="success" />` se lit
   *    naturellement ; `<FormAlert error="Compte créé" />` serait
   *    trompeur.
   *
   * ⚠️ **Null-safe** — `null` / `undefined` → aucun rendu. Avec
   *    `<AnimatePresence>` côté parent, le `null` déclenche
   *    l'exit animation du nœud précédent.
   *
   * ⚠️ **XOR avec `error`** — si les deux props sont fournies,
   *    `alert` gagne. Utiliser UNE seule des deux (préférer `alert`).
   */
  alert?: FormAlertValue;

  /**
   * Variante sémantique — contrôle l'icône, la palette de couleurs,
   * et le ring d'animation.
   *
   * ⚠️ **Défaut : `'error'`** — cohérent avec l'usage historique
   *    (bannière d'erreur de formulaire). Pour un cas succès/info/
   *    warning, passer explicitement la variante correspondante.
   *
   * ⚠️ **Effet sur `fieldErrors`** — la liste `fieldErrors` (issue
   *    d'un `ApiError.problem.errors`) n'est rendue QUE pour
   *    `variant='error'`. Une liste d'erreurs de champ n'a pas de
   *    sens pour un succès/info/warning — elle est silencieusement
   *    ignorée.
   */
  variant?: FormAlertVariant;

  /**
   * Callback de fermeture — si fourni, un bouton `X` apparaît en
   * HAUT À DROITE, aux couleurs de la variante courante.
   *
   * ⚠️ **Requis pour l'auto-dismiss** — sans `onDismiss`, le
   *    composant ne peut PAS se fermer tout seul (il ne possède
   *    pas l'état `alert`). Le timer est armé uniquement si
   *    `onDismiss` ET `autoDismissMs > 0` sont fournis.
   *
   * ⚠️ **Cas d'usage** — formulaires longs où l'alerte prend de la
   *    place, permettre à l'utilisateur de la fermer manuellement
   *    quand il a fini de la lire.
   */
  onDismiss?: () => void;

  /**
   * Délai d'auto-dismiss en millisecondes.
   *
   * ⚠️ **Défaut : `0` (DÉSACTIVÉ)** — l'alerte reste visible jusqu'à
   *    fermeture manuelle.
   *
   * ⚠️ **Pour activer** — passer explicitement
   *    `autoDismissMs={8000}` (valeur suggérée : plus confortable
   *    que 5000 pour lire une description + liste d'erreurs) :
   *
   *    ```tsx
   *    <FormAlert
   *      alert={alert}
   *      variant="success"
   *      onDismiss={() => setAlert(null)}
   *      autoDismissMs={8000}   // ← activer 8s
   *    />
   *    ```
   *
   * ⚠️ **`0` (ou négatif)** — auto-dismiss désactivé explicitement.
   *
   * ⚠️ **Ignoré si `onDismiss` absent** — le timer est armé
   *    uniquement si `onDismiss` fourni ET `autoDismissMs > 0`.
   *
   * ⚠️ **Reset sur nouvelle alerte** — chaque changement de
   *    `alertSignature` (title / description / fieldErrors /
   *    variant) déclenche le cleanup du timer précédent et
   *    l'armement d'un nouveau (si activé). L'utilisateur a
   *    toujours `autoDismissMs` pleines sur l'alerte COURANTE.
   */
  autoDismissMs?: number;

  /**
   * Classe CSS additionnelle sur le bloc interne
   * (`<div role="alert">`). Utile pour ajouter un `mt-4` /
   * `mb-6` / `max-w-md` contextuel.
   */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// VARIANT STYLES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Styles Tailwind par variante — container, icône, corps, bouton X,
 * classe de ring d'animation, composant d'icône.
 *
 * ⚠️ **Tokens Tailwind directement** — la palette GUC ne définit PAS
 *    de tokens `--success` / `--info` / `--warning` (cf.
 *    `globals.css`). On utilise les échelles Tailwind directement
 *    (`emerald`, `sky`, `amber`) — convention documentée dans
 *    `globals.css`.
 *
 * ⚠️ **`error` reste sur `destructive`** — cohérence avec le reste
 *    du projet (bouton delete, form-field-error, etc.). Le
 *    `--destructive` GUC est mappé à `red-600`.
 *
 * ⚠️ **Dark mode** — chaque variante fournit son `dark:` variant
 *    (background `-950/40`, text `-300`, border `-900/50`). Le
 *    ring CSS est ajusté séparément (cf. `globals.css` — un seul
 *    `--alert-ring-color` par variante fonctionne dans les 2 modes).
 *
 * ⚠️ **`Icon` — composant hugeicons** — chaque variante utilise une
 *    icône sémantiquement alignée :
 *      - `error`   → `AlertCircleIcon` (cercle + !)
 *      - `success` → `CheckmarkCircle02Icon` (cercle + ✓)
 *      - `info`    → `InformationCircleIcon` (cercle + i)
 *      - `warning` → `AlertDiamondIcon` (losange + !)
 *    Ces icônes sont TOUTES des `IconSvgElement` — le typage est
 *    inféré, pas besoin de l'expliciter.
 */
const VARIANT_STYLES = {
  error: {
    container: 'border-destructive/20 bg-destructive/5 text-destructive',
    icon: 'text-destructive',
    body: 'text-destructive/75',
    dismiss:
      'text-destructive/60 hover:text-destructive hover:bg-destructive/10 focus-visible:ring-destructive/30',
    ringClass: 'form-error-ring',
    Icon: AlertCircleIcon,
  },
  success: {
    container:
      'border-emerald-200 bg-emerald-50 text-emerald-700 ' +
      'dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300',
    icon: 'text-emerald-600 dark:text-emerald-400',
    body: 'text-emerald-700/80 dark:text-emerald-300/80',
    dismiss:
      'text-emerald-700/60 hover:text-emerald-700 hover:bg-emerald-700/10 ' +
      'dark:text-emerald-300/60 dark:hover:text-emerald-300 dark:hover:bg-emerald-300/10 ' +
      'focus-visible:ring-emerald-500/30',
    ringClass: 'form-success-ring',
    Icon: CheckmarkCircle02Icon,
  },
  info: {
    container:
      'border-sky-200 bg-sky-50 text-sky-700 ' +
      'dark:border-sky-900/50 dark:bg-sky-950/40 dark:text-sky-300',
    icon: 'text-sky-600 dark:text-sky-400',
    body: 'text-sky-700/80 dark:text-sky-300/80',
    dismiss:
      'text-sky-700/60 hover:text-sky-700 hover:bg-sky-700/10 ' +
      'dark:text-sky-300/60 dark:hover:text-sky-300 dark:hover:bg-sky-300/10 ' +
      'focus-visible:ring-sky-500/30',
    ringClass: 'form-info-ring',
    Icon: InformationCircleIcon,
  },
  warning: {
    container:
      'border-amber-200 bg-amber-50 text-amber-800 ' +
      'dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300',
    icon: 'text-amber-600 dark:text-amber-400',
    body: 'text-amber-800/80 dark:text-amber-300/80',
    dismiss:
      'text-amber-800/60 hover:text-amber-800 hover:bg-amber-800/10 ' +
      'dark:text-amber-300/60 dark:hover:text-amber-300 dark:hover:bg-amber-300/10 ' +
      'focus-visible:ring-amber-500/30',
    ringClass: 'form-warning-ring',
    Icon: AlertDiamondIcon,
  },
} as const;

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Normalise les 3 shapes d'input en
 * `{ title, description?, fieldErrors? }`.
 *
 * @internal
 */
function normalizeAlert(
  alert: FormAlertValue,
  translateHttpError: (key: HttpErrorMessageKey) => string,
): {
  title: string;
  description?: string;
  fieldErrors?: ProblemFieldError[];
} | null {
  if (!alert) return null;

  // ── ApiError discriminant (présence de `problem`) ────────────────
  if (
    typeof alert === 'object' &&
    'problem' in alert &&
    alert.problem &&
    typeof alert.problem === 'object'
  ) {
    const problem = alert.problem as {
      title?: string;
      detail?: string;
      code?: string;
      errors?: ProblemFieldError[];
    };
    const fieldErrors = Array.isArray(problem.errors)
      ? problem.errors
          .filter(
            (fieldError): fieldError is ProblemFieldError =>
              typeof fieldError === 'object' &&
              fieldError !== null &&
              typeof fieldError.path === 'string' &&
              typeof fieldError.message === 'string' &&
              fieldError.message.trim().length > 0,
          )
          .filter((fieldError, index, errors) => {
            const firstMatchingIndex = errors.findIndex(
              (candidate) =>
                candidate.path === fieldError.path && candidate.message === fieldError.message,
            );
            return firstMatchingIndex === index;
          })
      : [];

    if (fieldErrors.length > 0) {
      return {
        title: problem.title ?? translateHttpError('requestNotProcessed'),
        description: problem.detail,
        fieldErrors,
      };
    }

    if (typeof problem.code === 'string' && problem.code.length > 0) {
      return {
        title: problem.title ?? translateHttpError('requestNotProcessed'),
        description: problem.detail,
      };
    }

    const messageKey = getHttpErrorMessageKey(alert);
    return {
      title: messageKey
        ? translateHttpError(messageKey)
        : (problem.title ?? translateHttpError('requestNotProcessed')),
      description: problem.detail,
    };
  }

  const messageKey = getHttpErrorMessageKey(alert);
  if (messageKey) return { title: translateHttpError(messageKey) };
  if (typeof alert === 'string') return { title: alert };

  if (typeof alert === 'object' && alert !== null) {
    // Shape 2 — ApiError sans champ `code` (rare) → title + detail
    if ('problem' in alert && alert.problem) {
      const problem = alert.problem as { title?: string; detail?: string };
      return {
        title: problem.title ?? 'Une erreur est survenue',
        description: problem.detail,
      };
    }

    // Shape 3 — { title, description? } explicite
    if ('title' in alert && typeof alert.title === 'string') {
      return alert as { title: string; description?: string };
    }
  }

  return { title: 'Une erreur est survenue' };
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Bannière d'alerte — 4 variantes sémantiques, 3 shapes d'input,
 * dismiss animé, auto-dismiss optionnel (désactivé par défaut).
 *
 * @example Erreur (variante par défaut)
 *   ```tsx
 *   const [alert, setAlert] = useState<string | null>(null);
 *
 *   return (
 *     <AnimatePresence initial={false}>
 *       {alert && (
 *         <FormAlert alert={alert} onDismiss={() => setAlert(null)} />
 *       )}
 *     </AnimatePresence>
 *   );
 *   ```
 *
 * @example Succès (compte créé, mot de passe changé…)
 *   ```tsx
 *   <AnimatePresence initial={false}>
 *     {success && (
 *       <FormAlert
 *         alert={{ title: 'Compte créé', description: 'Vérifiez votre email.' }}
 *         variant="success"
 *         onDismiss={() => setSuccess(null)}
 *       />
 *     )}
 *   </AnimatePresence>
 *   ```
 *
 * @example Information (code envoyé, mot de passe oublié…)
 *   ```tsx
 *   <FormAlert
 *     alert="Un code a été envoyé à votre adresse email."
 *     variant="info"
 *   />
 *   ```
 *
 * @example Avertissement (session bientôt expirée, champ optionnel non renseigné…)
 *   ```tsx
 *   <FormAlert
 *     alert={{
 *       title: 'Session bientôt expirée',
 *       description: 'Vous serez déconnecté dans 2 minutes.',
 *     }}
 *     variant="warning"
 *     autoDismissMs={0}
 *   />
 *   ```
 *
 * @example Avec auto-dismiss explicite (8 s — valeur suggérée)
 *   ```tsx
 *   <FormAlert
 *     alert={success}
 *     variant="success"
 *     onDismiss={() => setSuccess(null)}
 *     autoDismissMs={8000}
 *   />
 *   ```
 *
 * @example Depuis un ApiError (auto-extraction title + detail)
 *   ```tsx
 *   try {
 *     await authApi.login(body);
 *   } catch (err) {
 *     setAlert(toApiError(err));
 *   }
 *   ```
 */
export function FormAlert({
  alert,
  variant = 'error',
  onDismiss,
  autoDismissMs = DEFAULT_AUTO_DISMISS_MS,
  className,
}: FormAlertProps) {
  const apiErrorsT = useTranslations('apiErrors');
  const alertRef = useRef<HTMLDivElement>(null);

  // ⚠️ `alert` gagne sur `error` (déprécié). Si les deux sont fournis,
  //    le caller a probablement migré partiellement — on prend le
  //    nouveau champ en priorité.
  const effectiveAlert = alert ?? null;

  const styles = VARIANT_STYLES[variant];
  const normalized = normalizeAlert(effectiveAlert, apiErrorsT);

  // ── Signature primitive — évite `normalized.title` en deps ────────
  //
  // ⚠️ TS narrow perdu dans les dep arrays si on accède à
  //    `normalized.title` AVANT l'exécution de l'effet. On calcule
  //    une primitive stable (concat variant|title|desc|fieldErrors)
  //    et on l'utilise comme dep — narrow garantie pour les deux
  //    effets.
  //
  // ⚠️ **`variant` inclus** — un changement de variante (ex. `info`
  //    → `error`) doit redéclencher focus + scroll + ring, car la
  //    sémantique de l'alerte a changé.
  const fieldErrorsSignature = normalized?.fieldErrors
    ?.map(({ path, message }) => `${path}:${message}`)
    .join('|');

  const alertSignature = normalized
    ? `${variant}\u0000${normalized.title}\u0000${normalized.description ?? ''}\u0000${fieldErrorsSignature ?? ''}`
    : null;

  // ── Focus + scroll-into-view (à chaque nouvelle alerte) ───────────
  useEffect(() => {
    if (!alertSignature) return;

    const node = alertRef.current;
    if (!node) return;

    node.focus({ preventScroll: true });
    let scrollContainer: HTMLElement | null = node.parentElement;
    while (scrollContainer) {
      const { overflowY } = window.getComputedStyle(scrollContainer);
      if (overflowY === 'auto' || overflowY === 'scroll') break;
      scrollContainer = scrollContainer.parentElement;
    }

    if (scrollContainer) {
      const top =
        node.getBoundingClientRect().top -
        scrollContainer.getBoundingClientRect().top +
        scrollContainer.scrollTop -
        16;
      scrollContainer.scrollTo({ top, behavior: 'instant' });
    } else {
      node.scrollIntoView({
        behavior: 'instant',
        block: 'start',
      });
    }
  }, [alertSignature]);

  // ── Auto-dismiss (désactivé par défaut, activable via prop) ───────
  //
  // ⚠️ **3 conditions cumulatives pour armer le timer** :
  //    1. `alertSignature` non-null (une alerte est affichée) ;
  //    2. `onDismiss` fourni (le composant peut se fermer) ;
  //    3. `autoDismissMs > 0` (délai positif, pas `0` = désactivé).
  useEffect(() => {
    if (!alertSignature) return;
    if (!onDismiss) return;
    if (autoDismissMs <= 0) return;

    const timer = window.setTimeout(() => {
      onDismiss();
    }, autoDismissMs);

    return () => window.clearTimeout(timer);
  }, [alertSignature, onDismiss, autoDismissMs]);

  if (!normalized) return null;

  const { title, description, fieldErrors } = normalized;

  // ⚠️ Les `fieldErrors` n'ont de sens QUE pour `variant='error'` —
  //    une liste d'erreurs de champ dans un succès/info/warning
  //    serait incohérente. On les ignore silencieusement pour les
  //    3 autres variantes.
  const showFieldErrors = variant === 'error' && fieldErrors && fieldErrors.length > 0;

  return (
    <motion.div
      initial={false}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2, ease: 'easeOut' }}
    >
      <motion.div
        key={alertSignature ?? undefined}
        ref={alertRef}
        role="alert"
        tabIndex={-1}
        data-slot="form-alert"
        data-variant={variant}
        className={cn(
          // ⚠️ `items-start` — icône et bouton X remontent en haut,
          //    alignés avec la PREMIÈRE ligne de texte. Sans ça, avec
          //    une liste de `fieldErrors`, l'icône flotterait au
          //    milieu du bloc (visuellement bizarre).
          'shadow-xs flex min-h-12 scroll-mt-4 items-start gap-3 rounded-md border px-3 py-2.5',
          styles.container,
          styles.ringClass,
          className,
        )}
      >
        <HugeiconsIcon
          icon={styles.Icon}
          // ⚠️ `mt-0.5` (2px) — offset visuel pour aligner l'icône
          //    avec la baseline de la première ligne de texte
          //    (`leading-tight` sur `<p class="text-sm leading-tight
          //    font-medium">`). Sans `mt-0.5`, l'icône serait 2px
          //    trop haute.
          className={cn('mt-0.5 size-4 shrink-0', styles.icon)}
          aria-hidden="true"
        />
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-sm font-medium leading-tight">{title}</p>
          {description && (
            <p className={cn('text-xs leading-relaxed', styles.body)}>{description}</p>
          )}
          {showFieldErrors && (
            <ul
              className={cn(
                'list-inside list-disc space-y-1 pt-1 text-xs leading-relaxed',
                styles.body,
              )}
            >
              {fieldErrors.map(({ path, message }, index) => (
                <li key={`${path}-${index}`}>
                  {path && path !== '(root)' && <span className="font-medium">{path}: </span>}
                  {message}
                </li>
              ))}
            </ul>
          )}
        </div>
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className={cn(
              // ⚠️ **Ancrage en haut à droite** :
              //    - `-mt-1` (−4px) : remonte le bouton pour qu'il
              //      colle au coin supérieur droit (au lieu de
              //      flotter au milieu avec l'ancien `items-center`).
              //    - `-mr-1` (−4px) : hugging la bordure droite.
              //    - `ml-1` (+4px) : espace avec le contenu (évite
              //      que le bouton chevauche la fin du texte).
              '-mr-1 -mt-1 ml-1',
              'inline-flex size-6 shrink-0 items-center justify-center',
              'rounded-md transition-colors',
              'focus-visible:outline-none focus-visible:ring-2',
              styles.dismiss,
            )}
            aria-label="Fermer l'alerte"
          >
            <HugeiconsIcon icon={Cancel01Icon} className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </motion.div>
    </motion.div>
  );
}

FormAlert.displayName = 'FormAlert';
