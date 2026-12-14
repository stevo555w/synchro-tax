/**
 * Rôle : Point d'entrée **public** du module LLM. Dispatche les requêtes
 * vers le provider configuré (`MARKETPLACE_AI_ENABLED=false` → mock,
 * `=true` → openai). Expose `isAvailable()` pour que les use-cases
 * puissent tracer les décisions (stub vs réel).
 *
 * ⚠️ **API stable** — les use-cases n'importent QUE `LlmService`, jamais
 *    les providers. Un changement de provider (OpenAI → Anthropic)
 *    n'impacte pas les use-cases.
 *
 * ⚠️ **`isAvailable()` vs `completeStructured()`** — `isAvailable()`
 *    indique si un VRAI provider est configuré. Le use-case peut logger
 *    ou enrichir l'audit metadata. `completeStructured()` retourne
 *    toujours un résultat (mock inclus) — pas de throw côté use-case.
 *
 * ⚠️ **Pas de gestion d'erreur ici** — les providers throw
 *    `LlmTransientError` / `LlmTerminalError` / `LlmParsingError`. Le
 *    use-case les intercepte et fallback. `LlmService` est transparent.
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AppConfiguration } from '../../config/configuration';
import type { LlmStructuredRequest, LlmStructuredResult } from './llm.dto';
import { MockLlmProvider } from './providers/mock.provider';
import { OpenAiCompatibleProvider } from './providers/openai.provider';
import type { LlmProvider } from './providers/llm-provider.interface';

@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);
  private readonly provider: LlmProvider;

  /**
   * @param config         ConfigService typée (`llm.enabled`, `llm.provider`).
   * @param openAiProvider Provider OpenAI-compatible (réel).
   * @param mockProvider   Provider mock (déterministe, `null` partout).
   *
   * Le choix du provider est figé au construction (pas de switch à
   * chaud) — un changement nécessite un redéploiement.
   */
  constructor(
    config: ConfigService<AppConfiguration, true>,
    openAiProvider: OpenAiCompatibleProvider,
    mockProvider: MockLlmProvider,
  ) {
    const enabled = config.get('llm.enabled', { infer: true });
    const providerCode = config.get('llm.provider', { infer: true });

    if (!enabled) {
      this.provider = mockProvider;
      this.logger.warn(
        'LLM désactivé (MARKETPLACE_AI_ENABLED=false) — provider mock utilisé',
      );
      return;
    }

    if (providerCode === 'openai') {
      this.provider = openAiProvider;
      this.logger.log('LLM activé — provider openai');
      return;
    }

    this.provider = mockProvider;
    this.logger.warn(
      `LLM activé mais provider inconnu ("${providerCode}") — fallback mock`,
    );
  }

  /**
   * Exécute une requête structurée via le provider configuré.
   *
   * ⚠️ Le use-case DOIT gérer les erreurs (retry est fait côté provider,
   *    mais après épuisement, l'erreur remonte).
   */
  async completeStructured<T>(
    request: LlmStructuredRequest,
  ): Promise<LlmStructuredResult<T>> {
    return this.provider.completeStructured<T>(request);
  }

  /**
   * `true` si un vrai provider LLM est configuré (≠ mock). Utilisé par
   * les use-cases pour décider s'ils loggent "IA réelle utilisée" ou
   * "stub".
   */
  isAvailable(): boolean {
    return this.provider.code !== 'mock';
  }

  /** Code du provider courant (`'openai'`, `'mock'`). */
  getProviderCode(): string {
    return this.provider.code;
  }
}
