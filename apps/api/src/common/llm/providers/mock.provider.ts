/**
 * Rôle : Provider **déterministe** utilisé en développement/test ou
 * quand `MARKETPLACE_AI_ENABLED=false`. Retourne toujours une suggestion
 * "vide" — `suggestedTypeCode=null, suggestedAttributes={}, confidence=null`.
 *
 * ⚠️ **Ne consomme AUCUN réseau, AUCUN token** — le use-case trace
 *    quand même la tentative en base (`product_type_suggestions`) pour
 *    que l'operator puisse mesurer le taux d'usage de l'IA réelle vs
 *    stub.
 *
 * ⚠️ **Pas de retour conditionnel** — même si l'input est clair
 *    (`"T-shirt noir"`), le mock retourne `null`. C'est volontaire :
 *    un mock qui devine introduirait des données fausses en base.
 */

import { Injectable } from '@nestjs/common';

import type { LlmStructuredRequest, LlmStructuredResult } from '../llm.dto';
import type { LlmProvider } from './llm-provider.interface';

/**
 * Résultat standard du mock — aligné sur le schéma attendu par
 * `SuggestProductTypeUseCase`.
 */
interface MockResponse {
  suggestedTypeCode: null;
  suggestedAttributes: Record<string, never>;
  confidence: null;
}

@Injectable()
export class MockLlmProvider implements LlmProvider {
  readonly code = 'mock';

  async completeStructured<T>(
    _request: LlmStructuredRequest,
  ): Promise<LlmStructuredResult<T>> {
    const mock: MockResponse = {
      suggestedTypeCode: null,
      suggestedAttributes: {},
      confidence: null,
    };
    return {
      parsed: mock as unknown as T,
      model: 'mock',
      provider: this.code,
      usage: null,
    };
  }
}
