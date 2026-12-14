/**
 * Rôle : Tests unitaires de `OpenAiCompatibleProvider` — HTTP, retries,
 * parsing. `globalThis.fetch` est mocké.
 *
 * Couverture :
 *   - Happy path — 200 + JSON conforme → parsed
 *   - Retry sur 500 → succès au 2e appel
 *   - Retry sur 429 → succès au 2e appel
 *   - 400 → LlmTerminalError (pas de retry)
 *   - 401 → LlmTerminalError (pas de retry)
 *   - Timeout → LlmTransientError (retry)
 *   - JSON invalide → LlmParsingError
 *   - Réponse vide (choices[]) → LlmParsingError
 *   - Timeout budget dépassé après retries → throw
 *
 * Total : ~9 tests.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ConfigService } from '@nestjs/config';

import type { AppConfiguration } from '../../../config/configuration';
import { OpenAiCompatibleProvider } from './openai.provider';
import {
  LlmParsingError,
  LlmTerminalError,
  LlmTransientError,
} from '../llm.errors';

function makeConfig(): ConfigService<AppConfiguration, true> {
  const values: Record<string, unknown> = {
    'llm.baseUrl': 'https://api.openai.com',
    'llm.apiKey': 'sk-test',
    'llm.model': 'gpt-4o-mini',
    'llm.maxRetries': 2,
    'llm.timeoutMs': 30000,
    'llm.temperature': 0.2,
    'llm.maxTokens': 500,
  };
  return {
    get: vi.fn((key: string) => values[key]),
  } as unknown as ConfigService<AppConfiguration, true>;
}

function okResponse(payload: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
  } as unknown as Response;
}

function errResponse(status: number, body = ''): Response {
  return {
    ok: false,
    status,
    json: async () => ({}),
    text: async () => body,
  } as unknown as Response;
}

const request = {
  systemPrompt: 'sys',
  userMessage: 'user',
  responseSchema: { name: 'test', strict: true, schema: {} },
};

const validResponse = {
  model: 'gpt-4o-mini',
  choices: [
    {
      message: {
        content: JSON.stringify({
          suggestedTypeCode: 'tshirt',
          suggestedAttributes: { size: 'M' },
          confidence: 0.87,
        }),
      },
    },
  ],
  usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 },
};

describe('OpenAiCompatibleProvider', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('happy path — 200 + JSON conforme → parsed', async () => {
    fetchMock.mockResolvedValueOnce(okResponse(validResponse));
    const provider = new OpenAiCompatibleProvider(makeConfig());

    const result = await provider.completeStructured<{
      suggestedTypeCode: string;
    }>(request);

    expect(result.parsed.suggestedTypeCode).toBe('tshirt');
    expect(result.provider).toBe('openai');
    expect(result.usage?.totalTokens).toBe(30);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect((init as RequestInit).method).toBe('POST');
  });

  it('retry sur 500 → succès au 2e appel', async () => {
    fetchMock
      .mockResolvedValueOnce(errResponse(500, 'internal'))
      .mockResolvedValueOnce(okResponse(validResponse));
    const provider = new OpenAiCompatibleProvider(makeConfig());

    const result = await provider.completeStructured(request);

    expect(result.parsed).toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('retry sur 429 → succès au 2e appel', async () => {
    fetchMock
      .mockResolvedValueOnce(errResponse(429, 'rate limited'))
      .mockResolvedValueOnce(okResponse(validResponse));
    const provider = new OpenAiCompatibleProvider(makeConfig());

    await provider.completeStructured(request);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('400 → LlmTerminalError (pas de retry)', async () => {
    fetchMock.mockResolvedValueOnce(errResponse(400, 'bad request'));
    const provider = new OpenAiCompatibleProvider(makeConfig());

    await expect(provider.completeStructured(request)).rejects.toThrow(
      LlmTerminalError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('401 → LlmTerminalError (pas de retry)', async () => {
    fetchMock.mockResolvedValueOnce(errResponse(401, 'bad key'));
    const provider = new OpenAiCompatibleProvider(makeConfig());

    await expect(provider.completeStructured(request)).rejects.toThrow(
      LlmTerminalError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('network error → LlmTransientError (retry épuisé)', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNREFUSED'));
    const provider = new OpenAiCompatibleProvider(makeConfig());

    await expect(provider.completeStructured(request)).rejects.toThrow(
      LlmTransientError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(3); // 1 + 2 retries
  });

  it('JSON invalide dans content → LlmParsingError', async () => {
    fetchMock.mockResolvedValueOnce(
      okResponse({
        model: 'gpt-4o-mini',
        choices: [{ message: { content: 'not-json' } }],
      }),
    );
    const provider = new OpenAiCompatibleProvider(makeConfig());

    await expect(provider.completeStructured(request)).rejects.toThrow(
      LlmParsingError,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1); // parsing = pas de retry
  });

  it('choices vide → LlmParsingError', async () => {
    fetchMock.mockResolvedValueOnce(
      okResponse({ model: 'gpt-4o-mini', choices: [] }),
    );
    const provider = new OpenAiCompatibleProvider(makeConfig());

    await expect(provider.completeStructured(request)).rejects.toThrow(
      LlmParsingError,
    );
  });

  it('timeout budget dépassé → throw après retries', async () => {
    fetchMock.mockRejectedValue(new DOMException('timeout', 'TimeoutError'));
    const provider = new OpenAiCompatibleProvider(makeConfig());

    await expect(provider.completeStructured(request)).rejects.toThrow(
      LlmTransientError,
    );
  });
});
