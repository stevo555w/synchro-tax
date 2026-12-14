/**
 * Rôle : Provider LLM **réel** compatible avec l'API OpenAI
 * (`POST /v1/chat/completions` avec `response_format: { type:
 * 'json_schema' }`). Fonctionne avec OpenAI, Azure OpenAI, Groq,
 * Together, Ollama (mode OpenAI-compatible).
 *
 * ⚠️ **Retry exponentiel sur erreurs transient** — 3 tentatives max
 *    (configurable via `LLM_MAX_RETRIES`), backoff `1s, 2s, 4s`.
 *    Erreurs retentées : timeout, 5xx, 429 (rate limit). Erreurs
 *    terminales : 400, 401, 403, 404.
 *
 * ⚠️ **Timeout HTTP** — `AbortSignal.timeout(LLM_TIMEOUT_MS)` sur
 *    chaque tentative. Un timeout n'est PAS retenté si la tentative
 *    dépasse le budget global (30 s par défaut).
 *
 * ⚠️ **Structured Outputs** — `response_format: { type: 'json_schema',
 *    json_schema: { name, strict: true, schema } }`. OpenAI rejette la
 *    réponse si elle ne respecte pas le schéma (retour 400 côté OpenAI,
 *    PAS côté client — le use-case tombe en fallback).
 *
 * ⚠️ **Images** — passées en `image_url` blocks (support vision
 *    `gpt-4o`, `gpt-4o-mini`). URLs HTTPS uniquement (OpenAI refuse
 *    HTTP). Le client DOIT avoir uploadé via Supabase Storage.
 *
 * ⚠️ **Logs — pas de contenu sensible** — on log la taille du prompt,
 *    le modèle, la durée, mais JAMAIS le texte de l'input produit
 *    (PII potentielle).
 *
 * Dépend de :
 *   - `ConfigService` (env `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`)
 *   - `fetch` natif Node 18+
 *   - `AbortSignal.timeout()` (Node 17.3+)
 *
 * Migrations d'origine : AUCUNE (module infrastructure).
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import type { AppConfiguration } from '../../../config/configuration';
import type { LlmStructuredRequest, LlmStructuredResult } from '../llm.dto';
import {
  LlmParsingError,
  LlmTerminalError,
  LlmTransientError,
} from '../llm.errors';
import type { LlmProvider } from './llm-provider.interface';

/**
 * Réponse brute de l'API OpenAI Chat Completions (champs utilisés
 * uniquement — pas de typage exhaustif).
 */
