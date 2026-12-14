/**
 * Rôle : Tests unitaires du mapper SMS, des 3 adaptateurs, et du
 * helper IP whitelist AT.
 *
 * **Suites** :
 *   1. `mapper — toAfricasTalkingForm` (3 tests) : happy, senderId
 *      override, sans senderId.
 *   2. `mapper — toTwilioForm` (2 tests) : happy, senderId override.
 *   3. `mapper — fromAfricasTalkingEvent` (7 tests) : Success, Failed,
 *      Rejected, Queued, Submitted, statut inconnu, champs manquants.
 *   4. `mapper — fromTwilioEvent` (7 tests) : queued, delivered,
 *      undelivered, failed, SmsStatus fallback, WhatsApp-only skip,
 *      champs manquants.
 *   5. `mapper — mapInboundEvent` (4 tests) : dispatch AT, dispatch
 *      Twilio, provider inconnu → null, orange_sms → [].
 *   6. `mapper — normalizeHttpStatus` (3 tests) : 2xx/4xx/5xx.
 *   7. `mapper — extractIntegrationError` (5 tests) : 401, 404, 413,
 *      429, 500.
 *   8. `AfricasTalkingAdapter.collect` (5 tests) : happy, missing
 *      apiKey, missing username, payload invalide, network error.
 *   9. `AfricasTalkingAdapter.verifySignature` (1 test) : toujours
 *      `true`.
 *   10. `AfricasTalkingAdapter.status` (1 test) : rejeté not_supported.
 *   11. `TwilioAdapter.collect` (5 tests) : happy, missing accountSid,
 *       missing fromNumber, payload invalide, network error.
 *   12. `TwilioAdapter.status` (3 tests) : delivered, failed, pending.
 *   13. `TwilioAdapter.verifySignature` (4 tests) : valide, invalide,
 *       x-webhook-url manquant, signature manquante.
 *   14. `OrangeSmsAdapter` (3 tests) : collect/status/verifySignature
 *       stubs.
 *   15. `isIpInATRanges` (8 tests) : ranges valides, hors ranges,
 *       IPv6-mapped, undefined, vide, malformé.
 *
 * ⚠️ **Aucun appel réseau réel** — `globalThis.fetch` mocké via
 *    `vi.stubGlobal('fetch', ...)`.
 *
 * ⚠️ **Signature Twilio réelle** — `createHmac('sha1', authToken)`
 *    sur `<url><sorted_params>` reproduit exactement l'algorithme
 *    Twilio.
 *
 * Dépend de :
 *   - `./sms-gateway.client.js` (3 adaptateurs)
 *   - `./sms-gateway.mapper.js` (fonctions pures)
 *   - `./sms-gateway.webhook.controller.js` (`isIpInATRanges`)
 *   - `../integration-adapter.js` (`CollectInput`, `IntegrationContext`)
 *   - `node:crypto` (`createHmac`)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE.
 */

import { createHmac } from 'node:crypto';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type {
  CollectInput,
  IntegrationContext,
} from '../integration-adapter.js';
import {
  AfricasTalkingAdapter,
  OrangeSmsAdapter,
  TwilioAdapter,
} from './sms-gateway.client.js';
import {
  extractIntegrationError,
  fromAfricasTalkingEvent,
  fromTwilioEvent,
  mapInboundEvent,
  normalizeHttpStatus,
  toAfricasTalkingForm,
  toTwilioForm,
  type GucSmsPayload,
} from './sms-gateway.mapper.js';
import { isIpInATRanges } from './sms-gateway.webhook.controller.js';

const testSecretResolver = {
  resolve: async (reference: string) => reference,
};

// ══════════════════════════════════════════════════════════════════════════════
// FIXTURES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Payload GUC minimal pour les tests.
 */
const BASE_PAYLOAD: GucSmsPayload = {
  to: '+237655000000',
  message: 'Code: 482913',
};

/**
 * Événement AT valide (delivered).
 */
const AT_EVENT_DELIVERED = {
  id: 'ATXid_abc123',
  status: 'Success',
  phoneNumber: '+237655000000',
  networkCode: '62401',
};

/**
 * Événement Twilio valide (delivered).
 */
const TWILIO_EVENT_DELIVERED = {
  MessageSid: 'SMabc123def456',
  MessageStatus: 'delivered',
  To: '+237655000000',
  From: '+237650000000',
  AccountSid: 'ACxxxxxxxxxxxx',
};

