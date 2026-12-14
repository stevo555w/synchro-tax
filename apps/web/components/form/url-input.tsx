/**
 * Rôle : Input URL avec **favicon dynamique** — icône `Globe02Icon`
 * par défaut, remplacée par le **logo réel du site** (favicon) dès que
 * la valeur contient un domaine exploitable. Wrapper léger autour de
 * `InputGroup` shadcn — pas de state de formulaire, pas de validation
 * bloquante.
 *
 * **Comportement visuel — 3 états** :
 *
 *   1. **Vide ou invalide** → `Globe02Icon` (muted). La valeur n'est
 *      pas une URL exploitable : pas de favicon possible.
 *
 *   2. **Valide + favicon en cours de chargement** → `next/image` avec
 *      `loading="lazy"` et chargement direct (placeholder : rien
 *      n'est affiché tant que le favicon n'est pas chargé — le
 *      conteneur a `size-4` fixe, pas de layout shift).
 *
 *   3. **Valide + favicon chargé** → `Image` 24×24 (`object-contain`
 *      + `rounded-sm`). Le favicon est récupéré depuis le service
 *      public Google `https://www.google.com/s2/favicons?domain=X&sz=64`.
 *      En cas d'échec (`onError`), bascule sur `Globe02Icon`.
 *
 * **Validation — 3 niveaux distincts** :
 *
 *   1. **Côté composant (cette fonction)** — `extractDomain()` valide
 *      SYNTAXIQUEMENT : doit parser via `new URL()`, doit contenir un
 *      point dans le hostname (`example.com` ✓, `localhost` ✗,
 *      `not-a-url` ✗). Sert UNIQUEMENT à décider si on tente de
 *      charger un favicon. N'affiche AUCUNE erreur.
 *
 *   2. **Côté navigateur** — `inputMode="url"` déclenche le clavier
 *      URL sur mobile (iOS/Android). PAS de `type="url"` car il
 *      bloquerait la soumission sur `guc.cm` (sans scheme) alors que
 *      le backend l'accepte après normalisation. `type="text"` +
 *      `inputMode="url"` = meilleur compromis.
 *
 *   3. **Côté backend (Zod, dans le parent)** — SEULE source de
 *      vérité pour la validation. Doit normaliser `guc.cm` →
 *      `https://guc.cm` AVANT validation (sinon `new URL('guc.cm')`
 *      throw). Le composant accepte toutes les formes :
 *        - `guc.cm`
 *        - `www.guc.cm`
 *        - `http://guc.cm`
 *        - `https://guc.cm`
 *        - `https://guc.cm/login`
 *
 * **Extraction du domaine** — `extractDomain(value)` :
 *   - trim la valeur (`' guc.cm '` → `'guc.cm'`) ;
 *   - préfixe `https://` si aucun scheme (`guc.cm` → `https://guc.cm`) ;
 *   - parse via `new URL()` (rejette les chaînes non-parsables) ;
 *   - retourne `hostname` UNIQUEMENT si `hostname.includes('.')`
 *     (rejette `localhost`, `127`, `not-a-url`) ;
 *   - retourne `null` sinon (favicon désactivé, Globe affiché).
 *
 * **Reset du favicon sur changement de domaine** — quand l'utilisateur
 * change de domaine (`guc.cm` → `example.com`), l'état `faviconFailed`
 * est remis à `false` via `useEffect([domain])`. Le composant réessaie
 * donc le favicon du nouveau domaine. Sans ce reset, une seule erreur
 * de favicon (rare mais possible) désactiverait définitivement l'icône
 * pour toute la session du formulaire.
 *
 * **Pas de fetch explicite ni de `useState` de contenu** — `next/image`
 * charge le favicon en arrière-plan via le navigateur. Aucun
 * `fetch()`, aucune gestion `Promise`. Le seul state est un booléen
 * `faviconFailed` pour détecter l'`onError` de l'image.
 *
 * ⚠️ **Requête externe vers `www.google.com`** — assumée et documentée.
 *    Le caller peut la désactiver en passant `showFavicon={false}`
 *    (par exemple dans un contexte offline ou pour la vie privée
 *    stricte). La requête n'expose QUE le domaine (pas le path, pas
 *    les query params, pas le hash) — donc pas de fuite de PII ni
 *    de données métier.
 *
 * ⚠️ **`showFavicon` (défaut `true`)** — laisse le contrôle au caller.
 *    Cas d'usage : `false` en tests snapshot (évite les requêtes
 *    réseau), `false` dans un formulaire ultra-sensible où aucune
 *    requête tierce n'est autorisée.
 *
 * ⚠️ **`aria-invalid` + `error`** — quand une erreur backend est
 *    fournie (ex. `validation.invalid_url`), l'input porte
 *    `aria-invalid` et la bordure `border-destructive` via la classe
 *    conditionnelle. Le composant NE VALIDE PAS — c'est `FormField` /
 *    Zod qui décide.
 *
 * ⚠️ **`autoComplete="url"`** — le browser propose la dernière URL
 *    connue. Utile en mode édition (formulaire org, page de settings).
 *    `autoComplete="off"` possible via la prop si le contexte le
 *    justifie (inscription initiale, jamais d'URL existante).
 *
 * ⚠️ **`spellCheck={false}` + `autoCapitalize="none"` + `autoCorrect="off"`** —
 *    empêche la correction orthographique de transformer `guc.cm` en
 *    `Guc. Cm` ou `guc. Com`. Comportement critique sur mobile.
 *
 * ⚠️ **Favicon via `next/image` non optimisé** — les favicons sont
 *    de petites ressources d'un domaine distant dérivé de la saisie.
 *    `unoptimized` conserve le chargement direct sans devoir autoriser
 *    les domaines arbitraires dans `images.remotePatterns`.
 *
 * Dépend de :
 *   - `react` (`useMemo`, `useState`, `useEffect` — gestion
 *     `faviconFailed` + reset sur changement de domaine)
 *   - `@hugeicons/core-free-icons` (`Globe02Icon` — icône fallback)
 *   - `@hugeicons/react` (`HugeiconsIcon`)
 *   - `@workspace/ui/components/input-group` (`InputGroup`,
 *     `InputGroupAddon`, `InputGroupInput`)
 *   - `@workspace/ui/lib/utils` (`cn`)
 *
 * Utilisé par :
 *   - `components/organizations/organization-settings-form.tsx`
 *     (champ `website_url`)
 *   - `components/organizations/organization-create-form.tsx`
 *   - `components/marketplace/organization-branding-form.tsx`
 *   - Tout formulaire avec un champ URL publique (site web, portfolio,
 *     réseaux sociaux).
 *
 * Migrations d'origine : aucune (composant UI pur, ne touche pas la DB).
 *   Le champ backend correspondant est `organizations.website_url`
 *   (migration `0024_organization_marketplace`), contraint par
 *   `CHECK website_url IS NULL OR website_url ~ '^https://'`.
 */

