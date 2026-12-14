/**
 * Rôle : Module NestJS du LLM. Enregistre le service + les 2 providers
 * (OpenAI-compatible, Mock). Exporte `LlmService` (seul point d'entrée
 * public).
 *
 * ⚠️ **Import unique par `CommonModule`** — `LlmModule` est importé dans
 *    `CommonModule` (qui est `@Global()`), donc `LlmService` est
 *    injectable partout sans réimport.
 *
 * ⚠️ **Pas de `@Global()` ici** — la globalité vient de `CommonModule`.
 *    Si `LlmModule` était `@Global()`, on polluerait le contexte
 *    inutilement.
 */

import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { LlmService } from './llm.service';
import { MockLlmProvider } from './providers/mock.provider';
import { OpenAiCompatibleProvider } from './providers/openai.provider';

@Module({
  imports: [ConfigModule],
  providers: [LlmService, OpenAiCompatibleProvider, MockLlmProvider],
  exports: [LlmService],
})
export class LlmModule {}
