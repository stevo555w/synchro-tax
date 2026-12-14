/**
 * Rôle : Interface d'un provider LLM. Contrat minimal qu'un provider
 * doit respecter pour être injectable dans `LlmService`.
 *
 * ⚠️ **Une implémentation = un provider** — `OpenAiCompatibleProvider`
 *    gère OpenAI/Azure/Groq/Together (API compatible), `MockLlmProvider`
 *    est déterministe. Un futur `AnthropicProvider` ajoutera une
 *    troisième implémentation.
 *
 * ⚠️ **`code` — identifiant stable** — utilisé dans les logs et dans
 *    `LlmStructuredResult.provider`. Doit être en kebab-case
 *    (`'openai'`, `'anthropic'`, `'mock'`).
 */

import type { LlmStructuredRequest, LlmStructuredResult } from '../llm.dto';

/**
 * Provider LLM (OpenAI-compatible, mock, futur Anthropic…).
 */
export interface LlmProvider {
  /** Code stable du provider (`'openai'`, `'mock'`, …). */
  readonly code: string;

  /**
   * Exécute une requête structurée.
   *
   * @throws `LlmTransientError` (timeout, 5xx, 429) — retry possible
   * @throws `LlmTerminalError` (400, 401, 404) — fallback immédiat
   * @throws `LlmParsingError` (réponse 200 non conforme) — fallback immédiat
   */
  completeStructured<T>(
    request: LlmStructuredRequest,
  ): Promise<LlmStructuredResult<T>>;
}