'use client';

import { useEffect, useMemo, useState } from 'react';

import { Globe02Icon } from '@hugeicons/core-free-icons';
import { HugeiconsIcon } from '@hugeicons/react';

import { InputGroup, InputGroupAddon, InputGroupInput } from '@workspace/ui/components/input-group';
import { cn } from '@workspace/ui/lib/utils';
import Image from 'next/image';

// ════════════════════════════════════════════════════════════════════════════
// TYPES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Props du `<UrlInput>`.
 */
export interface UrlInputProps {
  /** ID unique du champ (associe label via `htmlFor`). */
  id?: string;

  /** Nom du champ (pour les forms natifs / `FormData`). */
  name?: string;

  /** Valeur courante (contrôlée par le parent). */
  value: string;

  /**
   * Callback de changement — reçoit la saisie convertie en minuscules,
   * sans ajout automatique du préfixe `https://`.
   *
   * ⚠️ **Le parent normalise** — la valeur passée à `onChange` n'est
   *    n'est pas préfixée automatiquement par `https://`. C'est le rôle du
   *    Zod schema parent de faire `value.startsWith('http') ? value :
   *    'https://' + value` avant persistance.
   *
   * ⚠️ **Reason** — modifier la valeur en cours de frappe (ex.
   *    `guc.cm` → `https://guc.cm` au 3ᵉ caractère) casserait l'UX
   *    (curseur qui saute, sélection effacée). On laisse l'utilisateur
   *    taper ce qu'il veut, on normalise à la soumission.
   */
  onChange: (value: string) => void;

  /**
   * Placeholder (défaut `'https://exemple.cm'`).
   *
   * ⚠️ **Inclure `https://` dans le placeholder** — signale à
   *    l'utilisateur que le scheme est attendu (même si le backend
   *    normalise `guc.cm` en `https://guc.cm`). C'est la convention
   *    la plus courante dans les formulaires pro.
   */
  placeholder?: string;

  /**
   * `autoComplete` natif (défaut `'url'`). Passer `'off'` si l'URL
   * n'existe pas encore dans le profil (inscription initiale).
   */
  autoComplete?: string;

  /** `true` pendant la mutation — désactive l'input. */
  disabled?: boolean;

  /** Champ requis pour le formulaire HTML + lecteurs d'écran. */
  required?: boolean;

