/**
 * Rôle : couche applicative du cycle de vie des lots d'import.
 *
 * Le service expose uniquement les types partagés du fichier DTO et transmet
 * le contexte tenant validé au repository. Il uniformise la lecture d'un lot
 * absent en 404 et exige un acteur authentifié avant toute application.
 *
 * Répartition des responsabilités :
 * - le repository garantit les transitions et insertions atomiques;
 * - le service protège l'application par l'identité de l'acteur;
 * - le contrôleur valide les entrées HTTP et applique les permissions;
 * - le parsing externe est orchestré par `ImportStatementUseCase`, pas ici.
 *
 * Dépendances : `ImportBatchesRepository`, `TreasuryContext` et les contrats
 * de `import-batches.dto.ts`.
 * Ressources DB touchées indirectement : `import_batches`, `import_rows`,
 * `financial_accounts`, `account_transactions`.
 * Permissions appliquées par le contrôleur : `accounting.read` et
 * `accounting.write`.
 * Migration fondatrice : `0017_treasury_ledger`.
 */
import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import type { TreasuryContext } from '../treasury.types';
import type {
  AppliedImportResponseDto,
  ApplyImportDto,
  ImportBatchResponseDto,
  ImportBatchesListResultDto,
  ListImportBatchesQuery,
} from './import-batches.dto';
import { ImportBatchesRepository } from './import-batches.repository';

/**
 * Couche applicative de consultation, d'application et d'annulation des lots.
 *
 * Les retours publics sont exprimés avec les contrats DTO partagés et non
 * dérivés des signatures du repository.
 */
@Injectable()
export class ImportBatchesService {
  /**
   * Construit le service des lots.
   *
   * @param repo Repository transactionnel des lots et propositions.
   */
  constructor(private readonly repo: ImportBatchesRepository) {}

  /**
   * Retourne un lot visible dans l'organisation active.
   *
   * @param ctx Contexte Treasury validé.
   * @param id UUID du lot demandé.
   * @returns Le DTO du lot avec état, compteurs et métadonnées de traitement.
   * @throws NotFoundException si le lot est absent ou hors organisation.
   */
  async findById(
    ctx: TreasuryContext,
    id: string,
  ): Promise<ImportBatchResponseDto> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw new NotFoundException('Lot d’import introuvable.');
    return row;
  }

  /**
   * Liste les lots selon leurs filtres et la pagination keyset.
   *
   * Retourne le contrat interne partagé `rows`; le contrôleur traduit cette
   * enveloppe en `items` pour la réponse HTTP.
   *
   * @param ctx Contexte Treasury validé.
   * @param query Filtres de type, statut et pagination.
   * @returns Les lots typés de la page et le curseur de continuation éventuel.
   */
  list(
    ctx: TreasuryContext,
    query: ListImportBatchesQuery,
  ): Promise<ImportBatchesListResultDto> {
    return this.repo.list(ctx, query);
  }

  /**
   * Annule un lot qui n'a pas encore été appliqué.
   *
   * @param ctx Contexte Treasury validé.
   * @param id UUID du lot à annuler.
   * @returns Le DTO du lot après transition vers `cancelled`.
   * @throws NotFoundException si le lot est absent du tenant courant.
   * @throws ConflictException si son état interdit l'annulation.
   */
  cancel(ctx: TreasuryContext, id: string): Promise<ImportBatchResponseDto> {
    return this.repo.cancel(ctx, id);
  }

  /**
   * Applique atomiquement les propositions sélectionnées d'un relevé.
   *
   * Le compte utilisateur authentifié est requis afin que le dépôt puisse
   * attribuer l'application du lot et son audit à un acteur précis.
   *
   * @param ctx Contexte Treasury validé pour l'organisation courante.
   * @param batchId UUID du lot à appliquer.
   * @param input Identifiants bigint des propositions à retenir.
   * @param userId Identifiant de l'acteur authentifié, ou null sans session.
   * @returns Le DTO du lot final et le nombre de mouvements créés.
   * @throws UnauthorizedException si aucun acteur authentifié n'est présent.
   * @throws NotFoundException si le lot ou le compte est absent.
   * @throws BadRequestException si le type du lot ou la sélection de lignes
   *   est invalide.
   * @throws ConflictException si le lot ou le compte ne peut plus être appliqué.
   */
  async applyStatement(
    ctx: TreasuryContext,
    batchId: string,
    input: ApplyImportDto,
    userId: string | null,
  ): Promise<AppliedImportResponseDto> {
    if (!userId) throw new UnauthorizedException();
    return this.repo.applyStatement(ctx, batchId, input, userId);
  }
}
