/**
 * Rôle : Tests d'intégration du `PlatformUsersController`. Vérifie :
 *   - DI + guards + Zod pipe + service interconnectés
 *   - mapping des erreurs métier en HTTP (404, 409, 400)
 *   - endpoints et leurs sémantiques (idempotence, 404, 409)
 *
 * Strategy : `Test.createTestingModule` avec `UsersService` **mocked**
 * et `PlatformRoleGuard` **overridden** (`overrideGuard`). On teste le
 * câblage HTTP, pas le service (couvert par `users.service.spec.ts`).
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/users/users.controller.ts`
 *   - `apps/api/src/features/auth/users/users.service.ts` (mocked)
 *
 * Ressources DB touchées : AUCUNE (service mocked).
 *
 * À respecter :
 *   - Chaque test crée un module Nest isolé (`beforeEach`).
 *   - `overrideGuard(SessionGuard)` — `SessionGuard` est global via
 *     `APP_GUARD`, on l'override pour laisser passer.
 *   - `overrideGuard(PlatformRoleGuard)` — idem.
 *   - Requêtes HTTP simulées via `supertest` (adapter Express).
 *   - Pas d'assertion sur le SQL — couvert par les tests d'intégration
 *     DB (à générer séparément).
 *
 * Migrations d'origine : 0002_identity
 */

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { PlatformRoleGuard } from '../../../common/guards/platform-role.guard';
import { SessionGuard } from '../../../common/guards/session.guard';
import { ProblemDetailsFilter } from '../../../common/filters/problem-details.filter';
import { getOrInitContext } from '../../../common/decorators/current-context.decorator';
import { PlatformUsersController } from './users.controller';
import { UsersService } from './users.service';
import { SessionsService } from '../sessions/sessions.service';
import { UserConsentsService } from '../consents/consents.service';
import { DevicesService } from '../devices/devices.service';
import { MfaFactorsService } from '../mfa-factors/mfa-factors.service';
import { OAuthListIdentitiesUseCase } from '../use-cases/oauth-list-identities.use-case';

/**
 * Fabrique une app Nest minimale : controller + service mocked.
 * Les guards sont overridés pour ne pas dépendre du contexte RLS.
 */
async function createTestApp(
  overrides: Partial<Record<keyof UsersService, unknown>> = {},
): Promise<INestApplication> {
  const svc = {
    findById: vi.fn(),
    list: vi.fn(),
    listUserPermissions: vi.fn(),
    update: vi.fn(),
    changeStatus: vi.fn(),
    anonymize: vi.fn(),
    ...overrides,
  };
  const sessions = {
    listForUser: vi.fn(),
    findSessionForUser: vi.fn(),
  };
  const consents = { listConsents: vi.fn() };
  const devices = { listForUser: vi.fn() };
  const mfaFactors = { listForUser: vi.fn() };
  const oauthIdentities = { executeForUser: vi.fn() };

  const moduleRef = await Test.createTestingModule({
    controllers: [PlatformUsersController],
    providers: [
      { provide: UsersService, useValue: svc },
      { provide: SessionsService, useValue: sessions },
      { provide: UserConsentsService, useValue: consents },
      { provide: DevicesService, useValue: devices },
      { provide: MfaFactorsService, useValue: mfaFactors },
      { provide: OAuthListIdentitiesUseCase, useValue: oauthIdentities },
    ],
  })
    .overrideGuard(SessionGuard)
    .useValue({
      canActivate: (context: {
        switchToHttp: () => { getRequest: () => import('express').Request };
      }) => {
        getOrInitContext(context.switchToHttp().getRequest());
        return true;
      },
    })
    .overrideGuard(PlatformRoleGuard)
    .useValue({ canActivate: () => true })
    .compile();

  const app = moduleRef.createNestApplication({ logger: false });
  app.setGlobalPrefix('v1');
  app.use(
    (
      req: import('express').Request,
      _res: import('express').Response,
      next: () => void,
    ) => {
      getOrInitContext(req);
      next();
    },
  );
  app.useGlobalFilters(
    new ProblemDetailsFilter(
      { get: () => 'test' } as never,
      {
        getDefaultLocale: () => 'fr',
        getSupportedLocales: () => ['fr'],
        translateOrNull: () => null,
      } as never,
    ),
  );
  await app.init();
  return app;
}