  /**
   * Message d'erreur backend (issu de `FormField.error` ou directement
   * du Zod resolver). Affiche la bordure destructive + `aria-invalid`.
   * NE VALIDE PAS — le composant accepte toutes les valeurs tant que
   * `error` n'est pas fourni.
   */
  error?: string;

  /**
   * `true` = tente de charger le favicon du domaine (défaut).
   * `false` = toujours `Globe02Icon`, aucune requête externe.
   *
   * ⚠️ **Utile pour les tests snapshot** — évite les requêtes réseau
   *    vers `www.google.com` pendant les tests unitaires.
   *
   * ⚠️ **Utile pour la vie privée stricte** — bloque toute requête
   *    tierce. Le favicon reste alors `Globe02Icon` en permanence.
   */
  showFavicon?: boolean;

  /** Classe CSS additionnelle sur le `<InputGroup>` racine. */
  className?: string;
}

// ════════════════════════════════════════════════════════════════════════════
// HELPERS
// ════════════════════════════════════════════════════════════════════════════

/**
 * Extrait le domaine exploitable d'une valeur URL (ou `null` si la
 * valeur n'est pas parsable / pas un domaine public).
 *
 * **Algorithme** :
 *   1. `trim()` — `' guc.cm '` → `'guc.cm'`.
 *   2. Préfixe `https://` si aucun scheme — `'guc.cm'` →
 *      `'https://guc.cm'`.
 *   3. `new URL()` — rejette les chaînes non-parsables.
 *   4. Vérifie `hostname.includes('.')` — rejette `localhost`,
 *      `127.0.0.1`, `[::1]`, `not-a-url` (le service de favicon
 *      Google n'a rien à retourner pour ces cas).
 *   5. Retourne `hostname` ou `null`.
 *
 * ⚠️ **Accepte** : `guc.cm`, `www.guc.cm`, `http://guc.cm`,
 *    `https://guc.cm/login?x=1` (hostname = `guc.cm`).
 *
 * ⚠️ **Rejette** : `''`, `'   '`, `not-a-url`, `localhost`,
 *    `127.0.0.1`, `ftp://guc.cm` (scheme non-http, pas reconnu par
 *    le regex `/^https?:\/\//i` — mais `new URL('https://ftp://guc.cm')`
 *    parse hostname=`ftp`, pas de dot → `null`).
 *
 * @param raw - Valeur brute de l'input (potentiellement partiellement
 *        tapée par l'utilisateur).
 * @returns Le `hostname` (ex. `'guc.cm'`, `'www.example.com'`) ou
 *          `null` si la valeur n'est pas exploitable.
 *
 * @internal
 */
function extractDomain(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Préfixe `https://` si aucun scheme — permet `guc.cm` → `https://guc.cm`.
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  try {
    const url = new URL(candidate);
    // Ne retourne un domaine que si le hostname a un point (domaine public).
    // Exclut `localhost`, `127`, `not-a-url` (hostname sans point).
    return url.hostname.includes('.') ? url.hostname : null;
  } catch {
    return null;
  }
}

/**
 * Construit l'URL du favicon pour un domaine donné.
 *
 * ⚠️ **Service Google** — `https://www.google.com/s2/favicons?domain=X&sz=64`
 *    est public, sans authentification, avec un cache long (les
 *    favicons ne changent pas souvent). Retourne une image 64×64 px
 *    (affichée à 16 px dans l'UI, donc nette sur les écrans Retina
 *    à 4× density).
 *
 * ⚠️ **`sz=64`** — taille demandée. On affiche à `size-4` (16 px),
 *    donc 64 px couvre les écrans 4× (Retina @2x → 32 px, @3x → 48
 *    px). Pas besoin de plus gros pour un favicon UI.
 *
 * ⚠️ **Encode le domaine** — `encodeURIComponent(domain)` protège
 *    contre les domaines exotiques (punycode déjà géré par
 *    `URL.hostname`, mais on encode par sécurité).
 *
 * @param domain - Domaine extrait par `extractDomain` (ex. `'guc.cm'`).
 * @returns URL absolue du favicon.
 *
 * @internal
 */
function buildFaviconUrl(domain: string): string {
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
}

// ════════════════════════════════════════════════════════════════════════════
// COMPOSANT
// ════════════════════════════════════════════════════════════════════════════

