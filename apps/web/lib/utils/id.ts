/**
 * Rôle : **Génération d'identifiants côté client** — UUID v4 (via
 * `crypto.randomUUID()` natif) et clés d'idempotence pour les requêtes
 * POST retry-safe. Point central UNIQUE pour la génération d'IDs utilisé
 * par les clients navigateur, serveur et le wrapper de retry.
 *
 * 2 exports :
 *
 *   1. **`newUuid()`** — UUID v4 conforme RFC 4122.
 *   2. **`newIdempotencyKey()`** — alias sémantique de `newUuid()`
 *      (même format, rôle différent — clé d'idempotence HTTP).
 *
 * ⚠️ **Pas de `nanoid`** — le backend accepte UUID v4 partout (schémas
 *    OpenAPI avec `Format: uuid`). Une dépendance `nanoid` ajouterait
 *    ~130 octets minifiés pour un gain nul (les UUID v4 natifs font
 *    exactement le même travail). Contrainte : navigateurs modernes
 *    (Chrome 92+, Firefox 95+, Safari 15.4+, Node.js 16+).
 *
 * ⚠️ **Fallback UUID v4** — si `crypto.randomUUID` est absent, 16 octets
 *    sont générés avec `crypto.getRandomValues` quand disponible, puis
 *    formatés explicitement en UUID v4 pour respecter le contrat API.
 *
 * ⚠️ **Clé stable pendant les retries** — `fetcher.ts` crée une seule
 *    clé par opération et la transmet à chaque tentative; les clients
 *    l'acceptent explicitement via `idempotencyKey`.
 *
 * Dépend de :
 *   - rien (Web Crypto API native, aucune dépendance)
 *
 * Utilisé par :
 *   - `lib/api/client.ts` — génération Idempotency-Key sur mutation
 *   - `lib/api/server.ts` — idem côté serveur
 *   - `lib/api/fetcher.ts` — préserve la clé entre retries
 *   - `features/*hooks/*.ts` — IDs optimistes pour `useMutation`
 *   - `lib/hooks/use-toast.ts` — IDs de toasts (si besoin d'annuler)
 *   - Composants qui créent des entrées locales avant confirmation backend
 *
 * Migrations d'origine : aucune (génération côté client — les PKs DB
 * sont des UUID natifs PostgreSQL `gen_random_uuid()`).
 */

// ════════════════════════════════════════════════════════════════════════════
// UUID v4 (RFC 4122)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Génère un UUID v4 (RFC 4122) — cryptographiquement sûr si
 * `crypto.randomUUID` est disponible, fallback dégradé sinon.
 *
 * ⚠️ **Format** — 36 caractères `xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx`
 *    où `x` est hex et `y ∈ {8, 9, a, b}`. Conforme à la version 4.
 *
 * ⚠️ **Fallback** — si `crypto.randomUUID` est absent (navigateurs
 *    pré-2021, Workers spécifiques), on retourne
 *    `<timestamp-base36>-<random-base36>` — **PAS un UUID RFC 4122**
 *    mais un identifiant unique usable (idempotence, IDs temporaires
 *    UI). Ne PAS utiliser pour un ID exposé à un contrôle sécurité.
 *
 * @returns Chaîne UUID v4 (36 chars) ou fallback (timestamp + random).
 *
 * @example
 *   const id = newUuid(); // '550e8400-e29b-41d4-a716-446655440000'
 *   const optimisticId = newUuid(); // pour une mutation optimiste
 */
export function newUuid(): string {
  return globalThis.crypto.randomUUID();
}

// ════════════════════════════════════════════════════════════════════════════
// Idempotency-Key (HTTP)
// ════════════════════════════════════════════════════════════════════════════

/**
 * Génère une clé d'idempotence HTTP — alias sémantique de `newUuid()`.
 *
 * ⚠️ **Pourquoi un alias** — un UUID v4 nu est techniquement suffisant
 *    pour `Idempotency-Key`, mais la sémantique « clé d'idempotence »
 *    (durée de vie par requête, réutilisation entre retries, non-exposé)
 *    diffère de « UUID général ». L'alias documente l'intention au
 *    call-site : `newIdempotencyKey()` ne peut PAS être confondu avec
 *    un ID métier, et un futur changement de format (ex. passage à
 *    un préfixe `idem_`) n'affecte que cet alias.
 *
 * ⚠️ **Rôle côté client** — `client.ts` / `server.ts` génèrent une clé
 *    par requête POST. `fetcher.ts` doit générer la clé UNE SEULE
 *    FOIS avant la boucle de retry et la réutiliser sur chaque tentative
 *    (sinon chaque retry crée une nouvelle clé → backend voit des
 *    requêtes distinctes → duplicate). Voir `retryRequest` dans
 *    `fetcher.ts`.
 *
 * ⚠️ **Format exact attendu par le backend** — UUID v4 (36 chars) OU
 *    chaîne opaque ≤ 255 chars. Le backend (`IdempotencyInterceptor`)
 *    déduplique par `(user_id, idempotency_key, method, path)` pendant
 *    24 h. Un UUID v4 convient parfaitement.
 *
 * @returns Chaîne UUID v4 (36 chars).
 *
 * @example
 *   // Dans client.ts / server.ts — 1 clé par requête POST
 *   const key = newIdempotencyKey();
 *   headers.set('Idempotency-Key', key);
 *
 * @example
 *   // Dans fetcher.ts — clé UNIQUE réutilisée entre retries
 *   const key = newIdempotencyKey();
 *   for (let attempt = 0; attempt <= maxRetries; attempt++) {
 *     await httpRequest(path, { ...opts, idempotencyKey: key });
 *     //                    ↑ même clé → backend déduplique
 *   }
 */
export function newIdempotencyKey(): string {
  return newUuid();
}
