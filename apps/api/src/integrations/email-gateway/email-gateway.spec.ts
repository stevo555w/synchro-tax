/**
 * Rôle : Tests unitaires du mapper email et des 3 adaptateurs.
 *
 * **Suites** :
 *   1. `mapper — toSendGridBody` (5 tests) : happy path, template,
 *      email invalide, tracking default, attachments.
 *   2. `mapper — fromSendGridEvents` (6 tests) : happy path,
 *      group_* ignorés, champs manquants, timestamp invalide,
 *      non-array, événement vide.
 *   3. `mapper — normalizeHttpStatus` (3 tests) : 2xx/4xx/5xx.
 *   4. `mapper — extractIntegrationError` (8 cas) : 401, 403, 404,
 *      413, 429, 500, 502 et statut inconnu.
 *   5. `SendGridAdapter.collect` (7 cas) : envoi normal, expéditeur
 *      Vault par défaut, priorité à l'expéditeur explicite, clé absente,
 *      payload invalide, erreur réseau et HTTP 401.
 *   6. `SendGridAdapter.verifySignature` (4 tests) : signature
 *      valide, invalide, headers manquants, clé invalide.
 *   7. `ResendAdapter` (2 tests) : collect rejected, verifySignature
 *      false.
 *   8. `MailgunAdapter` (2 tests) : idem.
 *
 * ⚠️ **Aucun appel réseau réel** — `globalThis.fetch` mocké via
 *    `vi.stubGlobal('fetch', ...)`.
 *
 * ⚠️ **Clé ECDSA réelle** — pour tester `verifySignature`, on génère
 *    une paire P-256 réelle via `crypto.generateKeyPairSync`. Signe
 *    puis vérifie.
 *
 * Dépend de :
 *   - `./email-gateway.client.js` (SendGridAdapter, ResendAdapter,
 *     MailgunAdapter)
 *   - `./email-gateway.mapper.js` (toSendGridBody, fromSendGridEvents,
 *     normalizeHttpStatus, extractIntegrationError)
 *   - `../integration-adapter.js` (CollectInput, IntegrationContext)
 *   - `node:crypto` (`generateKeyPairSync`, `sign`, `createHmac`)
 *   - `vitest`
 *
 * Ressources DB touchées : AUCUNE.
 */

import {
  generateKeyPairSync,
  sign as cryptoSign,
  createHmac,
} from 'node:crypto';

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from 'vitest';

import type {
  CollectInput,
  IntegrationContext,
} from '../integration-adapter.js';
import type { SecretResolver } from '../../common/secrets/secret-resolver.js';
import {
  MailgunAdapter,
  ResendAdapter,
  SendGridAdapter,
} from './email-gateway.client.js';
import {
  extractIntegrationError,
  fromSendGridEvents,
  normalizeHttpStatus,
  toSendGridBody,
  type EmailPayload,
} from './email-gateway.mapper.js';

/**
 * Construit un resolver Vault de test conforme au contrat partagé.
 *
 * @param resolveSecret Valeur renvoyée par la résolution.
 * @returns Resolver isolé sans accès réseau ni base de données.
 */
function makeTestSecretResolver(
  resolveSecret: (reference: string) => Promise<string> = async (reference) =>
    reference,
): SecretResolver {
  return {
    store: async () => 'vault://123e4567-e89b-42d3-a456-426614174000',
    resolve: resolveSecret,
    delete: async () => undefined,
  };
}

const testSecretResolver = makeTestSecretResolver();

// ══════════════════════════════════════════════════════════════════════════════
// FIXTURES
// ══════════════════════════════════════════════════════════════════════════════

/**
 * Payload GUC minimal pour les tests.
 */
const BASE_PAYLOAD: EmailPayload = {
  to: { email: 'amina@example.cm', name: 'Amina Fotso' },
  from: { email: 'no-reply@guc.cm', name: 'GUC' },
  subject: 'Votre code de vérification',
  html: '<p>Code: <strong>482913</strong></p>',
  text: 'Code: 482913',
};

/**
 * Payload webhook SendGrid valide (3 événements : delivered, bounce, open).
 */
