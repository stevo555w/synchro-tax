import { createHmac } from 'node:crypto';

import type { Request } from 'express';
import { describe, expect, it, vi } from 'vitest';

import type { SecretResolver } from '../../common/secrets/secret-resolver.js';
import type {
  TenantContext,
  TenantContextRunner,
  TenantQuery,
} from '../../database/tenant-context.js';
import { MailgunAdapter } from './email-gateway.client.js';
import { EmailWebhookController } from './email-gateway.webhook.controller.js';

describe('EmailWebhookController — Mailgun', () => {
  it('uses webhookSigningKey from the Vault secret to verify and persist an event', async () => {
    const signingKey = 'mailgun-webhook-signing-key';
    const timestamp = '1794227000';
    const token = 'mailgun-event-token';
    const signature = createHmac('sha256', signingKey)
      .update(timestamp + token)
      .digest('hex');
    const body = {
      signature: { timestamp, token, signature },
      'event-data': {
        event: 'delivered',
        id: 'mailgun-event-id',
        timestamp: 1794227000,
        recipient: 'amina@example.cm',
        message: { headers: { 'message-id': '<mailgun-message-id>' } },
      },
    };
    const connectionSecret = JSON.stringify({
      apiKey: 'mailgun-api-key-is-not-the-webhook-key',
      domain: 'sandbox-test.mailgun.org',
      webhookSigningKey: signingKey,
    });

    const query = {
      query: vi.fn(async (sql: string) =>
        sql.includes('FROM integration_connections')
          ? {
              rows: [
                {
                  id: 'connection-id',
                  secret_reference: 'vault://mailgun-connection',
                  access_confirmed: true,
                },
              ],
              rowCount: 1,
            }
          : { rows: [], rowCount: 1 },
      ),
    } as unknown as TenantQuery;
    const runner = {
      run: async (
        _ctx: TenantContext,
        operation: (transaction: TenantQuery) => Promise<unknown>,
      ) => operation(query),
    } as unknown as TenantContextRunner;
    const secretResolver: SecretResolver = {
      store: async () => 'vault://stored-secret',
      resolve: async () => connectionSecret,
      delete: async () => undefined,
    };
    const adapter = new MailgunAdapter(secretResolver);
    const controller = new EmailWebhookController(runner, secretResolver, [
      adapter,
    ]);

    const response = await controller.handle('mailgun', {
      rawBody: Buffer.from(JSON.stringify(body)),
      headers: {},
    } as Request);

    expect(response).toEqual({ received: true, processed: 1, total: 1 });
    expect(query.query).toHaveBeenCalledTimes(2);
    const insertCall = vi.mocked(query.query).mock.calls[1];
    expect(insertCall[0].replace(/\s+/g, ' ')).toContain(
      '(connection_id, provider_event_id, event_type, signature_verified, payload, received_at)',
    );
    expect(insertCall[0]).toContain(
      'ON CONFLICT (connection_id, provider_event_id) DO NOTHING',
    );
    expect(insertCall[1]).toEqual(
      expect.arrayContaining([
        'connection-id',
        'mailgun-event-id',
        'delivered',
      ]),
    );
  });
});
