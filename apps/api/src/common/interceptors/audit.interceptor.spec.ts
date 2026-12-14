import { describe, expect, it } from 'vitest';

import { deriveAuditAction } from './audit.interceptor';

describe('deriveAuditAction', () => {
  it('uses the access resource instead of the role UUID', () => {
    expect(
      deriveAuditAction({
        method: 'PATCH',
        path: '/v1/access/roles/6728899c-133b-4eab-b2c1-7b20fb1c7d42',
      }),
    ).toBe('roles.update');
  });

  it('keeps the existing organization route convention', () => {
    expect(
      deriveAuditAction({
        method: 'PATCH',
        path: '/v1/organizations/:id/invoices/:invoiceId',
      }),
    ).toBe('invoices.update');
  });

  it('uses a stable platform resource action instead of an organization UUID', () => {
    expect(
      deriveAuditAction({
        method: 'PATCH',
        path: '/v1/platform/organizations/25587356-0183-4ff7-871c-016a55bb3518/marketplace/feature',
      }),
    ).toBe('platform.organizations.update');
  });
});
