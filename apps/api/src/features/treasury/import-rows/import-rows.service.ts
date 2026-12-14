/**
 * Rôle : couche applicative de consultation des lignes d'import.
 *
 * La ressource est en lecture seule via cette API; les transitions sont
 * gérées atomiquement par `ImportBatchesRepository.applyStatement`. Le
 * service transmet au repository le contexte Treasury établi par les guards,
 * traduit une ligne absente en 404 et expose les contrats DTO partagés.
 *
 * Dépendances : `ImportRowsRepository`, `TreasuryContext` et les contrats de
 * `import-rows.dto.ts`.
 * Ressources DB touchées indirectement : `import_rows`, `import_batches`.
 * Permissions appliquées par le contrôleur : `accounting.read`.
 * Migration fondatrice : `0017_treasury_ledger`.
 */
import { Injectable, NotFoundException } from '@nestjs/common';

import type { TreasuryContext } from '../treasury.types';
import type {
  ImportRowId,
  ImportRowResponseDto,
  ImportRowsListResultDto,
  ListImportRowsQuery,
} from './import-rows.dto';
import { ImportRowsRepository } from './import-rows.repository';

/**
 * Couche applicative de lecture des propositions d'import.
 *
 * Les retours publics sont exprimés avec les DTO partagés et non déduits des
 * signatures du repository.
 */
@Injectable()
export class ImportRowsService {
  /**
   * Construit le service de lecture des lignes d'import.
   *
   * @param repo Repository en lecture tenant-aware des propositions de lot.
   */
  constructor(private readonly repo: ImportRowsRepository) {}

  /**
   * Retourne une proposition de ligne dans l'organisation active.
   *
   * @param ctx Contexte Treasury validé.
   * @param id Identifiant bigint positif validé, transmis en chaîne décimale.
   * @returns Le DTO de la ligne normalisée et son éventuelle erreur.
   * @throws NotFoundException si la ligne est absente ou hors organisation.
   */
  async findById(
    ctx: TreasuryContext,
    id: ImportRowId,
  ): Promise<ImportRowResponseDto> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw new NotFoundException('Ligne d’import introuvable.');
    return row;
  }

  /**
   * Liste les lignes d'un lot en pagination keyset croissante.
   *
   * Le résultat conserve la forme `rows` attendue par le contrôleur qui
   * l'expose sous `items`; le lot et le curseur restent typés depuis le DTO.
   *
   * @param ctx Contexte Treasury validé.
   * @param query UUID du lot, filtres et paramètres de pagination.
   * @returns Les lignes typées de la page et le curseur suivant éventuel.
   * @throws NotFoundException si le lot parent est absent du tenant courant.
   */
  list(
    ctx: TreasuryContext,
    query: ListImportRowsQuery,
  ): Promise<ImportRowsListResultDto> {
    return this.repo.list(ctx, query);
  }
}