/**
 * Construit un `CollectInput` avec une connexion AT par défaut.
 */
function makeATCollectInput(
  overrides: {
    apiKey?: string;
    username?: string;
    baseUrl?: string;
    payload?: unknown;
  } = {},
): CollectInput {
  const connection: IntegrationContext['connection'] = {
    id: 'conn-at-uuid',
    code: 'at_live',
    environment: 'production',
    baseUrl: overrides.baseUrl ?? 'https://api.africastalking.com',
    secretReference: JSON.stringify({
      apiKey: overrides.apiKey ?? 'test-api-key',
      username: overrides.username ?? 'guc_app',
    }),
    organizationId: null,
    accessConfirmed: true,
  };

  return {
    payload: (overrides.payload ?? BASE_PAYLOAD) as Readonly<
      Record<string, unknown>
    >,
    context: {
      connection,
      correlationId: 'corr-uuid-12345',
      capability: 'messaging.sms.send',
      organizationId: '00000000-0000-0000-0000-000000000000',
    },
    signal: new AbortController().signal,
  };
}

/**
 * Construit un `CollectInput` avec une connexion Twilio par défaut.
 */
function makeTwilioCollectInput(
  overrides: {
    accountSid?: string;
    authToken?: string;
    fromNumber?: string;
    baseUrl?: string;
    payload?: unknown;
  } = {},
): CollectInput {
  const connection: IntegrationContext['connection'] = {
    id: 'conn-twilio-uuid',
    code: 'twilio_live',
    environment: 'production',
    baseUrl: overrides.baseUrl ?? 'https://api.twilio.com',
    secretReference: JSON.stringify({
      accountSid: overrides.accountSid ?? 'ACtest123',
      authToken: overrides.authToken ?? 'test_auth_token_32chars_xxxxxxxxxxxxx',
      fromNumber: overrides.fromNumber ?? '+237650000000',
    }),
    organizationId: null,
    accessConfirmed: true,
  };

  return {
    payload: (overrides.payload ?? BASE_PAYLOAD) as Readonly<
      Record<string, unknown>
    >,
    context: {
      connection,
      correlationId: 'corr-uuid-12345',
      capability: 'messaging.sms.send',
      organizationId: '00000000-0000-0000-0000-000000000000',
    },
    signal: new AbortController().signal,
  };
}

/**
 * Mock la réponse HTTP globale (`fetch`).
 */
function mockFetchResponse(
  status: number,
  body: string,
  headers: Record<string, string> = {},
): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      headers: {
        get: (name: string) => headers[name.toLowerCase()] ?? null,
      },
      text: async () => body,
    }),
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// MAPPER — toAfricasTalkingForm
// ══════════════════════════════════════════════════════════════════════════════

