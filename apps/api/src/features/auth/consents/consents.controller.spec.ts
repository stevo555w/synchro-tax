/**
 * Rôle : Tests HTTP du `UserConsentsController`. Vérifie :
 *   - câblage DI (service mocké)
 *   - sérialisation JSON (items, history)
 *   - sémantique HTTP : 201 vs 200 selon idempotence
 *   - absence totale de routes DELETE/PATCH (append-only)
 *   - validation Zod (enum consent, longueur version)
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/consents/consents.controller.ts`
 *
 * Ressources DB touchées : AUCUNE (service mocké).
 *
 * Migrations d’origine : 0002_identity
 */

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ProblemDetailsFilter } from '../../../common/filters/problem-details.filter';
import { SessionGuard } from '../../../common/guards/session.guard';
import { UserConsentsController } from './consents.controller';
import { UserConsentsService } from './consents.service';

async function createTestApp(): Promise<INestApplication> {
  const svc = {
    listConsents: vi.fn(),
    recordConsent: vi.fn(),
    isUserUpToDate: vi.fn(),
  };

  const moduleRef = await Test.createTestingModule({
    controllers: [UserConsentsController],
    providers: [{ provide: UserConsentsService, useValue: svc }],
  })
    .overrideGuard(SessionGuard)
    .useValue({
      canActivate: (ctx: {
        switchToHttp: () => { getRequest: () => unknown };
      }) => {
        const req = ctx.switchToHttp().getRequest() as {
          context?: unknown;
        };
        req.context = {
          userId: 'user-uuid',
          sessionId: 's1',
          organizationIds: [],
        };
        return true;
      },
    })
    .compile();

  const app = moduleRef.createNestApplication({ logger: false });
  app.useGlobalFilters(
    new ProblemDetailsFilter(
      { get: () => 'test' } as never,
      { getDefaultLocale: () => 'fr', translateOrNull: () => null } as never,
    ),
  );
  await app.init();
  return app;
}

const SAMPLE_ITEMS = [
  {
    consent: 'terms_of_use',
    currentVersion: '1.0',
    latestAcceptedVersion: '1.0',
    latestAcceptedAt: '2026-01-15T10:00:00.000Z',
    status: 'up_to_date',
    history: [
      { documentVersion: '1.0', acceptedAt: '2026-01-15T10:00:00.000Z' },
    ],
  },
  {
    consent: 'personal_data_processing',
    currentVersion: '1.0',
    latestAcceptedVersion: null,
    latestAcceptedAt: null,
    status: 'never_accepted',
    history: [],
  },
];

describe('UserConsentsController (HTTP)', () => {
  let app: INestApplication;

  beforeEach(async () => {
    app = await createTestApp();
  });

  // ══════════════════════════════════════════════════════════════════════════
  // GET /v1/me/consents
  // ══════════════════════════════════════════════════════════════════════════

  it('GET retourne un item par type avec historique + statut', async () => {
    const svc = app.get(UserConsentsService);
    (svc.listConsents as ReturnType<typeof vi.fn>).mockResolvedValue(
      SAMPLE_ITEMS,
    );

    const res = await request(app.getHttpServer())
      .get('/v1/me/consents')
      .expect(200);

    expect(res.body.items).toHaveLength(2);
    expect(res.body.items[0].consent).toBe('terms_of_use');
    expect(res.body.items[0].status).toBe('up_to_date');
    expect(res.body.items[0].history).toHaveLength(1);
    expect(res.body.items[1].status).toBe('never_accepted');
    expect(res.body.items[1].history).toEqual([]);
  });

  it('GET ne sérialise jamais userId', async () => {
    const svc = app.get(UserConsentsService);
    (svc.listConsents as ReturnType<typeof vi.fn>).mockResolvedValue(
      SAMPLE_ITEMS,
    );

    const res = await request(app.getHttpServer())
      .get('/v1/me/consents')
      .expect(200);

    for (const item of res.body.items) {
      expect(item).not.toHaveProperty('userId');
      expect(item).not.toHaveProperty('user_id');
    }
  });

  // ══════════════════════════════════════════════════════════════════════════
  // POST /v1/me/consents
  // ══════════════════════════════════════════════════════════════════════════

  it('POST retourne 201 pour une nouvelle acceptation', async () => {
    const svc = app.get(UserConsentsService);
    (svc.recordConsent as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'c1',
      consent: 'terms_of_use',
      documentVersion: '1.0',
      acceptedAt: '2026-01-15T10:00:00.000Z',
      idempotent: false,
    });

    const res = await request(app.getHttpServer())
      .post('/v1/me/consents')
      .send({ consent: 'terms_of_use', documentVersion: '1.0' })
      .expect(201);

    expect(res.body.idempotent).toBe(false);
    expect(res.body.consent).toBe('terms_of_use');
  });

  it('POST retourne 200 pour une acceptation déjà enregistrée', async () => {
    const svc = app.get(UserConsentsService);
    (svc.recordConsent as ReturnType<typeof vi.fn>).mockResolvedValue({
      id: 'c1',
      consent: 'terms_of_use',
      documentVersion: '1.0',
      acceptedAt: '2026-01-15T10:00:00.000Z',
      idempotent: true,
    });

    const res = await request(app.getHttpServer())
      .post('/v1/me/consents')
      .send({ consent: 'terms_of_use', documentVersion: '1.0' })
      .expect(200);

    expect(res.body.idempotent).toBe(true);
  });

  it('POST rejette un consentement inconnu (400)', async () => {
    await request(app.getHttpServer())
      .post('/v1/me/consents')
      .send({ consent: 'marketing_emails', documentVersion: '1.0' })
      .expect(400);
  });

  it('POST rejette une version vide (400)', async () => {
    await request(app.getHttpServer())
      .post('/v1/me/consents')
      .send({ consent: 'terms_of_use', documentVersion: '' })
      .expect(400);
  });

  it('POST rejette une version trop longue (400)', async () => {
    await request(app.getHttpServer())
      .post('/v1/me/consents')
      .send({
        consent: 'terms_of_use',
        documentVersion: 'x'.repeat(50),
      })
      .expect(400);
  });

  it('POST rejette un champ inconnu (strict)', async () => {
    await request(app.getHttpServer())
      .post('/v1/me/consents')
      .send({
        consent: 'terms_of_use',
        documentVersion: '1.0',
        userId: 'attacker-uuid',
      })
      .expect(400);
  });

  // ══════════════════════════════════════════════════════════════════════════
  // Append-only : pas de DELETE / PATCH
  // ══════════════════════════════════════════════════════════════════════════

  it('DELETE /v1/me/consents/:id est inconnu (404/405)', async () => {
    const res = await request(app.getHttpServer()).delete('/v1/me/consents/c1');
    expect([404, 405]).toContain(res.status);
  });

  it('PATCH /v1/me/consents/:id est inconnu (404/405)', async () => {
    const res = await request(app.getHttpServer())
      .patch('/v1/me/consents/c1')
      .send({ documentVersion: '2.0' });
    expect([404, 405]).toContain(res.status);
  });
});