const SAMPLE_USER = {
  id: '11111111-1111-4111-8111-111111111111',
  fullName: 'Amina Fotso',
  email: 'amina@example.cm',
  emailVerifiedAt: '2026-01-01T00:00:00.000Z',
  phoneE164: '+237655000000',
  phoneVerifiedAt: '2026-01-01T00:00:00.000Z',
  status: 'active',
  locale: 'fr',
  lastLoginAt: null,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2026-06-01T00:00:00.000Z',
  anonymizedAt: null,
  platformRoles: ['platform_admin'],
  organizationRoles: [],
};

describe('PlatformUsersController (HTTP)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    app = await createTestApp();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // GET /
  // ══════════════════════════════════════════════════════════════════════════

  it('GET / retourne 200 + liste', async () => {
    const svc = app.get(UsersService);
    (svc.list as ReturnType<typeof vi.fn>).mockResolvedValue({
      items: [SAMPLE_USER],
      nextCursor: 'abc',
    });

    const res = await request(app.getHttpServer())
      .get('/v1/platform/users')
      .query({ limit: 50 })
      .expect(200);

    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].id).toBe(SAMPLE_USER.id);
    expect(res.body.nextCursor).toBe('abc');
  });

  it('GET / valide le query (limit hors borne → 400)', async () => {
    await request(app.getHttpServer())
      .get('/v1/platform/users')
      .query({ limit: 500 })
      .expect(400);
  });

  it('GET / transmet le scope de rôle demandé au service', async () => {
    const svc = app.get(UsersService);
    (svc.list as ReturnType<typeof vi.fn>).mockResolvedValue({
      items: [],
      nextCursor: null,
    });

    await request(app.getHttpServer())
      .get('/v1/platform/users')
      .query({ roleScopeKind: 'organization' })
      .expect(200);

    expect(svc.list).toHaveBeenCalledWith(
      expect.objectContaining({ userId: null }),
      expect.objectContaining({ roleScopeKind: 'organization' }),
    );
  });

  // ══════════════════════════════════════════════════════════════════════════
  // GET /:id
  // ══════════════════════════════════════════════════════════════════════════

  it('GET /:id retourne 200 avec la fiche', async () => {
    const svc = app.get(UsersService);
    (svc.findById as ReturnType<typeof vi.fn>).mockResolvedValue(SAMPLE_USER);

    const res = await request(app.getHttpServer())
      .get(`/v1/platform/users/${SAMPLE_USER.id}`)
      .expect(200);

    expect(res.body.id).toBe(SAMPLE_USER.id);
    expect(res.body.platformRoles).toEqual(['platform_admin']);
  });

  it('GET /:id retourne 404 si introuvable', async () => {
    const svc = app.get(UsersService);
    (svc.findById as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const { NotFoundException } = require('@nestjs/common');
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Utilisateur introuvable',
        status: 404,
        code: 'users.not_found',
      });
    });

    const res = await request(app.getHttpServer())
      .get(`/v1/platform/users/${SAMPLE_USER.id}`)
      .expect(404);

    expect(res.headers['content-type']).toMatch(/problem\+json/);
    expect(res.body.status).toBe(404);
  });

  it('GET /:id/permissions retourne les attributions et permissions effectives', async () => {
    const svc = app.get(UsersService);
    const permissions = {
      items: [
        {
          assignmentId: 'grant-uuid',
          source: 'organization',
          membershipId: 'membership-uuid',
          permissions: [
            {
              code: 'organization.manage',
              description: 'Gérer l’organisation',
            },
          ],
        },
      ],
    };
    (svc.listUserPermissions as ReturnType<typeof vi.fn>).mockResolvedValue(
      permissions,
    );

    const res = await request(app.getHttpServer())
      .get(`/v1/platform/users/${SAMPLE_USER.id}/permissions`)
      .expect(200);

    expect(res.body).toEqual(permissions);
    expect(svc.listUserPermissions).toHaveBeenCalledWith(
      expect.objectContaining({ userId: null }),
      SAMPLE_USER.id,
    );
  });

  it('GET /:id/sessions liste uniquement le compte demandé', async () => {
    const sessions = app.get(SessionsService);
    const session = {
      id: '22222222-2222-4222-8222-222222222222',
      isCurrent: false,
    };
    (sessions.listForUser as ReturnType<typeof vi.fn>).mockResolvedValue([
      session,
    ]);

    const res = await request(app.getHttpServer())
      .get(`/v1/platform/users/${SAMPLE_USER.id}/sessions`)
      .expect(200);

    expect(res.body).toEqual([session]);
    expect(sessions.listForUser).toHaveBeenCalledWith(
      expect.objectContaining({ userId: null }),
      SAMPLE_USER.id,
      { includeRevoked: false },
      null,
    );
  });

  it('GET /:id/sessions/:sessionId renvoie la session ciblée', async () => {
    const sessions = app.get(SessionsService);
    const session = {
      id: '22222222-2222-4222-8222-222222222222',
      isCurrent: false,
    };
    (sessions.findSessionForUser as ReturnType<typeof vi.fn>).mockResolvedValue(
      session,
    );

    const res = await request(app.getHttpServer())
      .get(`/v1/platform/users/${SAMPLE_USER.id}/sessions/${session.id}`)
      .expect(200);

    expect(res.body).toEqual(session);
    expect(sessions.findSessionForUser).toHaveBeenCalledWith(
      expect.anything(),
      SAMPLE_USER.id,
      session.id,
    );
  });

  it('GET /:id/consents renvoie les consentements du compte', async () => {
    const consents = app.get(UserConsentsService);
    (consents.listConsents as ReturnType<typeof vi.fn>).mockResolvedValue([
      { consent: 'terms_of_use', status: 'up_to_date', history: [] },
    ]);

    const res = await request(app.getHttpServer())
      .get(`/v1/platform/users/${SAMPLE_USER.id}/consents`)
      .expect(200);

    expect(res.body.items).toHaveLength(1);
    expect(consents.listConsents).toHaveBeenCalledWith(
      expect.anything(),
      SAMPLE_USER.id,
    );
  });

  it('GET /:id/oauth-identities renvoie un objet contenant items', async () => {
    const users = app.get(UsersService);
    const oauthIdentities = app.get(OAuthListIdentitiesUseCase);
    (users.findById as ReturnType<typeof vi.fn>).mockResolvedValue(SAMPLE_USER);
    (
      oauthIdentities.executeForUser as ReturnType<typeof vi.fn>
    ).mockResolvedValue({ items: [] });

    const res = await request(app.getHttpServer())
      .get(`/v1/platform/users/${SAMPLE_USER.id}/oauth-identities`)
      .expect(200);

    expect(res.body).toEqual({ items: [] });
    expect(oauthIdentities.executeForUser).toHaveBeenCalledWith(
      expect.objectContaining({ userId: null }),
      SAMPLE_USER.id,
    );
  });

  // ══════════════════════════════════════════════════════════════════════════
  // PATCH /:id
  // ══════════════════════════════════════════════════════════════════════════

  it('PATCH /:id valide le body via Zod (email invalide → 400)', async () => {
    await request(app.getHttpServer())
      .patch(`/v1/platform/users/${SAMPLE_USER.id}`)
      .send({ email: 'not-an-email' })
      .expect(400);
  });

  it('PATCH /:id refuse un champ inconnu (strict)', async () => {
    await request(app.getHttpServer())
      .patch(`/v1/platform/users/${SAMPLE_USER.id}`)
      .send({ status: 'disabled' }) // status interdit ici — endpoint dédié
      .expect(400);
  });

  it('PATCH /:id met à jour et retourne 200', async () => {
    const svc = app.get(UsersService);
    const updated = { ...SAMPLE_USER, fullName: 'Amina F.' };
    (svc.update as ReturnType<typeof vi.fn>).mockResolvedValue(updated);

    const res = await request(app.getHttpServer())
      .patch(`/v1/platform/users/${SAMPLE_USER.id}`)
      .send({ fullName: 'Amina F.' })
      .expect(200);

    expect(res.body.fullName).toBe('Amina F.');
  });

  it('PATCH /:id retourne 409 sur email déjà pris', async () => {
    const svc = app.get(UsersService);
    (svc.update as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const { ConflictException } = require('@nestjs/common');
      throw new ConflictException({
        type: 'https://guc.cm/errors/auth-email-taken',
        title: 'Email déjà utilisé',
        status: 409,
        code: 'auth.email_taken',
      });
    });

    const res = await request(app.getHttpServer())
      .patch(`/v1/platform/users/${SAMPLE_USER.id}`)
      .send({ fullName: 'Amina F.' })
      .expect(409);

    expect(res.body.code).toBe('auth.email_taken');
  });

  // ══════════════════════════════════════════════════════════════════════════
  // POST /:id/status
  // ══════════════════════════════════════════════════════════════════════════

  it('POST /:id/status valide le body (status invalide → 400)', async () => {
    await request(app.getHttpServer())
      .post(`/v1/platform/users/${SAMPLE_USER.id}/status`)
      .send({ status: 'pending_verification' }) // pas dans ADMIN_STATUS_TARGETS
      .expect(400);
  });

  it('POST /:id/status refuse une transition invalide (400)', async () => {
    const svc = app.get(UsersService);
    (svc.changeStatus as ReturnType<typeof vi.fn>).mockImplementation(() => {
      const { BadRequestException } = require('@nestjs/common');
      throw new BadRequestException({
        type: 'https://guc.cm/errors/auth-invalid-status-transition',
        title: 'Transition de statut invalide',
        status: 400,
        code: 'auth.invalid_status_transition',
      });
    });

    const res = await request(app.getHttpServer())
      .post(`/v1/platform/users/${SAMPLE_USER.id}/status`)
      .send({ status: 'locked', reason: 'Compte compromis' })
      .expect(400);

    expect(res.body.code).toBe('auth.invalid_status_transition');
  });

  it('POST /:id/status accepte une transition valide', async () => {
    const svc = app.get(UsersService);
    (svc.changeStatus as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...SAMPLE_USER,
      status: 'locked',
    });

    const res = await request(app.getHttpServer())
      .post(`/v1/platform/users/${SAMPLE_USER.id}/status`)
      .send({ status: 'locked', reason: 'Compte compromis' })
      .expect(200);

    expect(res.body.status).toBe('locked');
  });

  // ══════════════════════════════════════════════════════════════════════════
  // POST /:id/anonymize
  // ══════════════════════════════════════════════════════════════════════════

  it('POST /:id/anonymize exige un motif ≥ 10 caractères', async () => {
    await request(app.getHttpServer())
      .post(`/v1/platform/users/${SAMPLE_USER.id}/anonymize`)
      .send({ reason: 'court' })
      .expect(400);
  });

  it('POST /:id/anonymize retourne 200 avec la fiche anonymisée', async () => {
    const svc = app.get(UsersService);
    (svc.anonymize as ReturnType<typeof vi.fn>).mockResolvedValue({
      ...SAMPLE_USER,
      status: 'anonymized',
      email: null,
      phoneE164: null,
      anonymizedAt: '2026-06-15T10:00:00.000Z',
    });

    const res = await request(app.getHttpServer())
      .post(`/v1/platform/users/${SAMPLE_USER.id}/anonymize`)
      .send({ reason: 'Demande RGPD #DR-2026-001' })
      .expect(200);

    expect(res.body.status).toBe('anonymized');
    expect(res.body.email).toBeNull();
    expect(res.body.phoneE164).toBeNull();
  });
});