const SENDGRID_EVENTS_VALID = [
  {
    email: 'amina@example.cm',
    timestamp: 1736899200, // 2025-01-15T00:00:00Z
    event: 'delivered',
    sg_event_id: 'evt-uuid-delivered',
    sg_message_id: 'msg-uuid-1.filterdrecv-p3las1-12345',
  },
  {
    email: 'dead@example.cm',
    timestamp: 1736899260,
    event: 'bounce',
    sg_event_id: 'evt-uuid-bounce',
    sg_message_id: 'msg-uuid-2.filterdrecv-p3las1-12345',
    type: 'bounce',
    reason: '550 5.1.1 User unknown',
    bounce_classification: 'Invalid Address',
  },
  {
    email: 'amina@example.cm',
    timestamp: 1736899500,
    event: 'open',
    sg_event_id: 'evt-uuid-open',
    sg_message_id: 'msg-uuid-1.filterdrecv-p3las1-12345',
    useragent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)',
    ip: '203.0.113.42',
  },
];

/**
 * Construit un `CollectInput` avec une connexion SendGrid par défaut.
 */
function makeCollectInput(
  overrides: {
    apiKey?: string;
    baseUrl?: string;
    payload?: unknown;
  } = {},
): CollectInput {
  const connection: IntegrationContext['connection'] = {
    id: 'conn-sendgrid-uuid',
    code: 'sendgrid_live',
    environment: 'production',
    baseUrl: overrides.baseUrl ?? 'https://api.sendgrid.com',
    secretReference: overrides.apiKey ?? 'SG.test.api-key-xxx',
    accessConfirmed: true,
  };

  return {
    payload: (overrides.payload ?? BASE_PAYLOAD) as Readonly<
      Record<string, unknown>
    >,
    context: {
      connection,
      correlationId: 'corr-uuid-12345',
      capability: 'messaging.email.send',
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
      json: async () => JSON.parse(body || '{}'),
    }),
  );
}

// ══════════════════════════════════════════════════════════════════════════════
// MAPPER — toSendGridBody
// ══════════════════════════════════════════════════════════════════════════════

