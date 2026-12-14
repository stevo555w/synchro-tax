import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import { AppPartnersService } from './app-partners.service';

const ctx: TenantContext = { userId: 'admin-user', organizationIds: [] };

describe('AppPartnersService', () => {
  let repository: {
    deletePending: ReturnType<typeof vi.fn>;
    findById: ReturnType<typeof vi.fn>;
    linkAccount: ReturnType<typeof vi.fn>;
  };
  let users: {
    findByEmail: ReturnType<typeof vi.fn>;
    createSystem: ReturnType<typeof vi.fn>;
  };
  let passwordReset: {
    executeResend: ReturnType<typeof vi.fn>;
    getVerificationDeliveryStatus: ReturnType<typeof vi.fn>;
  };
  let service: AppPartnersService;

  beforeEach(() => {
    repository = {
      deletePending: vi.fn(),
      findById: vi.fn(),
      linkAccount: vi.fn(),
    };
    users = {
      findByEmail: vi.fn(),
      createSystem: vi.fn(),
    };
    passwordReset = {
      executeResend: vi.fn().mockResolvedValue(undefined),
      getVerificationDeliveryStatus: vi.fn().mockResolvedValue('queued'),
    };
    service = new AppPartnersService(
      repository as never,
      users as never,
      passwordReset as never,
      {} as never,
      {} as never,
      {} as never,
    );
  });

  it('marks a newly created invitation account so it can be safely cleaned up later', async () => {
    repository.findById.mockResolvedValue({
      id: 'partner-id',
      contact_email: 'publisher@example.com',
      contact_name: 'Publisher',
      status: 'pending',
      account_user_id: null,
    });
    users.findByEmail.mockResolvedValue(null);
    users.createSystem.mockResolvedValue({
      id: 'user-id',
      status: 'pending_verification',
      emailVerifiedAt: null,
      email: 'publisher@example.com',
    });
    repository.linkAccount.mockResolvedValue({ id: 'partner-id' });

    await service.invite(ctx, 'partner-id');

    expect(repository.linkAccount).toHaveBeenCalledWith(
      ctx,
      'partner-id',
      'user-id',
      true,
    );
  });

  it('does not mark an existing login account as invitation-created', async () => {
    repository.findById.mockResolvedValue({
      id: 'partner-id',
      contact_email: 'publisher@example.com',
      contact_name: 'Publisher',
      status: 'pending',
      account_user_id: null,
    });
    users.findByEmail.mockResolvedValue({
      id: 'existing-user-id',
      status: 'pending_verification',
      emailVerifiedAt: null,
      email: 'publisher@example.com',
    });
    repository.linkAccount.mockResolvedValue({ id: 'partner-id' });

    await service.invite(ctx, 'partner-id');

    expect(repository.linkAccount).toHaveBeenCalledWith(
      ctx,
      'partner-id',
      'existing-user-id',
      false,
    );
    expect(users.createSystem).not.toHaveBeenCalled();
  });

  it('returns the profile and account deletion outcome', async () => {
    repository.deletePending.mockResolvedValue({
      outcome: 'deleted',
      account_deleted: true,
    });

    await expect(service.deletePending(ctx, 'partner-id')).resolves.toEqual({
      deleted: true,
      accountDeleted: true,
    });
  });

  it('rejects deletion when the profile has an application', async () => {
    repository.deletePending.mockResolvedValue({
      outcome: 'has_apps',
      account_deleted: false,
    });

    await expect(
      service.deletePending(ctx, 'partner-id'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects deletion when the partner is no longer pending', async () => {
    repository.deletePending.mockResolvedValue({
      outcome: 'not_pending',
      account_deleted: false,
    });

    await expect(
      service.deletePending(ctx, 'partner-id'),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('returns not found when the profile does not exist', async () => {
    repository.deletePending.mockResolvedValue({
      outcome: 'not_found',
      account_deleted: false,
    });

    await expect(
      service.deletePending(ctx, 'partner-id'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('explains when the database deletion migration has not been applied', async () => {
    repository.deletePending.mockRejectedValue({
      code: '42883',
      message: 'function delete_pending_app_partner(uuid) does not exist',
    });

    await expect(
      service.deletePending(ctx, 'partner-id'),
    ).rejects.toMatchObject({
      status: 503,
      response: expect.objectContaining({
        code: 'platform.app_partner_schema_missing',
      }),
    });
    expect(repository.deletePending).toHaveBeenCalledWith(ctx, 'partner-id');
  });
});
