/**
 * Rôle : Hiérarchie d'erreurs du module LLM. Permet au use-case de
 * distinguer les erreurs **transient** (retry possible) des erreurs
 * **terminales** (fallback immédiat).
 *
 * ⚠️ **Ces erreurs ne remontent PAS au client** — le use-case les
 *    intercepte et déclenche un fallback (suggestion vide tracée).
 *    Elles n'ont donc pas besoin d'être des HttpException NestJS.
 *
 * ⚠️ **`LlmProviderError`** — erreur HTTP 4xx/5xx du provider. `statusCode`
 *    et `providerBody` sont utiles pour le logging et le support
 *    (ex. clé API expirée, quota dépassé, modèle inexistant).
 */

/**
 * Erreur de base du module LLM. Toutes les sous-classes exposent
 * `providerCode` (ex. `'openai'`, `'mock'`) pour le logging.
 */
export class LlmError extends Error {
  constructor(
    message: string,
    readonly providerCode: string,
  ) {
    super(message);
    this.name = this.constructor.name;
  }
}

/**
 * Erreur **transient** — la requête peut être retentée (backoff
 * exponentiel côté provider). Exemples : timeout, 5xx, 429.
 */
export class LlmTransientError extends LlmError {
  constructor(
    message: string,
    providerCode: string,
    readonly statusCode?: number,
  ) {
    super(message, providerCode);
  }
}

/**
 * Erreur **terminale** — la requête ne doit PAS être retentée. Exemples :
 * 400 (bad request), 401 (bad key), 404 (model not found).
 */
export class LlmTerminalError extends LlmError {
  constructor(
    message: string,
    providerCode: string,
    readonly statusCode?: number,
    readonly providerBody?: unknown,
  ) {
    super(message, providerCode);
  }
}

/**
 * Erreur de **parsing** — le provider a répondu 200 mais le corps ne
 * respecte pas le schéma attendu (JSON invalide, champs manquants,
 * type incompatible). Ne PAS retenter (le provider retournera la même
 * chose).
 */
export class LlmParsingError extends LlmError {
  constructor(
    message: string,
    providerCode: string,
    readonly rawContent?: string,
  ) {
    super(message, providerCode);
  }
}