describe('mapper — toSendGridBody', () => {
  it('payload minimal → body valide + content HTML', () => {
    const body = toSendGridBody(BASE_PAYLOAD);

    expect(body.personalizations).toHaveLength(1);
    expect(body.personalizations[0].to[0]).toEqual({
      email: 'amina@example.cm',
      name: 'Amina Fotso',
    });
    expect(body.from).toEqual({
      email: 'no-reply@guc.cm',
      name: 'GUC',
    });
    expect(body.subject).toBe('Votre code de vérification');
    expect(body.content).toEqual([
      { type: 'text/html', value: '<p>Code: <strong>482913</strong></p>' },
      { type: 'text/plain', value: 'Code: 482913' },
    ]);
    expect(body.tracking_settings).toEqual({
      open_tracking: { enable: true },
      click_tracking: { enable: true },
    });
  });

  it('avec templateId → content vide + template_id', () => {
    const body = toSendGridBody({
      ...BASE_PAYLOAD,
      templateId: 'd-abc123',
      templateData: { code: '482913' },
    });

    expect(body.template_id).toBe('d-abc123');
    expect(body.content).toEqual([]);
    expect(body.subject).toBeUndefined();
    expect(body.personalizations[0].dynamic_template_data).toEqual({
      code: '482913',
    });
  });

  it('email destinataire invalide → throw', () => {
    expect(() =>
      toSendGridBody({
        ...BASE_PAYLOAD,
        to: { email: 'not-an-email' },
      }),
    ).toThrow(/Invalid 'to' email/);
  });

  it('tracking explicit off → tracking_settings off', () => {
    const body = toSendGridBody({
      ...BASE_PAYLOAD,
      tracking: { opens: false, clicks: false },
    });

    expect(body.tracking_settings).toEqual({
      open_tracking: { enable: false },
      click_tracking: { enable: false },
    });
  });

  it('attachments → map correctement', () => {
    const body = toSendGridBody({
      ...BASE_PAYLOAD,
      attachments: [
        {
          filename: 'facture.pdf',
          content: 'JVBERi0xLjQK...',
          type: 'application/pdf',
          disposition: 'attachment',
        },
      ],
    });

    expect(body.attachments).toEqual([
      {
        content: 'JVBERi0xLjQK...',
        filename: 'facture.pdf',
        type: 'application/pdf',
        disposition: 'attachment',
      },
    ]);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// MAPPER — fromSendGridEvents
// ══════════════════════════════════════════════════════════════════════════════

describe('mapper — fromSendGridEvents', () => {
  it('batch valide → 3 événements normalisés', () => {
    const events = fromSendGridEvents(SENDGRID_EVENTS_VALID);

    expect(events).toHaveLength(3);
    expect(events![0]).toMatchObject({
      providerEventId: 'evt-uuid-delivered',
      recipient: 'amina@example.cm',
      status: 'delivered',
    });
    expect(events![1]).toMatchObject({
      providerEventId: 'evt-uuid-bounce',
      status: 'bounced',
      reason: '550 5.1.1 User unknown',
      metadata: {
        bounceType: 'hard',
        bounceClassification: 'Invalid Address',
      },
    });
    expect(events![2]).toMatchObject({
      providerEventId: 'evt-uuid-open',
      status: 'opened',
      metadata: {
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)',
        ip: '203.0.113.42',
      },
    });
  });

  it('group_unsubscribe ignoré → 0 événement', () => {
    const events = fromSendGridEvents([
      {
        email: 'amina@example.cm',
        timestamp: 1736899200,
        event: 'group_unsubscribe',
        sg_event_id: 'evt-uuid-grp',
        sg_message_id: 'msg-uuid',
      },
    ]);

    expect(events).toEqual([]);
  });

  it('champs obligatoires manquants (sg_event_id) → skip', () => {
    const events = fromSendGridEvents([
      {
        email: 'amina@example.cm',
        timestamp: 1736899200,
        event: 'delivered',
        sg_message_id: 'msg-uuid',
        // sg_event_id manquant
      },
    ]);

    expect(events).toEqual([]);
  });

  it('timestamp invalide (avant 2020) → skip', () => {
    const events = fromSendGridEvents([
      {
        email: 'amina@example.cm',
        timestamp: 1000000000, // 2001
        event: 'delivered',
        sg_event_id: 'evt-uuid',
        sg_message_id: 'msg-uuid',
      },
    ]);

    expect(events).toEqual([]);
  });

  it('non-array → null', () => {
    expect(fromSendGridEvents({ not: 'array' })).toBeNull();
    expect(fromSendGridEvents('string')).toBeNull();
    expect(fromSendGridEvents(null)).toBeNull();
    expect(fromSendGridEvents(undefined)).toBeNull();
  });

  it('array vide → []', () => {
    expect(fromSendGridEvents([])).toEqual([]);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// MAPPER — normalizeHttpStatus / extractIntegrationError
// ══════════════════════════════════════════════════════════════════════════════

describe('mapper — normalizeHttpStatus', () => {
  it('2xx → confirmed', () => {
    expect(normalizeHttpStatus(200)).toBe('confirmed');
    expect(normalizeHttpStatus(202)).toBe('confirmed');
    expect(normalizeHttpStatus(204)).toBe('confirmed');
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
    const err = extractIntegrationError(httpStatus, 'sendgrid');
    expect(err.code).toBe(expectedCode);
    expect(err.httpStatus).toBe(httpStatus);
    expect(err.message).toContain('sendgrid');
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ADAPTER — SendGridAdapter.collect
// ══════════════════════════════════════════════════════════════════════════════

describe('SendGridAdapter.collect', () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('happy path → confirmed + providerReference = X-Message-Id', async () => {
    mockFetchResponse(202, '', { 'x-message-id': 'msg-id-abc-123' });

    const adapter = new SendGridAdapter(testSecretResolver);
    const result = await adapter.collect(makeCollectInput());

    expect(result.status).toBe('confirmed');
    expect(result.providerReference).toBe('msg-id-abc-123');
    expect(result.metadata).toMatchObject({
      httpStatus: 202,
      messageId: 'msg-id-abc-123',
    });
  });

  it('utilise defaultFrom Vault quand le payload ne fournit pas from', async () => {
    mockFetchResponse(202, '', { 'x-message-id': 'msg-id-default-from' });
    const adapter = new SendGridAdapter(
      makeTestSecretResolver(async () =>
        JSON.stringify({
          apiKey: 'SG.test.api-key',
          defaultFrom: { email: 'vault@guc.cm', name: 'GUC Vault' },
        }),
      ),
    );
    const payload = {
      to: BASE_PAYLOAD.to,
      subject: BASE_PAYLOAD.subject,
      html: BASE_PAYLOAD.html,
    };

    const result = await adapter.collect(makeCollectInput({ payload }));
    const request = vi.mocked(fetch).mock.calls[0]?.[1];
    const sentBody =
      typeof request?.body === 'string' ? JSON.parse(request.body) : null;

    expect(result.status).toBe('confirmed');
    expect(sentBody?.from).toEqual({
      email: 'vault@guc.cm',
      name: 'GUC Vault',
    });
  });

  it("préserve l'expéditeur du payload devant defaultFrom Vault", async () => {
    mockFetchResponse(202, '', { 'x-message-id': 'msg-id-explicit-from' });
    const adapter = new SendGridAdapter(
      makeTestSecretResolver(async () =>
        JSON.stringify({
          apiKey: 'SG.test.api-key',
          defaultFrom: { email: 'vault@guc.cm', name: 'GUC Vault' },
        }),
      ),
    );

    const result = await adapter.collect(
      makeCollectInput({
        payload: {
          ...BASE_PAYLOAD,
          from: { email: 'billing@guc.cm', name: 'GUC Billing' },
        },
      }),
    );
    const request = vi.mocked(fetch).mock.calls[0]?.[1];
    const sentBody =
      typeof request?.body === 'string' ? JSON.parse(request.body) : null;

    expect(result.status).toBe('confirmed');
    expect(sentBody?.from).toEqual({
      email: 'billing@guc.cm',
      name: 'GUC Billing',
    });
  });

  it('API key absente → rejected missing_api_key', async () => {
    const adapter = new SendGridAdapter(testSecretResolver);
    const result = await adapter.collect(makeCollectInput({ apiKey: '' }));

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('missing_api_key');
  });

  it('payload invalide (pas de subject) → rejected invalid_payload', async () => {
    const adapter = new SendGridAdapter(testSecretResolver);
    const result = await adapter.collect(
      makeCollectInput({
        payload: {
          to: { email: 'x@example.cm' },
          from: { email: 'no-reply@guc.cm' },
          // subject et html manquants
        },
      }),
    );

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('invalid_payload');
  });

  it('network error → failed network_error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    );

    const adapter = new SendGridAdapter(testSecretResolver);
    const result = await adapter.collect(makeCollectInput());

    expect(result.status).toBe('failed');
    expect(result.error?.code).toBe('network_error');
  });

  it('HTTP 401 → rejected auth_failed', async () => {
    mockFetchResponse(401, '');

    const adapter = new SendGridAdapter(testSecretResolver);
    const result = await adapter.collect(makeCollectInput());

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('auth_failed');
    expect(result.error?.httpStatus).toBe(401);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// ADAPTER — SendGridAdapter.verifySignature (ECDSA P-256 réelle)
// ══════════════════════════════════════════════════════════════════════════════

describe('SendGridAdapter.verifySignature', () => {
  // Génère une paire de clés P-256 réelle pour les tests
  const { privateKey, publicKey } = generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

  /**
   * Construit une signature ECDSA valide pour un payload + timestamp
   * donnés (reproduit l'algorithme SendGrid).
   */
  function makeValidSignature(timestamp: string, payload: string): string {
    const signedPayload = Buffer.concat([
      Buffer.from(timestamp, 'utf8'),
      Buffer.from(payload, 'utf8'),
    ]);
    return cryptoSign('sha256', signedPayload, privateKey).toString('base64');
  }

  it('signature valide → true', () => {
    const timestamp = '1736899200';
    const payload = JSON.stringify(SENDGRID_EVENTS_VALID);
    const signature = makeValidSignature(timestamp, payload);

    const adapter = new SendGridAdapter(testSecretResolver);
    const valid = adapter.verifySignature(
      payload,
      {
        'x-twilio-email-event-webhook-signature': signature,
        'x-twilio-email-event-webhook-timestamp': timestamp,
      },
      publicKey,
    );

    expect(valid).toBe(true);
  });

  it('signature invalide → false', () => {
    const timestamp = '1736899200';
    const payload = JSON.stringify(SENDGRID_EVENTS_VALID);

    const adapter = new SendGridAdapter(testSecretResolver);
    const valid = adapter.verifySignature(
      payload,
      {
        'x-twilio-email-event-webhook-signature': 'invalid-base64-sig',
        'x-twilio-email-event-webhook-timestamp': timestamp,
      },
      publicKey,
    );

    expect(valid).toBe(false);
  });

  it('headers manquants → false', () => {
    const adapter = new SendGridAdapter(testSecretResolver);
    expect(adapter.verifySignature('payload', {}, publicKey)).toBe(false);
    expect(
      adapter.verifySignature(
        'payload',
        { 'x-twilio-email-event-webhook-timestamp': '1234' },
        publicKey,
      ),
    ).toBe(false);
    expect(
      adapter.verifySignature(
        'payload',
        { 'x-twilio-email-event-webhook-signature': 'sig' },
        publicKey,
      ),
    ).toBe(false);
  });

  it('clé publique invalide → false', () => {
    const timestamp = '1736899200';
    const payload = 'test-payload';
    const signature = makeValidSignature(timestamp, payload);

    const adapter = new SendGridAdapter(testSecretResolver);
    const valid = adapter.verifySignature(
      payload,
      {
        'x-twilio-email-event-webhook-signature': signature,
        'x-twilio-email-event-webhook-timestamp': timestamp,
      },
      'not-a-valid-pem',
    );

    expect(valid).toBe(false);
  });
});

// ══════════════════════════════════════════════════════════════════════════════
// MAILGUN — V1 (production) — collect / status / verifySignature
// ══════════════════════════════════════════════════════════════════════════════

describe('MailgunAdapter (V1 — production)', () => {
  const MAILGUN_SECRET_JSON = JSON.stringify({
    apiKey: 'key-TEST1234567890',
    domain: 'sandbox-test.mailgun.org',
    defaultFrom: {
      email: 'postmaster@sandbox-test.mailgun.org',
      name: 'GUC Test',
    },
    webhookSigningKey: 'key-SIGNINGTEST',
  });

  /**
   * Construit un `MailgunAdapter` avec un `SecretResolver` mocké
   * qui retourne le JSON secret donné.
   */
  function makeAdapter(secretJson: string | null = MAILGUN_SECRET_JSON): {
    adapter: MailgunAdapter;
    resolver: { resolve: Mock };
  } {
    const resolver = {
      resolve: vi.fn().mockResolvedValue(secretJson ?? ''),
    };
    return {
      adapter: new MailgunAdapter(resolver as unknown as SecretResolver),
      resolver,
    };
  }

  /**
   * Construit un `CollectInput` valide pour Mailgun — base
   * `makeCollectInput()` + override `secretReference` + `baseUrl`.
   */
  function makeMailgunInput(
    overrides: {
      payload?: Record<string, unknown>;
      secretReference?: string | null;
    } = {},
  ): CollectInput {
    const base = makeCollectInput();
    return {
      ...base,
      payload: overrides.payload ?? base.payload,
      context: {
        ...base.context,
        connection: {
          ...base.context.connection,
          baseUrl: 'https://api.mailgun.net',
          secretReference:
            overrides.secretReference === undefined
              ? 'vault://mailgun-test'
              : overrides.secretReference,
        },
      },
    };
  }

  /**
   * Mock global `fetch` — retourne le body JSON fourni avec le
   * status HTTP spécifié.
   */
  function mockFetchJson(httpStatus: number, jsonBody: unknown): Mock {
    const mock = vi.fn().mockResolvedValue({
      status: httpStatus,
      headers: new Map<string, string>(),
      json: vi.fn().mockResolvedValue(jsonBody),
    });
    vi.stubGlobal('fetch', mock);
    return mock;
  }

  // ── collect : succès form-urlencoded (sans attachments) ────────────
  it('collect — succès sans attachments → confirmed + id strippé', async () => {
    const { adapter } = makeAdapter();
    const fetchMock = mockFetchJson(200, {
      id: '<20260101.abc@sandbox-test.mailgun.org>',
      message: 'Queued. Thank you.',
    });

    const result = await adapter.collect(makeMailgunInput());

    expect(result.status).toBe('confirmed');
    expect(result.providerReference).toBe(
      '20260101.abc@sandbox-test.mailgun.org',
    );
    expect(result.metadata).toMatchObject({
      domain: 'sandbox-test.mailgun.org',
      attachmentsCount: 0,
      requestMode: 'form-urlencoded',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Vérifie le body form-urlencoded (pas JSON)
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe(
      'application/x-www-form-urlencoded',
    );
    expect(typeof init.body).toBe('string');
  });

  // ── collect : succès multipart (avec attachments) ──────────────────
  it('collect — succès avec attachments → multipart FormData', async () => {
    const { adapter } = makeAdapter();
    const fetchMock = mockFetchJson(200, {
      id: '<20260101.xyz@sandbox-test.mailgun.org>',
      message: 'Queued.',
    });

    const input = makeMailgunInput({
      payload: {
        ...makeMailgunInput().payload,
        attachments: [
          {
            filename: 'facture.pdf',
            content: Buffer.from('fake-pdf').toString('base64'),
            type: 'application/pdf',
          },
        ],
      },
    });

    const result = await adapter.collect(input);

    expect(result.status).toBe('confirmed');
    expect(result.metadata).toMatchObject({
      attachmentsCount: 1,
      requestMode: 'multipart',
    });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBeInstanceOf(FormData);
    // ⚠️ Content-Type NE DOIT PAS être posé manuellement pour multipart
    expect(
      (init.headers as Record<string, string>)['Content-Type'],
    ).toBeUndefined();
  });

  // ── collect : missing apiKey ───────────────────────────────────────
  it('collect — apiKey absent → rejected missing_api_key', async () => {
    const { adapter } = makeAdapter(
      JSON.stringify({
        domain: 'sandbox-test.mailgun.org',
      }),
    );

    const result = await adapter.collect(makeMailgunInput());

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('missing_api_key');
  });

  // ── collect : missing domain ───────────────────────────────────────
  it('collect — domain absent → rejected missing_domain', async () => {
    const { adapter } = makeAdapter(
      JSON.stringify({
        apiKey: 'key-TEST',
      }),
    );

    const result = await adapter.collect(makeMailgunInput());

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('missing_domain');
  });

  // ── collect : secret legacy (non JSON) → rejected ─────────────────
  it('collect — secret non-JSON → rejected missing_api_key', async () => {
    const { adapter } = makeAdapter('not-json-at-all');

    const result = await adapter.collect(makeMailgunInput());

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('missing_api_key');
  });

  // ── collect : invalid payload ─────────────────────────────────────
  it('collect — payload invalide → rejected invalid_payload', async () => {
    const { adapter } = makeAdapter();

    const result = await adapter.collect(
      makeMailgunInput({ payload: { to: {}, subject: 'x' } }),
    );

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('invalid_payload');
  });

  // ── collect : defaultFrom appliqué si from absent ─────────────────
  it('collect — defaultFrom appliqué quand payload.from absent', async () => {
    const { adapter } = makeAdapter();
    const fetchMock = mockFetchJson(200, {
      id: '<abc@domain>',
      message: 'Queued.',
    });

    const base = makeMailgunInput();
    const result = await adapter.collect({
      ...base,
      payload: {
        ...base.payload,
        from: undefined,
      },
    });

    expect(result.status).toBe('confirmed');
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const body = init.body as string;
    expect(body).toContain(
      encodeURIComponent('postmaster@sandbox-test.mailgun.org'),
    );
  });

  // ── collect : HTTP 400 → rejected ─────────────────────────────────
  it('collect — HTTP 400 → rejected', async () => {
    const { adapter } = makeAdapter();
    mockFetchJson(400, { message: 'Bad request' });

    const result = await adapter.collect(makeMailgunInput());

    expect(result.status).toBe('rejected');
    expect(result.error?.httpStatus).toBe(400);
  });

  // ── collect : HTTP 500 → failed ───────────────────────────────────
  it('collect — HTTP 500 → failed', async () => {
    const { adapter } = makeAdapter();
    mockFetchJson(500, { message: 'Internal' });

    const result = await adapter.collect(makeMailgunInput());

    expect(result.status).toBe('failed');
    expect(result.error?.httpStatus).toBe(500);
  });

  // ── collect : 200 mais body invalide → failed ─────────────────────
  it('collect — 200 body invalide → failed invalid_response', async () => {
    const { adapter } = makeAdapter();
    mockFetchJson(200, { message: 'Queued.' }); // pas de `id`

    const result = await adapter.collect(makeMailgunInput());

    expect(result.status).toBe('failed');
    expect(result.error?.code).toBe('invalid_response');
  });

  // ── collect : network error → failed ──────────────────────────────
  it('collect — network error → failed network_error', async () => {
    const { adapter } = makeAdapter();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new Error('ECONNREFUSED')),
    );

    const result = await adapter.collect(makeMailgunInput());

    expect(result.status).toBe('failed');
    expect(result.error?.code).toBe('network_error');
  });

  // ── status ────────────────────────────────────────────────────────
  it('status → rejected not_supported', async () => {
    const { adapter } = makeAdapter();

    const result = await adapter.status({
      providerReference: 'abc',
      context: makeMailgunInput().context,
      signal: new AbortController().signal,
    });

    expect(result.status).toBe('rejected');
    expect(result.error?.code).toBe('not_supported');
  });

  // ── verifySignature : HMAC valide ─────────────────────────────────
  it('verifySignature — HMAC valide → true', () => {
    const { adapter } = makeAdapter();
    const signingKey = 'key-SIGNINGTEST';
    const timestamp = '1700000000';
    const token = 'abc123token';

    const hmac = createHmac('sha256', signingKey);
    hmac.update(timestamp + token);
    const signature = hmac.digest('hex');

    const payload = JSON.stringify({
      signature: { timestamp, token, signature },
      'event-data': { event: 'delivered' },
    });

    expect(adapter.verifySignature(payload, {}, signingKey)).toBe(true);
  });

  // ── verifySignature : HMAC invalide ───────────────────────────────
  it('verifySignature — HMAC invalide → false', () => {
    const { adapter } = makeAdapter();
    const payload = JSON.stringify({
      signature: {
        timestamp: '1700000000',
        token: 'abc',
        signature: 'deadbeef'.repeat(8),
      },
      'event-data': { event: 'delivered' },
    });

    expect(adapter.verifySignature(payload, {}, 'key-SIGNINGTEST')).toBe(false);
  });

  // ── verifySignature : signature absente ───────────────────────────
  it('verifySignature — signature absente → false', () => {
    const { adapter } = makeAdapter();
    const payload = JSON.stringify({
      'event-data': { event: 'delivered' },
    });

    expect(adapter.verifySignature(payload, {}, 'key-SIGNINGTEST')).toBe(false);
  });

  // ── verifySignature : secret vide ─────────────────────────────────
  it('verifySignature — secret vide → false', () => {
    const { adapter } = makeAdapter();
    const payload = JSON.stringify({
      signature: { timestamp: '1', token: 't', signature: 'abc' },
      'event-data': {},
    });

    expect(adapter.verifySignature(payload, {}, '')).toBe(false);
  });

  // ── verifySignature : body non-JSON ───────────────────────────────
  it('verifySignature — body non-JSON → false', () => {
    const { adapter } = makeAdapter();

    expect(adapter.verifySignature('not-json', {}, 'key-SIGNINGTEST')).toBe(
      false,
    );
  });
});
