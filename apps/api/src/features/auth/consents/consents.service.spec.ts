/**
 * Rôle : Tests unitaires de `UserConsentsService`. Repository mocké —
 * aucune connexion DB.
 *
 * Vérifie :
 *   - `listConsents` : 3 statuts calculés correctement (up_to_date,
 *     pending_renewal, never_accepted) + ordre chronologique historique
 *   - `recordConsent` : nouvelle insertion (`idempotent: false`) vs.
 *     re-poster (`idempotent: true`)
 *   - `recordConsent` : rattrapage de course (INSERT null → relecture)
 *   - `isUserUpToDate` : pending[] correctement calculé
 *   - mapping : `userId` jamais sérialisé
 *
 * Dépend de :
 *   - `apps/api/src/features/auth/consents/consents.service.ts`
 *
 * Ressources DB touchées : AUCUNE (mock).
 *
 * Migrations d’origine : 0002_identity
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { TenantContext } from '../../../database/tenant-context';
import type { ConsentRow } from './consents.repository';
import { UserConsentsService } from './consents.service';

function makeCtx(): TenantContext {
  return { userId: 'user-uuid', organizationIds: [] };
}

function makeRow(overrides: Partial<ConsentRow> = {}): ConsentRow {
  return {
    id: 'consent-uuid',
    userId: 'user-uuid',
    consent: 'terms_of_use',
    documentVersion: '1.0',
    acceptedAt: new Date('2026-01-15T10:00:00Z'),
    ...overrides,
  };
}

describe('UserConsentsService', () => {
  let repo: ReturnType<typeof makeRepo>;
  let service: UserConsentsService;

  function makeRepo() {
    return {
      findAllByUser: vi.fn(),
      findByUserConsentAndVersion: vi.fn(),
      insert: vi.fn(),
    };
  }

  beforeEach(() => {
    repo = makeRepo();
    service = new UserConsentsService(repo as never);
  });

  // ══════════════════════════════════════════════════════════════════════════
  // listConsents
  // ══════════════════════════════════════════════════════════════════════════

  describe('listConsents', () => {
    it('retourne un item par type même si aucun enregistrement', async () => {
      repo.findAllByUser.mockResolvedValue([]);

      const result = await service.listConsents(makeCtx(), 'user-uuid');

      expect(result).toHaveLength(2);
      expect(result[0].consent).toBe('terms_of_use');
      expect(result[0].status).toBe('never_accepted');
      expect(result[0].history).toEqual([]);
      expect(result[1].consent).toBe('personal_data_processing');
      expect(result[1].status).toBe('never_accepted');
    });

    it('status=up_to_date si la version courante est acceptée', async () => {
      repo.findAllByUser.mockResolvedValue([makeRow()]); // terms_of_use 1.0

      const result = await service.listConsents(makeCtx(), 'user-uuid');

      const tou = result.find((i) => i.consent === 'terms_of_use')!;
      expect(tou.status).toBe('up_to_date');
      expect(tou.latestAcceptedVersion).toBe('1.0');
    });

    it('status=pending_renewal si seule une version antérieure est acceptée', async () => {
      // La version courante est '1.0' — simule une acceptation d'une
      // version '0.9' antérieure.
      repo.findAllByUser.mockResolvedValue([
        makeRow({ documentVersion: '0.9' }),
      ]);

      const result = await service.listConsents(makeCtx(), 'user-uuid');

      const tou = result.find((i) => i.consent === 'terms_of_use')!;
      expect(tou.status).toBe('pending_renewal');
      expect(tou.latestAcceptedVersion).toBe('0.9');
    });

    it('history liste toutes les acceptations, ordre décroissant', async () => {
      repo.findAllByUser.mockResolvedValue([
        makeRow({
          id: 'c2',
          documentVersion: '1.1',
          acceptedAt: new Date('2026-06-01T00:00:00Z'),
        }),
        makeRow({
          id: 'c1',
          documentVersion: '1.0',
          acceptedAt: new Date('2026-01-15T00:00:00Z'),
        }),
      ]);

      const result = await service.listConsents(makeCtx(), 'user-uuid');

      const tou = result.find((i) => i.consent === 'terms_of_use')!;
      expect(tou.history).toHaveLength(2);
      expect(tou.history[0].documentVersion).toBe('1.1');
      expect(tou.history[1].documentVersion).toBe('1.0');
      // latestAcceptedVersion = le plus récent par date
      expect(tou.latestAcceptedVersion).toBe('1.1');
    });

    it('ne sérialise jamais userId dans les items', async () => {
      repo.findAllByUser.mockResolvedValue([makeRow()]);

      const result = await service.listConsents(makeCtx(), 'user-uuid');

      for (const item of result) {
        expect(item).not.toHaveProperty('userId');
        expect(item).not.toHaveProperty('user_id');
      }
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // recordConsent
  // ══════════════════════════════════════════════════════════════════════════

  describe('recordConsent', () => {
    it('crée un nouvel enregistrement (idempotent: false)', async () => {
      repo.findByUserConsentAndVersion.mockResolvedValue(null);
      repo.insert.mockResolvedValue(makeRow());

      const result = await service.recordConsent(makeCtx(), 'user-uuid', {
        consent: 'terms_of_use',
        documentVersion: '1.0',
      });

      expect(result.idempotent).toBe(false);
      expect(repo.insert).toHaveBeenCalledWith(
        expect.anything(),
        'user-uuid',
        'terms_of_use',
        '1.0',
      );
    });

    it('retourne l’existant si déjà accepté (idempotent: true)', async () => {
      repo.findByUserConsentAndVersion.mockResolvedValue(makeRow());

      const result = await service.recordConsent(makeCtx(), 'user-uuid', {
        consent: 'terms_of_use',
        documentVersion: '1.0',
      });

      expect(result.idempotent).toBe(true);
      expect(repo.insert).not.toHaveBeenCalled();
    });

    it('gère la course : INSERT null → relecture → idempotent: true', async () => {
      // Simule : SELECT initial null, INSERT en conflit (null), puis
      // relecture qui trouve la ligne insérée par une autre requête.
      repo.findByUserConsentAndVersion
        .mockResolvedValueOnce(null) // 1er SELECT
        .mockResolvedValueOnce(makeRow()); // 2ᵉ SELECT post-conflit
      repo.insert.mockResolvedValue(null); // ON CONFLICT DO NOTHING

      const result = await service.recordConsent(makeCtx(), 'user-uuid', {
        consent: 'terms_of_use',
        documentVersion: '1.0',
      });

      expect(result.idempotent).toBe(true);
    });

    it('ne sérialise jamais userId dans la réponse', async () => {
      repo.findByUserConsentAndVersion.mockResolvedValue(makeRow());

      const result = await service.recordConsent(makeCtx(), 'user-uuid', {
        consent: 'terms_of_use',
        documentVersion: '1.0',
      });

      expect(result).not.toHaveProperty('userId');
      expect(result).not.toHaveProperty('user_id');
    });
  });

  // ══════════════════════════════════════════════════════════════════════════
  // isUserUpToDate
  // ══════════════════════════════════════════════════════════════════════════

  describe('isUserUpToDate', () => {
    it('allUpToDate=true si tous les consentements sont à jour', async () => {
      repo.findAllByUser.mockResolvedValue([
        makeRow({ consent: 'terms_of_use', documentVersion: '1.0' }),
        makeRow({
          id: 'c2',
          consent: 'personal_data_processing',
          documentVersion: '1.0',
        }),
      ]);

      const result = await service.isUserUpToDate(makeCtx(), 'user-uuid');

      expect(result.allUpToDate).toBe(true);
      expect(result.pending).toEqual([]);
    });

    it('retourne les types manquants si l’utilisateur n’a rien accepté', async () => {
      repo.findAllByUser.mockResolvedValue([]);

      const result = await service.isUserUpToDate(makeCtx(), 'user-uuid');

      expect(result.allUpToDate).toBe(false);
      expect(result.pending).toEqual([
        'terms_of_use',
        'personal_data_processing',
      ]);
    });

    it('retourne uniquement le type pending_renewal', async () => {
      repo.findAllByUser.mockResolvedValue([
        makeRow({ consent: 'terms_of_use', documentVersion: '0.9' }), // ancien
        makeRow({
          id: 'c2',
          consent: 'personal_data_processing',
          documentVersion: '1.0', // à jour
        }),
      ]);

      const result = await service.isUserUpToDate(makeCtx(), 'user-uuid');

      expect(result.allUpToDate).toBe(false);
      expect(result.pending).toEqual(['terms_of_use']);
    });
  });
});