describe('mapper — toAfricasTalkingForm', () => {
  it('happy path avec defaultSenderId → from inclus', () => {
    const form = toAfricasTalkingForm(
      { to: '+237655000000', message: 'Code: 482913' },
      'guc_app',
      'GUC',
    );

    expect(form).toEqual({
      username: 'guc_app',
      to: '+237655000000',
      message: 'Code: 482913',
      from: 'GUC',
    });
  });

  it('payload.senderId override defaultSenderId', () => {
    const form = toAfricasTalkingForm(
      { to: '+237655000000', message: 'Test', senderId: 'MINFI' },
      'guc_app',
      'GUC',
    );

    expect(form.from).toBe('MINFI');
  });

  it('defaultSenderId null → pas de from dans le body', () => {
    const form = toAfricasTalkingForm(
      { to: '+237655000000', message: 'Test' },
      'guc_app',
      null,
    );

    expect(form.from).toBeUndefined();
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// MAPPER — toTwilioForm
// ══════════════════════════════════════════════════════════════════════════════

describe('mapper — toTwilioForm', () => {
  it('happy path → clés Twilio capitalisées', () => {
    const form = toTwilioForm(
      { to: '+237655000000', message: 'Code: 482913' },
      '+237650000000',
    );

    expect(form).toEqual({
      To: '+237655000000',
      From: '+237650000000',
      Body: 'Code: 482913',
    });
  });

  it('payload.senderId override fromNumber', () => {
    const form = toTwilioForm(
      { to: '+237655000000', message: 'Test', senderId: '+237699999999' },
      '+237650000000',
    );

    expect(form.From).toBe('+237699999999');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// MAPPER — fromAfricasTalkingEvent
// ══════════════════════════════════════════════════════════════════════════════

describe('mapper — fromAfricasTalkingEvent', () => {
  it('Success → delivered', () => {
    const event = fromAfricasTalkingEvent(AT_EVENT_DELIVERED);

    expect(event).toMatchObject({
      providerEventId: 'ATXid_abc123-success',
      providerMessageId: 'ATXid_abc123',
      recipient: '+237655000000',
      status: 'delivered',
    });
    expect(event?.metadata?.rawStatus).toBe('success');
  });

  it('Failed → failed (transient)', () => {
    const event = fromAfricasTalkingEvent({
      ...AT_EVENT_DELIVERED,
      status: 'Failed',
      failureReason: 'AbsentSubscriber',
    });

    expect(event?.status).toBe('failed');
    expect(event?.reason).toBe('AbsentSubscriber');
  });

  it('Rejected → rejected (définitif)', () => {
    const event = fromAfricasTalkingEvent({
      ...AT_EVENT_DELIVERED,
      status: 'Rejected',
      failureReason: 'InvalidPhoneNumber',
    });

    expect(event?.status).toBe('rejected');
    expect(event?.reason).toBe('InvalidPhoneNumber');
  });

  it('Queued → queued', () => {
    const event = fromAfricasTalkingEvent({
      ...AT_EVENT_DELIVERED,
      status: 'Queued',
    });

    expect(event?.status).toBe('queued');
  });

  it('Submitted → sent', () => {
    const event = fromAfricasTalkingEvent({
      ...AT_EVENT_DELIVERED,
      status: 'Submitted',
    });

    expect(event?.status).toBe('sent');
  });

  it('statut inconnu → null (skip)', () => {
    const event = fromAfricasTalkingEvent({
      ...AT_EVENT_DELIVERED,
      status: 'Expired',
    });

    expect(event).toBeNull();
  });

  it('champs obligatoires manquants → null', () => {
    expect(fromAfricasTalkingEvent({ status: 'Success' })).toBeNull();
    expect(
      fromAfricasTalkingEvent({ id: 'ATXid', status: 'Success' }),
    ).toBeNull();
    expect(
      fromAfricasTalkingEvent({
        id: 'ATXid',
        phoneNumber: '+237655000000',
        // status manquant
      }),
    ).toBeNull();
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// MAPPER — fromTwilioEvent
// ══════════════════════════════════════════════════════════════════════════════

describe('mapper — fromTwilioEvent', () => {
  it('delivered → delivered', () => {
    const event = fromTwilioEvent(TWILIO_EVENT_DELIVERED);

    expect(event).toMatchObject({
      providerEventId: 'SMabc123def456-delivered',
      providerMessageId: 'SMabc123def456',
      recipient: '+237655000000',
      status: 'delivered',
    });
  });

  it('queued → queued', () => {
    const event = fromTwilioEvent({
      ...TWILIO_EVENT_DELIVERED,
      MessageStatus: 'queued',
    });

    expect(event?.status).toBe('queued');
  });

  it('undelivered → undelivered', () => {
    const event = fromTwilioEvent({
      ...TWILIO_EVENT_DELIVERED,
      MessageStatus: 'undelivered',
    });

    expect(event?.status).toBe('undelivered');
  });

  it('failed → failed', () => {
    const event = fromTwilioEvent({
      ...TWILIO_EVENT_DELIVERED,
      MessageStatus: 'failed',
      ErrorCode: '30003',
      ErrorMessage: 'Unreachable destination',
    });

    expect(event?.status).toBe('failed');
    expect(event?.reason).toBe('Unreachable destination');
  });

  it('SmsStatus fallback si MessageStatus absent', () => {
    const event = fromTwilioEvent({
      MessageSid: 'SMabc123',
      SmsStatus: 'delivered',
      To: '+237655000000',
    });

    expect(event?.status).toBe('delivered');
  });

  it('statut WhatsApp-only (read) → null (skip)', () => {
    const event = fromTwilioEvent({
      ...TWILIO_EVENT_DELIVERED,
      MessageStatus: 'read',
    });

    expect(event).toBeNull();
  });

  it('champs obligatoires manquants → null', () => {
    expect(fromTwilioEvent({ MessageStatus: 'delivered' })).toBeNull();
    expect(
      fromTwilioEvent({ MessageSid: 'SMabc', MessageStatus: 'delivered' }),
    ).toBeNull();
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// MAPPER — mapInboundEvent
// ══════════════════════════════════════════════════════════════════════════════

describe('mapper — mapInboundEvent', () => {
  it('dispatch africas_talking → [1 event]', () => {
    const events = mapInboundEvent('africas_talking', AT_EVENT_DELIVERED);

    expect(events).toHaveLength(1);
    expect(events![0].status).toBe('delivered');
  });

  it('dispatch twilio → [1 event]', () => {
    const events = mapInboundEvent('twilio', TWILIO_EVENT_DELIVERED);

    expect(events).toHaveLength(1);
  });

  it('provider inconnu → null', () => {
    expect(mapInboundEvent('unknown_provider', {})).toBeNull();
  });

  it('orange_sms → [] (stub V1)', () => {
    expect(mapInboundEvent('orange_sms', {})).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// MAPPER — normalizeHttpStatus / extractIntegrationError
// ══════════════════════════════════════════════════════════════════════════════

describe('mapper — normalizeHttpStatus', () => {
  it('2xx → confirmed', () => {
    expect(normalizeHttpStatus(201)).toBe('confirmed');
    expect(normalizeHttpStatus(202)).toBe('confirmed');
  });
  it('4xx → rejected', () => {
    expect(normalizeHttpStatus(400)).toBe('rejected');
    expect(normalizeHttpStatus(401)).toBe('rejected');
    expect(normalizeHttpStatus(429)).toBe('rejected');
  });
  it('5xx / 3xx → failed', () => {
    expect(normalizeHttpStatus(500)).toBe('failed');
    expect(normalizeHttpStatus(502)).toBe('failed');
    expect(normalizeHttpStatus(301)).toBe('failed');
  });
});

describe('mapper — extractIntegrationError', () => {
  it.each([
    [401, 'auth_failed'],
    [403, 'auth_failed'],
    [404, 'endpoint_not_found'],
    [413, 'payload_too_large'],
    [429, 'rate_limited'],
    [500, 'provider_error'],
    [502, 'provider_error'],
    [418, 'unknown_error'],
  ])('HTTP %i → code "%s"', (httpStatus, expectedCode) => {
    const err = extractIntegrationError(httpStatus, 'twilio');
    expect(err.code).toBe(expectedCode);
    expect(err.httpStatus).toBe(httpStatus);
    expect(err.message).toContain('twilio');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ADAPTER — AfricasTalkingAdapter.collect
// ══════════════════════════════════════════════════════════════════════════════

describe('AfricasTalkingAdapter.collect', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('happy path status 101 → confirmed + messageId', async () => {
    mockFetchResponse(
      201,
      JSON.stringify({
        SMSMessageData: {
          Message: 'Sent to 1/1',
          Recipients: [
            {
              statusCode: 101,
              status: 'Success',
              number: '+237655000000',
              cost: 'XAF 25',
              messageId: 'ATXid_xyz',
            },
          ],
        },
      }),
    );

    const adapter = new AfricasTalkingAdapter(testSecretResolver);
    const result = await adapter.collect(makeATCollectInput());

    expect(result.status).toBe('confirmed');
    expect(result.providerReference).toBe('ATXid_xyz');
  });

  it('missing apiKey → rejected', async () => {
    const adapter = new AfricasTalkingAdapter(testSecretResolver);
    const result = await adapter.collect(makeATCollectInput({ apiKey: '' }));

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('missing_api_key');
  });

  it('missing username → rejected', async () => {
    const adapter = new AfricasTalkingAdapter(testSecretResolver);
    const result = await adapter.collect(makeATCollectInput({ username: '' }));

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('missing_username');
  });

  it('payload invalide → rejected', async () => {
    const adapter = new AfricasTalkingAdapter(testSecretResolver);
    const result = await adapter.collect(
      makeATCollectInput({ payload: { to: 'not-e164' } }),
    );

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('invalid_payload');
  });

  it('network error → failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    );

    const adapter = new AfricasTalkingAdapter(testSecretResolver);
    const result = await adapter.collect(makeATCollectInput());

    expect(result.status).toBe('failed');
    expect(result.error?.code).toBe('network_or_server_error');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ADAPTER — AfricasTalkingAdapter.verifySignature / status
// ══════════════════════════════════════════════════════════════════════════════

describe('AfricasTalkingAdapter.verifySignature', () => {
  it('retourne TOUJOURS true (pas de signature AT)', () => {
    const adapter = new AfricasTalkingAdapter(testSecretResolver);
    expect(adapter.verifySignature('payload', {}, 'secret')).toBe(true);
    expect(adapter.verifySignature('', {}, '')).toBe(true);
    expect(adapter.verifySignature(Buffer.from('x'), {}, 'y')).toBe(true);
  });
});

describe('AfricasTalkingAdapter.status', () => {
  it('retourne rejected not_supported', async () => {
    const adapter = new AfricasTalkingAdapter(testSecretResolver);
    const result = await adapter.status({
      providerReference: 'ATXid_abc',
      context: makeATCollectInput().context,
      signal: new AbortController().signal,
    });

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('not_supported');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ADAPTER — TwilioAdapter.collect
// ══════════════════════════════════════════════════════════════════════════════

describe('TwilioAdapter.collect', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('happy path status queued → confirmed + sid', async () => {
    mockFetchResponse(
      201,
      JSON.stringify({ sid: 'SMabc123', status: 'queued' }),
    );

    const adapter = new TwilioAdapter(testSecretResolver);
    const result = await adapter.collect(makeTwilioCollectInput());

    expect(result.status).toBe('confirmed');
    expect(result.providerReference).toBe('SMabc123');
  });

  it('missing accountSid → rejected', async () => {
    const adapter = new TwilioAdapter(testSecretResolver);
    const result = await adapter.collect(
      makeTwilioCollectInput({ accountSid: '' }),
    );

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('missing_credentials');
  });

  it('missing fromNumber → rejected', async () => {
    const adapter = new TwilioAdapter(testSecretResolver);
    const result = await adapter.collect(
      makeTwilioCollectInput({ fromNumber: '' }),
    );

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('missing_from_number');
  });

  it('payload invalide → rejected', async () => {
    const adapter = new TwilioAdapter(testSecretResolver);
    const result = await adapter.collect(
      makeTwilioCollectInput({ payload: { to: 'not-e164' } }),
    );

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('invalid_payload');
  });

  it('network error → failed', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    );

    const adapter = new TwilioAdapter(testSecretResolver);
    const result = await adapter.collect(makeTwilioCollectInput());

    expect(result.status).toBe('failed');
    expect(result.error?.code).toBe('network_or_server_error');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ADAPTER — TwilioAdapter.status
// ══════════════════════════════════════════════════════════════════════════════

describe('TwilioAdapter.status', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function makeStatusInput(): {
    providerReference: string;
    context: IntegrationContext;
    signal: AbortSignal;
  } {
    return {
      providerReference: 'SMabc123',
      context: makeTwilioCollectInput().context,
      signal: new AbortController().signal,
    };
  }

  it('delivered → confirmed', async () => {
    mockFetchResponse(200, JSON.stringify({ status: 'delivered' }));

    const adapter = new TwilioAdapter(testSecretResolver);
    const result = await adapter.status(makeStatusInput());

    expect(result.status).toBe('confirmed');
  });

  it('failed → rejected', async () => {
    mockFetchResponse(200, JSON.stringify({ status: 'failed' }));

    const adapter = new TwilioAdapter(testSecretResolver);
    const result = await adapter.status(makeStatusInput());

    expect(result.status).toBe('rejected');
  });

  it('queued → pending', async () => {
    mockFetchResponse(200, JSON.stringify({ status: 'queued' }));

    const adapter = new TwilioAdapter(testSecretResolver);
    const result = await adapter.status(makeStatusInput());

    expect(result.status).toBe('pending');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ADAPTER — TwilioAdapter.verifySignature
// ══════════════════════════════════════════════════════════════════════════════

describe('TwilioAdapter.verifySignature', () => {
  const AUTH_TOKEN = 'test_auth_token_32chars_xxxxxxxxxxxxx';
  const WEBHOOK_URL = 'https://api.guc.cm/v1/webhooks/sms/twilio';

  /**
   * Construit une signature Twilio valide (HMAC-SHA1 sur
   * `<url><sorted_keys_and_values>`).
   */
  function makeValidSignature(params: Record<string, string>): {
    payload: string;
    signature: string;
  } {
    const sortedKeys = Object.keys(params).sort();
    let signedString = WEBHOOK_URL;
    for (const key of sortedKeys) {
      signedString += key + params[key];
    }
    const signature = createHmac('sha1', AUTH_TOKEN)
      .update(signedString, 'utf8')
      .digest('base64');
    return {
      payload: new URLSearchParams(params).toString(),
      signature,
    };
  }

  it('signature valide → true', () => {
    const params = {
      MessageSid: 'SMabc',
      MessageStatus: 'delivered',
      To: '+237655000000',
    };
    const { payload, signature } = makeValidSignature(params);

    const adapter = new TwilioAdapter(testSecretResolver);
    const valid = adapter.verifySignature(
      payload,
      {
        'x-twilio-signature': signature,
        'x-webhook-url': WEBHOOK_URL,
      },
      AUTH_TOKEN,
    );

    expect(valid).toBe(true);
  });

  it('signature invalide → false', () => {
    const adapter = new TwilioAdapter(testSecretResolver);
    const valid = adapter.verifySignature(
      'MessageSid=SMabc&MessageStatus=delivered',
      {
        'x-twilio-signature': 'invalid-signature',
        'x-webhook-url': WEBHOOK_URL,
      },
      AUTH_TOKEN,
    );

    expect(valid).toBe(false);
  });

  it('x-webhook-url manquant → false', () => {
    const adapter = new TwilioAdapter(testSecretResolver);
    const valid = adapter.verifySignature(
      'MessageSid=SMabc',
      { 'x-twilio-signature': 'sig' },
      AUTH_TOKEN,
    );

    expect(valid).toBe(false);
  });

  it('signature Twilio manquante → false', () => {
    const adapter = new TwilioAdapter(testSecretResolver);
    const valid = adapter.verifySignature(
      'MessageSid=SMabc',
      { 'x-webhook-url': WEBHOOK_URL },
      AUTH_TOKEN,
    );

    expect(valid).toBe(false);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ADAPTER — OrangeSmsAdapter (stub V1)
// ══════════════════════════════════════════════════════════════════════════════

describe('OrangeSmsAdapter (stub V1)', () => {
  it('collect → rejected unsupported_provider', async () => {
    const adapter = new OrangeSmsAdapter();
    const result = await adapter.collect(makeATCollectInput());

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('unsupported_provider');
  });

  it('status → rejected not_supported', async () => {
    const adapter = new OrangeSmsAdapter();
    const result = await adapter.status({
      providerReference: 'x',
      context: makeATCollectInput().context,
      signal: new AbortController().signal,
    });

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('not_supported');
  });

  it('verifySignature → false', () => {
    const adapter = new OrangeSmsAdapter();
    expect(adapter.verifySignature('payload', {}, 'secret')).toBe(false);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// HELPERS — isIpInATRanges
// ══════════════════════════════════════════════════════════════════════════════

describe('isIpInATRanges', () => {
  it.each([
    ['52.15.42.1'],
    ['52.15.255.255'],
    ['18.132.10.5'],
    ['18.135.255.255'],
    ['35.177.0.1'],
    ['35.183.255.255'],
  ])('IP %s dans les ranges AT → true', (ip) => {
    expect(isIpInATRanges(ip)).toBe(true);
  });

  it.each([
    ['8.8.8.8'],
    ['127.0.0.1'],
    ['192.168.1.1'],
    ['52.16.0.1'],
    ['35.184.0.1'],
  ])('IP %s hors ranges AT → false', (ip) => {
    expect(isIpInATRanges(ip)).toBe(false);
  });

  it('IPv6-mapped IPv4 (::ffff:52.15.1.2) → true', () => {
    expect(isIpInATRanges('::ffff:52.15.1.2')).toBe(true);
  });

  it('undefined → false (fail-closed)', () => {
    expect(isIpInATRanges(undefined)).toBe(false);
  });

  it('chaîne vide → false', () => {
    expect(isIpInATRanges('')).toBe(false);
  });

  it('IP malformée → false (ne crash pas)', () => {
    expect(isIpInATRanges('not-an-ip')).toBe(false);
  });
});
