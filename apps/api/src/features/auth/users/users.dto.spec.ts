import { describe, expect, it } from 'vitest';

import { ListUsersQuerySchema } from './users.dto';

describe('ListUsersQuerySchema roleCode', () => {
  it.each([
    'platform_admin',
    'rules_validator',
    'support_agent',
    'org_admin',
    'none',
  ])('accepts %s', (roleCode) => {
    expect(ListUsersQuerySchema.parse({ roleCode }).roleCode).toBe(roleCode);
  });
});

describe('ListUsersQuerySchema roleScopeKind', () => {
  it.each(['platform', 'organization', 'none'])(
    'accepts %s',
    (roleScopeKind) => {
      expect(ListUsersQuerySchema.parse({ roleScopeKind }).roleScopeKind).toBe(
        roleScopeKind,
      );
    },
  );

  it('rejects unknown scopes', () => {
    expect(() =>
      ListUsersQuerySchema.parse({ roleScopeKind: 'business' }),
    ).toThrow();
  });
});

describe('ListUsersQuerySchema contact verification filters', () => {
  it.each(['emailVerified', 'phoneVerified'] as const)(
    'parses boolean and query-string values for %s',
    (filter) => {
      expect(ListUsersQuerySchema.parse({ [filter]: true })[filter]).toBe(true);
      expect(ListUsersQuerySchema.parse({ [filter]: 'true' })[filter]).toBe(
        true,
      );
      expect(ListUsersQuerySchema.parse({ [filter]: false })[filter]).toBe(
        false,
      );
      expect(ListUsersQuerySchema.parse({ [filter]: 'false' })[filter]).toBe(
        false,
      );
    },
  );
});