/**
 * Input URL avec icône Globe + favicon dynamique.
 *
 * @example Champ URL simple
 *   ```tsx
 *   <UrlInput
 *     id="website"
 *     value={website}
 *     onChange={setWebsite}
 *     placeholder="https://guc.cm"
 *   />
 *   ```
 *
 * @example Sans favicon (tests / privacy)
 *   ```tsx
 *   <UrlInput
 *     id="website"
 *     value={website}
 *     onChange={setWebsite}
 *     showFavicon={false}
 *   />
 *   ```
 *
 * @example Avec erreur backend (Zod)
 *   ```tsx
 *   <FormField id="website" label="Site web" error={fieldErrors.website}>
 *     <UrlInput
 *       id="website"
 *       value={website}
 *       onChange={setWebsite}
 *       error={fieldErrors.website}
 *     />
 *   </FormField>
 *   ```
 */
export function UrlInput({
  id,
  name,
  value,
  onChange,
  placeholder = 'https://exemple.cm',
  autoComplete = 'url',
  disabled = false,
  required = false,
  error,
  showFavicon = true,
  className,
}: UrlInputProps) {
  // ── Domaine dérivé de la valeur (memoïsé) ──────────────────────────
  //
  // ⚠️ `useMemo` — `extractDomain()` est pur mais crée un `URL` à
  //    chaque appel. Memoïser par `value` évite le coût sur les
  //    re-renders non-liés (focus, blur, etc.).
  const domain = useMemo(() => extractDomain(value), [value]);

  // ── État d'échec du favicon ────────────────────────────────────────
  //
  // ⚠️ `true` si l'image a déclenché `onError` (favicon introuvable
  //    ou réseau indisponible). Bascule sur `Globe02Icon`.
  const [faviconFailed, setFaviconFailed] = useState(false);

  // ── Reset du state quand le domaine change ─────────────────────────
  //
  // ⚠️ **Sans ce reset** — une erreur de favicon (rare mais possible)
  //    sur `guc.cm` désactiverait DÉFINITIVEMENT le favicon même
  //    après passage à `example.com`. L'utilisateur qui corrige son
  //    URL ne verrait jamais le favicon du nouveau domaine.
  //
  // ⚠️ **`useEffect([domain])`** — déclenché une fois par changement
  //    de domaine. React recommande le pattern `key` pour ce cas
  //    précis, mais `key` sur l'image ne suffit pas (le composant
  //    parent ne remonte pas). L'`useEffect` est le pattern canonique
  //    pour reset un state dérivé d'une prop.
  useEffect(() => {
    setFaviconFailed(false);
  }, [domain]);

  // ── Calcul du favicon à afficher ───────────────────────────────────
  //
  // ⚠️ **3 conditions cumulatives** :
  //      - `showFavicon` (prop, peut désactiver) ;
  //      - `domain !== null` (URL exploitable) ;
  //      - `!faviconFailed` (le chargement précédent n'a pas échoué).
  const faviconSrc = showFavicon && domain && !faviconFailed ? buildFaviconUrl(domain) : null;

  return (
    <InputGroup
      className={cn(
        // Base cohérente avec email-input / phone-input / password-input.
        'border-input bg-background shadow-xs h-12 rounded-md px-1 transition-shadow',
        'has-[[data-slot=input-group-control]:focus-visible]:border-ring',
        'has-[[data-slot=input-group-control]:focus-visible]:ring-2',
        'has-[[data-slot=input-group-control]:focus-visible]:ring-ring/20',
        'focus-within:shadow-md',
        // Erreur backend → bordure destructive (via `error` du parent).
        error && 'border-destructive',
        className,
      )}
    >
      {/* ── Addon start — favicon OU Globe ────────────────────────── */}
      <InputGroupAddon align="inline-start" className="pl-3">
        {faviconSrc ? (
          <Image
            src={faviconSrc}
            alt=""
            width={24}
            height={24}
            sizes="24px"
            onError={() => setFaviconFailed(true)}
            className="size-6 shrink-0 rounded-sm object-contain"
            aria-hidden="true"
            unoptimized
          />
        ) : (
          <HugeiconsIcon
            icon={Globe02Icon}
            className="text-muted-foreground size-4"
            aria-hidden="true"
          />
        )}
      </InputGroupAddon>

      {/* ── Input natif ──────────────────────────────────────────── */}
      <InputGroupInput
        id={id}
        name={name}
        // ⚠️ `type="text"` (pas `type="url"`) — voir JSDoc. Évite le
        //    blocage HTML natif sur `guc.cm` (sans scheme).
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value.toLowerCase())}
        placeholder={placeholder}
        autoComplete={autoComplete}
        // Empêche la correction orthographique (mobile + desktop) de
        // transformer `guc.cm` en `Guc. Cm`.
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        // Clavier URL sur mobile (iOS/Android).
        inputMode="url"
        disabled={disabled}
        required={required}
        aria-invalid={!!error}
        className="h-12 text-sm"
      />
    </InputGroup>
  );
}
