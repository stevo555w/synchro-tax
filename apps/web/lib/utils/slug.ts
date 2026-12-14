/**
 * Rôle : **Slugification et validation** de slugs URL-safe — utilisés
 * pour les entités adressables par URL (organisations marketplace,
 * articles catalogue, catégories). Miroir de la contrainte backend
 * (CHECK DB `organizations_slug_format` + `catalog_items_slug_format`).
 *
 * 3 exports :
 *
 *   1. **`toSlug(input)`** — convertit une string libre en slug
 *      (`"Acme SARL"` → `"acme-sarl"`).
 *   2. **`isValidSlug(value)`** — valide un slug déjà formé contre le
 *      pattern backend (utilisé pour la validation de formulaire).
 *   3. **`SLUG_MIN_LENGTH` / `SLUG_MAX_LENGTH`** — constantes partagées
 *      par les schémas Zod des formulaires.
 *
 * ⚠️ **Contrainte backend — deux régimes** :
 *      - **Organisations marketplace** : `PublishMarketplaceRequest`
 *        exige `[a-z0-9-]{3,62}` (le slug devient sous-domaine
 *        `<slug>.guc.cm` + path `/marketplace/<slug>` + `/login/<slug>`).
 *      - **Articles catalogue** : `CreateCatalogItemRequest` permet
 *        plus large (le slug est unique PAR organisation, pas global).
 *    Ce fichier utilise **3–62** (le plus strict) car les orgs sont
 *    l'usage principal. Si besoin d'un slug article > 62 chars (rare),
 *    ajuster localement dans la feature catalogue.
 *
 * ⚠️ **Pas de `slugify` npm** — `slugify` (~3 KB gzippé) gère les
 *    alphabets exotiques (cyrillique, grec, arabe) via des tables de
 *    translittération. GUC ne cible que le français + les caractères
 *    latins étendus (CEMAC). Un `normalize('NFD')` + strip
 *    diacritiques (5 lignes) couvre 100 % des besoins réels.
 *
 * ⚠️ **Accents français** — `"Camerounais à Douala"` → `"camerounais-a-douala"`.
 *    `"Économie"` → `"economie"`. `"Ça va"` → `"ca-va"`. La
 *    normalisation NFD décompose les caractères accentués en
 *    (lettre de base + marque diacritique), puis on supprime les
 *    marques via la plage Unicode `U+0300–U+036F`.
 *
 * ⚠️ **Idempotence** — `toSlug(toSlug(x)) === toSlug(x)` (un slug
 *    déjà slugifié n'est pas re-modifié). Vérifié par tests.
 *
 * Dépend de :
 *   - rien (native `String.prototype.normalize` + regex)
 *
 * Utilisé par :
 *   - `features/organizations/hooks/use-org-form.ts` — auto-génération
 *     du slug depuis `tradeName` / `legalName`
 *   - `features/marketplace/catalog-items/hooks/use-catalog-item-form.ts` —
 *     auto-génération du slug depuis `name`
 *   - `features/marketplace/categories/hooks/use-category-form.ts` —
 *     auto-génération du slug depuis `name`
 *   - `lib/validators/common.ts` — potentiellement (via ré-export)
 *
 * Migrations d'origine :
 *   - `0024_organization_marketplace` (slug org — CHECK DB)
 *   - `0018_commerce_payroll` (slug catalog_items — CHECK DB)
 */

// ════════════════════════════════════════════════════════════════════════════
// CONSTANTES
// ════════════════════════════════════════════════════════════════════════════

/**
 * Longueur minimale d'un slug (miroir du CHECK DB
 * `PublishMarketplaceRequest` — `[a-z0-9-]{3,62}`).
 */
export const SLUG_MIN_LENGTH = 3;

/**
 * Longueur maximale d'un slug (miroir du CHECK DB marketplace).
 * Utilisé aussi pour tronquer `toSlug()` — un slug trop long est
 * coupé à 62 chars proprement (sans casser le dernier mot si possible,
 * mais tronqué brutalement si nécessaire).
 */
export const SLUG_MAX_LENGTH = 62;

/**
 * Pattern d'un slug URL-safe valide.
 *
 * Contraintes :
 *   - commence par une lettre/chiffre (pas de `-` en tête) ;
 *   - se termine par une lettre/chiffre (pas de `-` en fin) ;
 *   - entre les deux : lettres, chiffres et `-` (double `-` autorisé
 *     car non-interdit par le backend — `a--b` matche, mais `toSlug`
 *     ne le produit jamais).
 *
 * ⚠️ **Non ancré à la longueur** — la longueur est vérifiée séparément
 *    dans `isValidSlug()` via `SLUG_MIN_LENGTH`/`SLUG_MAX_LENGTH`.
 */