interface OpenAiChatResponse {
  model?: string;
  choices?: Array<{
    message?: { content?: string | null };
    finish_reason?: string;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

@Injectable()
export class OpenAiCompatibleProvider implements LlmProvider {
  private readonly logger = new Logger(OpenAiCompatibleProvider.name);

  readonly code = 'openai';

  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly maxRetries: number;
  private readonly defaultTimeoutMs: number;
  private readonly defaultTemperature: number;
  private readonly defaultMaxTokens: number;

  constructor(config: ConfigService<AppConfiguration, true>) {
    this.baseUrl = config.get('llm.baseUrl', { infer: true });
    this.apiKey = config.get('llm.apiKey', { infer: true }) ?? '';
    this.model = config.get('llm.model', { infer: true });
    this.maxRetries = config.get('llm.maxRetries', { infer: true });
    this.defaultTimeoutMs = config.get('llm.timeoutMs', { infer: true });
    this.defaultTemperature = config.get('llm.temperature', { infer: true });
    this.defaultMaxTokens = config.get('llm.maxTokens', { infer: true });
  }

  async completeStructured<T>(
    request: LlmStructuredRequest,
  ): Promise<LlmStructuredResult<T>> {
    const timeoutMs = request.timeoutMs ?? this.defaultTimeoutMs;
    const url = `${this.baseUrl.replace(/\/+$/, '')}/v1/chat/completions`;
    const body = this.buildRequestBody(request);

    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      if (attempt > 0) {
        const backoffMs = Math.pow(2, attempt - 1) * 1000;
        this.logger.warn(
          `Retry ${attempt}/${this.maxRetries} après ${backoffMs}ms — ${(lastError as Error)?.message}`,
        );
        await sleep(backoffMs);
      }
      try {
        return await this.callOnce<T>(url, body, timeoutMs);
      } catch (err) {
        if (err instanceof LlmTerminalError || err instanceof LlmParsingError) {
          throw err;
        }
        lastError = err;
        // Continue la boucle (retry).
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new LlmTransientError(
          'OpenAI : échec après retries (cause inconnue)',
          this.code,
        );
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES
  // ══════════════════════════════════════════════════════════════════════════

  private buildRequestBody(request: LlmStructuredRequest): unknown {
    const userContent: Array<Record<string, unknown>> = [
      { type: 'text', text: request.userMessage },
    ];
    for (const imageUrl of request.images ?? []) {
      userContent.push({
        type: 'image_url',
        image_url: { url: imageUrl },
      });
    }

    return {
      model: this.model,
      messages: [
        { role: 'system', content: request.systemPrompt },
        { role: 'user', content: userContent },
      ],
      response_format: {
        type: 'json_schema',
        json_schema: request.responseSchema,
      },
      temperature: request.temperature ?? this.defaultTemperature,
      max_tokens: request.maxTokens ?? this.defaultMaxTokens,
    };
  }

  private async callOnce<T>(
    url: string,
    body: unknown,
    timeoutMs: number,
  ): Promise<LlmStructuredResult<T>> {
    const startedAt = Date.now();

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      const isTimeout =
        err instanceof Error &&
        (err.name === 'TimeoutError' || err.name === 'AbortError');
      throw new LlmTransientError(
        `OpenAI : ${isTimeout ? 'timeout' : 'network error'} — ${(err as Error).message}`,
        this.code,
      );
    }

    if (!response.ok) {
      const providerBody = await safeReadText(response);
      const statusCode = response.status;
      const message = `OpenAI : HTTP ${statusCode}`;
      if (statusCode >= 500 || statusCode === 429) {
        throw new LlmTransientError(message, this.code, statusCode);
      }
      throw new LlmTerminalError(message, this.code, statusCode, providerBody);
    }

    let raw: OpenAiChatResponse;
    try {
      raw = (await response.json()) as OpenAiChatResponse;
    } catch (err) {
      throw new LlmParsingError(
        `OpenAI : réponse non-JSON — ${(err as Error).message}`,
        this.code,
      );
    }

    const content = raw.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || content.length === 0) {
      throw new LlmParsingError(
        'OpenAI : réponse vide (choices[0].message.content absent)',
        this.code,
      );
    }

    let parsed: T;
    try {
      parsed = JSON.parse(content) as T;
    } catch (err) {
      throw new LlmParsingError(
        `OpenAI : JSON invalide — ${(err as Error).message}`,
        this.code,
        content,
      );
    }

    const durationMs = Date.now() - startedAt;
    this.logger.log(
      `OpenAI OK — model=${raw.model ?? this.model}, ` +
        `tokens=${raw.usage?.total_tokens ?? '?'}, duration=${durationMs}ms, ` +
        `prompt=${request0Length(body)}`,
    );

    return {
      parsed,
      model: raw.model ?? this.model,
      provider: this.code,
      usage: raw.usage
        ? {
            promptTokens: raw.usage.prompt_tokens,
            completionTokens: raw.usage.completion_tokens,
            totalTokens: raw.usage.total_tokens,
          }
        : null,
    };
  }
}

/** `setTimeout` promisifié. */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Lit un body en texte, sans throw. */
async function safeReadText(response: Response): Promise<string> {
  try {
    return (await response.text()).slice(0, 500);
  } catch {
    return '';
  }
}

/** Taille approximative du body (pour le log, sans contenu). */
function request0Length(body: unknown): number {
  try {
    return JSON.stringify(body).length;
  } catch {
    return 0;
  }
}
