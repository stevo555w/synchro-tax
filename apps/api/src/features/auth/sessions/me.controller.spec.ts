/**
 * Rôle : Tests HTTP du `MeController`. Vérifie le câblage DI (services
 * mockés), les validations Zod et les sémantiques HTTP.
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/sessions/me.controller.ts`
 *   - `apps/api/src/features/auth/users/users.service.ts` (mocké)
 *   - `apps/api/src/features/auth/sessions/sessions.service.ts` (mocké)
 *
 * Ressources DB touchées : AUCUNE (services mockés).
 *
 * À respecter :
 *   - Chaque test crée un module Nest isolé (`beforeEach`).
 *   - Un guard de test injecte un contexte minimal (`userId`, `sessionId`).
 *   - `supertest` sur l'adaptateur Express pour valider le HTTP réel.
 *
 * Migrations d'origine : 0002_identity
 */

import { INestApplication, NotFoundException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getOrInitContext } from '../../../common/decorators/current-context.decorator';
import { ResolvePermissionsUseCase } from '../../access/use-cases/resolve-permissions.use-case';
import { OAuthAuthorizeUseCase } from '../use-cases/oauth-authorize.use-case';
import { OAuthListIdentitiesUseCase } from '../use-cases/oauth-list-identities.use-case';
import { ChangePasswordUseCase } from '../use-cases/change-password.use-case';
import { RequestContactChangeUseCase } from '../use-cases/request-contact-change.use-case';
import { VerifyContactChangeUseCase } from '../use-cases/verify-contact-change.use-case';
import { JoinOrganizationUseCase } from '../use-cases/join-organization.use-case';
import { UsersService } from '../users/users.service';
import { MeController } from './me.controller';
import { SessionsService } from './sessions.service';

/**
 * Fabrique une app Nest minimale : contrôleur + services mocked.
 * `SessionGuard` est overridé pour injecter un contexte minimal.
 */
async function createTestApp(): Promise<INestApplication> {
  const users = {
    findById: vi.fn(),
    update: vi.fn(),
  };
  const sessions = {
    listForUser: vi.fn(),
    setCurrentOrganization: vi.fn(),
    revokeSession: vi.fn(),
    revokeAllExceptCurrent: vi.fn(),
  };
  const resolvePermissions = {
    executePlatformForCurrentUserRead: vi
      .fn()
      .mockResolvedValue(
        new Set(['platform.handle_support', 'platform.read_audit']),
      ),
  };
  const moduleRef = await Test.createTestingModule({
    controllers: [MeController],
    providers: [
      { provide: UsersService, useValue: users },
      { provide: SessionsService, useValue: sessions },
      { provide: ChangePasswordUseCase, useValue: {} },
      { provide: OAuthListIdentitiesUseCase, useValue: {} },
      { provide: OAuthAuthorizeUseCase, useValue: {} },
      { provide: ResolvePermissionsUseCase, useValue: resolvePermissions },
      { provide: RequestContactChangeUseCase, useValue: {} },
      { provide: VerifyContactChangeUseCase, useValue: {} },
      { provide: JoinOrganizationUseCase, useValue: { execute: vi.fn() } },
    ],
  }).compile();

  const app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix('v1');
  app.useGlobalGuards({
    canActivate: (context: ExecutionContext) => {
      const req = context.switchToHttp().getRequest();
      Object.assign(getOrInitContext(req), {
        userId: 'user-uuid',
        sessionId: 'current-session',
        organizationIds: [],
      });
      return true;
    },
  });
  await app.init();
  return app;
}

/** Session de test minimale. */
const SAMPLE_SESSION = {
  id: 'session-1',
  ipAddress: '203.0.113.7',
  userAgent: 'Mozilla/5.0',
  createdAt: '2026-06-01T10:00:00.000Z',
  lastSeenAt: '2026-06-02T10:00:00.000Z',
  expiresAt: '2026-07-01T10:00:00.000Z',
  revokedAt: null,
  revocationReason: null,
  deviceId: null,
  organizationId: null,
  isCurrent: true,
};