const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

// ════════════════════════════════════════════════════════════════════════════
// SLUGIFICATION
// ════════════════════════════════════════════════════════════════════════════

/**
 * Convertit une string libre en slug URL-safe (`[a-z0-9-]{3,62}`).
 *
 * Pipeline :
 *   1. `normalize('NFD')` — décompose les accents (`é` → `e` + `́`).
 *   2. `.replace(/[\u0300-\u036f]/g, '')` — supprime les diacritiques.
 *   3. `.toLowerCase()` — tout en minuscules.
 *   4. `.trim()` — supprime les espaces en tête/queue.
 *   5. `.replace(/[^a-z0-9]+/g, '-')` — tout non-alphanumérique → `-`.
 *   6. `.replace(/^-+|-+$/g, '')` — retire les `-` en tête/queue.
 *   7. `.slice(0, SLUG_MAX_LENGTH)` — tronque à 62 chars.
 *   8. `.replace(/-+$/g, '')` — re-retire les `-` en queue (si la
 *      troncature a coupé sur un `-`).
 *
 * ⚠️ **Peut retourner un slug trop court** — `toSlug('A')` retourne
 *    `'a'` (< `SLUG_MIN_LENGTH`). Le caller DOIT valider avec
 *    `isValidSlug()` avant d'envoyer au backend (ou ajouter un suffixe
 *    pour atteindre 3 chars). Cas rare (nom d'org = 1 char).
 *
 * ⚠️ **Idempotent** — `toSlug(toSlug(x)) === toSlug(x)`.
 *
 * ⚠️ **Chaîne vide** — `toSlug('')`, `toSlug('!!!')`, `toSlug('---')`
 *    retournent `''` (tous les chars supprimés). Le caller DOIT gérer
 *    ce cas (fallback manuel, message d'erreur).
 *
 * @param input - Chaîne brute (nom d'org, titre d'article, etc.).
 * @returns Slug URL-safe `[a-z0-9-]{0,62}` (peut être vide).
 *
 * @example
 *   toSlug('Acme SARL')                // 'acme-sarl'
 *   toSlug('Économie & Finances')      // 'economie-finances'
 *   toSlug('Ça va très bien !')        // 'ca-va-tres-bien'
 *   toSlug('Cameroun — Douala (2026)') // 'cameroun-douala-2026'
 *   toSlug('')                          // ''
 *   toSlug('---')                       // ''
 */
export function toSlug(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/g, '');
}

// ════════════════════════════════════════════════════════════════════════════
// VALIDATION
// ════════════════════════════════════════════════════════════════════════════

/**
 * Valide un slug contre le pattern backend
 * (`[a-z0-9-]{3,62}` + begin/end alphanumérique).
 *
 * ⚠️ **Utilisable comme type guard** — `isValidSlug(x)` narrow `string`
 *    vers `string` (pas un branded type, mais permet le compile-time
 *    check dans un `if`).
 *
 * ⚠️ **Miroir du backend** — la regex ET les longueurs correspondent
 *    aux CHECK DB. Un slug valide ici passe le backend ; un slug
 *    invalide échouera AVANT l'appel réseau (UX : message d'erreur
 *    immédiat au lieu d'un 400 après 200 ms).
 *
 * ⚠️ **`SLUG_MIN_LENGTH = 3`** — miroir de
 *    `PublishMarketplaceRequest`. Un slug de 2 chars est rejeté. Pour
 *    les catalog-items (règle moins stricte côté backend), si besoin
 *    de 1-2 chars, voir la feature catalogue pour une validation
 *    locale.
 *
 * @param value - String à valider (typiquement la sortie de `toSlug()`
 *                ou la saisie manuelle d'un utilisateur).
 * @returns `true` si `value` est un slug URL-safe de 3–62 chars.
 *
 * @example
 *   isValidSlug('acme-sarl')     // true
 *   isValidSlug('ab')            // false (trop court)
 *   isValidSlug('-acme')         // false (commence par -)
 *   isValidSlug('acme-sarl-')    // false (finit par -)
 *   isValidSlug('Acme')          // false (majuscules)
 *   isValidSlug('acme sarl')     // false (espace)
 *   isValidSlug('acme_sarl')     // false (underscore)
 *   isValidSlug('a'.repeat(63))  // false (trop long)
 */
export function isValidSlug(value: string): value is string {
  if (value.length < SLUG_MIN_LENGTH || value.length > SLUG_MAX_LENGTH) {
    return false;
  }
  return SLUG_PATTERN.test(value);
}
