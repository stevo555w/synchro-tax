/**
 * Rôle : tests unitaires des opérations transactionnelles de
 * `MfaFactorsRepository`, notamment la suppression atomique des secrets
 * Vault à la révocation d'un facteur.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import { MfaFactorsRepository } from './mfa-factors.repository';

const SECRET_REFERENCE = 'vault://123e4567-e89b-42d3-a456-426614174000';
const SECRET_ID = '123e4567-e89b-42d3-a456-426614174000';

describe('MfaFactorsRepository', () => {
  const query = vi.fn();
  const run = vi.fn();
  let repository: MfaFactorsRepository;

  beforeEach(() => {
    query.mockReset();
    run.mockReset();
    run.mockImplementation(
      async (_ctx: TenantContext, callback: (q: unknown) => Promise<unknown>) =>
        callback({ query }),
    );
    repository = new MfaFactorsRepository({ run } as never);
  });

  it('deletes the Vault secret in the same tenant transaction as revoke', async () => {
    query
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'factor-id',
            kind: 'totp',
            label: null,
            secretReference: SECRET_REFERENCE,
            credentialId: null,
            confirmedAt: new Date(),
            lastUsedAt: null,
            createdAt: new Date(),
            revokedAt: new Date(),
          },
        ],
      })
      .mockResolvedValueOnce({ rows: [] });

    const result = await repository.revoke(
      { userId: 'user-id', organizationIds: [] },
      'user-id',
      'factor-id',
    );

    expect(run).toHaveBeenCalledOnce();
    expect(query).toHaveBeenNthCalledWith(
      1,
      expect.stringContaining('UPDATE mfa_factors'),
      ['factor-id', 'user-id'],
    );
    expect(query).toHaveBeenNthCalledWith(
      2,
      'SELECT public.delete_secret($1::uuid)',
      [SECRET_ID],
    );
    expect(result?.secretReference).toBeNull();
  });

  it('does not call Vault when the factor has no Vault reference', async () => {
    query.mockResolvedValueOnce({
      rows: [
        {
          id: 'factor-id',
          kind: 'webauthn',
          label: null,
          secretReference: null,
          credentialId: 'credential-id',
          confirmedAt: null,
          lastUsedAt: null,
          createdAt: new Date(),
          revokedAt: new Date(),
        },
      ],
    });

    await repository.revoke(
      { userId: 'user-id', organizationIds: [] },
      'user-id',
      'factor-id',
    );

    expect(query).toHaveBeenCalledOnce();
  });
});