describe('MeController', () => {
  let app: INestApplication;

  beforeEach(async () => {
    app = await createTestApp();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/me
  // ══════════════════════════════════════════════════════════════════════════

  it('POST /v1/me/business-parties/join délègue le contexte authentifié', async () => {
    const joinOrganization = app.get(JoinOrganizationUseCase);
    (joinOrganization.execute as ReturnType<typeof vi.fn>).mockResolvedValue({
      organizationId: 'org-uuid',
      businessPartyId: 'party-uuid',
      isCustomer: true,
      alreadyJoined: false,
    });

    await request(app.getHttpServer())
      .post('/v1/me/business-parties/join')
      .expect(200)
      .expect({
        organizationId: 'org-uuid',
        businessPartyId: 'party-uuid',
        isCustomer: true,
        alreadyJoined: false,
      });

    expect(joinOrganization.execute).toHaveBeenCalledOnce();
  });

  it('GET /v1/me retourne le profil', async () => {
    const users = app.get(UsersService);
    (users.findById as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'user-uuid',
      fullName: 'Amina Fotso',
      email: 'amina@example.cm',
      status: 'active',
      locale: 'fr',
    });

    const res = await request(app.getHttpServer()).get('/v1/me').expect(200);

    expect(res.body.id).toBe('user-uuid');
    expect(users.findById).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      'user-uuid',
    );
  });

  it('GET /v1/me/platform-permissions retourne les permissions plateforme triées', async () => {
    const resolvePermissions = app.get(ResolvePermissionsUseCase);

    const res = await request(app.getHttpServer())
      .get('/v1/me/platform-permissions')
      .expect(200);

    expect(res.body.permissions).toEqual([
      'platform.handle_support',
      'platform.read_audit',
    ]);
    expect(
      resolvePermissions.executePlatformForCurrentUserRead,
    ).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-uuid' }),
      'user-uuid',
    );
  });

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /v1/me
  // ══════════════════════════════════════════════════════════════════════════

  it('PATCH /v1/me valide le body (champ inconnu rejeté)', async () => {
    await request(app.getHttpServer())
      .patch('/v1/me')
      .send({ status: 'disabled' }) // status interdit en self-service
      .expect(400);
  });

  it('PATCH /v1/me met à jour le profil', async () => {
    const users = app.get(UsersService);
    (users.update as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'user-uuid',
      fullName: 'Amina F.',
      status: 'active',
      locale: 'fr',
    });

    const res = await request(app.getHttpServer())
      .patch('/v1/me')
      .send({ fullName: 'Amina F.' })
      .expect(200);

    expect(res.body.fullName).toBe('Amina F.');
  });

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/me/sessions
  // ══════════════════════════════════════════════════════════════════════════

  it('GET /v1/me/sessions retourne la liste avec isCurrent', async () => {
    const sessions = app.get(SessionsService);
    (sessions.listForUser as ReturnType<typeof vi.fn>).mockResolvedValue([
      SAMPLE_SESSION,
    ]);

    const res = await request(app.getHttpServer())
      .get('/v1/me/sessions')
      .expect(200);

    expect(res.body).toHaveLength(1);
    expect(res.body[0].isCurrent).toBe(true);
    expect(sessions.listForUser).toHaveBeenCalledWith(
      expect.anything(),
      'user-uuid',
      { includeRevoked: false },
      'current-session',
    );
  });

  it('GET /v1/me/sessions transmet includeRevoked=true', async () => {
    const sessions = app.get(SessionsService);
    (sessions.listForUser as ReturnType<typeof vi.fn>).mockResolvedValue([]);

    await request(app.getHttpServer())
      .get('/v1/me/sessions')
      .query({ includeRevoked: 'true' })
      .expect(200);

    expect(sessions.listForUser).toHaveBeenCalledWith(
      expect.anything(),
      'user-uuid',
      { includeRevoked: true },
      'current-session',
    );
  });

  it('PATCH /v1/me/sessions/current/organization valide puis met à jour la session', async () => {
    const sessions = app.get(SessionsService);
    const organizationId = '11111111-1111-4111-8111-111111111111';
    (
      sessions.setCurrentOrganization as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      ...SAMPLE_SESSION,
      organizationId,
    });

    const res = await request(app.getHttpServer())
      .patch('/v1/me/sessions/current/organization')
      .send({ organizationId })
      .expect(200);

    expect(res.body.organizationId).toBe(organizationId);
    expect(sessions.setCurrentOrganization).toHaveBeenCalledWith(
      expect.anything(),
      'user-uuid',
      'current-session',
      { organizationId },
    );
  });

  it('PATCH /v1/me/sessions/current/organization accepte null pour désélectionner', async () => {
    const sessions = app.get(SessionsService);
    (
      sessions.setCurrentOrganization as ReturnType<typeof vi.fn>
    ).mockResolvedValue({
      ...SAMPLE_SESSION,
      organizationId: null,
    });

    const res = await request(app.getHttpServer())
      .patch('/v1/me/sessions/current/organization')
      .send({ organizationId: null })
      .expect(200);

    expect(res.body.organizationId).toBeNull();
    expect(sessions.setCurrentOrganization).toHaveBeenCalledWith(
      expect.anything(),
      'user-uuid',
      'current-session',
      { organizationId: null },
    );
  });

  it('PATCH /v1/me/sessions/current/organization délègue la validation au service', async () => {
    const sessions = app.get(SessionsService);
    (
      sessions.setCurrentOrganization as ReturnType<typeof vi.fn>
    ).mockRejectedValue(new NotFoundException());

    await request(app.getHttpServer())
      .patch('/v1/me/sessions/current/organization')
      .send({ organizationId: '11111111-1111-4111-8111-111111111111' })
      .expect(404);

    expect(sessions.setCurrentOrganization).toHaveBeenCalledWith(
      expect.anything(),
      'user-uuid',
      'current-session',
      { organizationId: '11111111-1111-4111-8111-111111111111' },
    );
  });

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /v1/me/sessions
  // ══════════════════════════════════════════════════════════════════════════

  it('DELETE /v1/me/sessions révoque les autres sessions', async () => {
    const sessions = app.get(SessionsService);
    (
      sessions.revokeAllExceptCurrent as ReturnType<typeof vi.fn>
    ).mockResolvedValue({ revoked: 3 });

    const res = await request(app.getHttpServer())
      .delete('/v1/me/sessions')
      .send({})
      .expect(200);

    expect(res.body.revoked).toBe(3);
  });

  // ══════════════════════════════════════════════════════════════════════════
  // DELETE /v1/me/sessions/:id
  // ══════════════════════════════════════════════════════════════════════════

  it('DELETE /v1/me/sessions/:id révoque une session', async () => {
    const sessionId = '22222222-2222-4222-8222-222222222222';
    const sessions = app.get(SessionsService);
    (sessions.revokeSession as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...SAMPLE_SESSION,
      revokedAt: '2026-06-15T10:00:00.000Z',
      revocationReason: 'user_logout',
    });

    const res = await request(app.getHttpServer())
      .delete(`/v1/me/sessions/${sessionId}`)
      .send({ reason: 'user_logout' })
      .expect(200);

    expect(res.body.revokedAt).not.toBeNull();
    expect(sessions.revokeSession).toHaveBeenCalledWith(
      expect.anything(),
      'user-uuid',
      sessionId,
      { reason: 'user_logout' },
      'current-session',
    );
  });

  it('DELETE /v1/me/sessions/:id valide le motif (min 3 chars)', async () => {
    await request(app.getHttpServer())
      .delete('/v1/me/sessions/x')
      .send({ reason: 'ab' })
      .expect(400);
  });
});
