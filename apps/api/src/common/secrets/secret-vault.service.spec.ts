/**
 * Rôle : tests unitaires du client Supabase Vault partagé.
 *
 * Vérifie le contrat de validation, les appels SQL paramétrés et la
 * normalisation des erreurs sans nécessiter PostgreSQL ni Supabase.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { SecretResolutionError } from './secret-resolver.js';
import { SecretVaultService } from './secret-vault.service.js';

const SECRET_ID = '123e4567-e89b-42d3-a456-426614174000';
const SECRET_REFERENCE = `vault://${SECRET_ID}`;

describe('SecretVaultService', () => {
  const query = vi.fn();
  let service: SecretVaultService;

  beforeEach(() => {
    query.mockReset();
    service = new SecretVaultService({ query } as never);
  });

  it('stores the plaintext only in a parameterized Vault call', async () => {
    query.mockResolvedValue({ rows: [{ secret_id: SECRET_ID }] });

    await expect(
      service.store('private-value', 'provider-api-key', 'Provider API key'),
    ).resolves.toBe(SECRET_REFERENCE);

    expect(query).toHaveBeenCalledWith(
      'SELECT public.store_secret($1, $2, $3) AS secret_id',
      ['private-value', 'provider-api-key', 'Provider API key'],
    );
  });

  it('rejects invalid metadata without querying the database', async () => {
    await expect(
      service.store('', 'name', 'description'),
    ).rejects.toMatchObject({ code: 'secret_reference_invalid' });

    expect(query).not.toHaveBeenCalled();
  });

  it('resolves a valid opaque reference using its UUID parameter', async () => {
    query.mockResolvedValue({ rows: [{ secret: 'private-value' }] });

    await expect(service.resolve(SECRET_REFERENCE)).resolves.toBe(
      'private-value',
    );
    expect(query).toHaveBeenCalledWith(
      'SELECT public.resolve_secret($1::uuid) AS secret',
      [SECRET_ID],
    );
  });

  it('rejects a malformed reference before querying the database', async () => {
    await expect(service.resolve('vault://not-an-id')).rejects.toBeInstanceOf(
      SecretResolutionError,
    );

    expect(query).not.toHaveBeenCalled();
  });

  it('distinguishes a missing secret from a database outage', async () => {
    query.mockResolvedValue({ rows: [{ secret: null }] });
    await expect(service.resolve(SECRET_REFERENCE)).rejects.toMatchObject({
      code: 'secret_not_found',
    });

    query.mockRejectedValue(new Error('database connection details'));
    await expect(service.resolve(SECRET_REFERENCE)).rejects.toMatchObject({
      code: 'secret_vault_unavailable',
    });
  });

  it('deletes a secret by UUID without interpolating the reference', async () => {
    query.mockResolvedValue({ rows: [] });

    await expect(service.delete(SECRET_REFERENCE)).resolves.toBeUndefined();
    expect(query).toHaveBeenCalledWith(
      'SELECT public.delete_secret($1::uuid)',
      [SECRET_ID],
    );
  });
});
