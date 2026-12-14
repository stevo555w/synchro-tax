/**
 * Rôle : couche applicative des comptes financiers et de leurs soldes.
 *
 * Le service expose les types DTO partagés, traduit l'absence d'une ressource
 * en 404 et délègue les opérations SQL au repository. Il ne reçoit jamais
 * d'identifiant d'organisation fourni par le client : `TreasuryContext`
 * provient du contexte authentifié et des guards.
 *
 * Répartition des responsabilités :
 * - le repository porte les requêtes SQL, contrôles tenant et verrouillages;
 * - ce service expose les retours paginés et individuels sous les types DTO;
 * - le contrôleur effectue la validation HTTP et l'autorisation;
 * - la clôture et la modification respectent les invariants atomiques du dépôt.
 *
 * Dépendances : `FinancialAccountsRepository`, `TreasuryContext` et les
 * contrats de `financial-accounts.dto.ts`.
 * Ressources DB touchées indirectement : `financial_accounts`,
 * `account_transactions`, `ledger_accounts`,
 * `v_financial_account_balances`.
 * Permissions appliquées par le contrôleur : `accounting.read` et
 * `accounting.write`.
 * Migrations : `0017_treasury_ledger`, `0021_rls_supabase_hardening`.
 */
import { Injectable, NotFoundException } from '@nestjs/common';

import type { TreasuryContext } from '../treasury.types';
import type {
  CreateFinancialAccountsDto,
  FinancialAccountResponseDto,
  FinancialAccountsListResultDto,
  ListFinancialAccountsQuery,
  UpdateFinancialAccountsDto,
} from './financial-accounts.dto';
import { FinancialAccountsRepository } from './financial-accounts.repository';

/**
 * Couche applicative de lecture et de mutation des comptes financiers.
 *
 * Les comptes clôturés restent consultables, mais la possibilité de les
 * modifier ou clôturer est déterminée par les opérations transactionnelles du
 * repository.
 */
@Injectable()
export class FinancialAccountsService {
  /**
   * Construit le service des comptes financiers.
   *
   * @param repo Repository SQL tenant-aware des comptes et de leurs soldes.
   */
  constructor(private readonly repo: FinancialAccountsRepository) {}

  /**
   * Retourne un compte de l'organisation active.
   *
   * @param ctx Contexte Treasury validé.
   * @param id UUID du compte recherché.
   * @returns Le DTO du compte avec ses soldes courants.
   * @throws NotFoundException si le compte est absent ou hors organisation.
   */
  async findById(
    ctx: TreasuryContext,
    id: string,
  ): Promise<FinancialAccountResponseDto> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw new NotFoundException('Compte de trésorerie introuvable.');
    return row;
  }

  /**
   * Liste les comptes et leurs soldes calculés avec pagination keyset.
   *
   * Retourne l'enveloppe de résultat partagée définie dans les DTO; le
   * contrôleur la convertit en enveloppe HTTP (`items`).
   *
   * @param ctx Contexte Treasury validé.
   * @param query Filtres de type, devise, clôture et pagination.
   * @returns Les lignes typées de la page et le curseur de continuation.
   */
  async list(
    ctx: TreasuryContext,
    query: ListFinancialAccountsQuery,
  ): Promise<FinancialAccountsListResultDto> {
    return this.repo.list(ctx, query);
  }

  /**
   * Crée un compte avec ses propriétés d'ouverture immuables.
   *
   * @param ctx Contexte Treasury validé.
   * @param input Données validées par `CreateFinancialAccountsSchema`.
   * @returns Le DTO du compte créé avec son solde d'ouverture.
   * @throws BadRequestException si le compte comptable lié est invalide.
   */
  create(
    ctx: TreasuryContext,
    input: CreateFinancialAccountsDto,
  ): Promise<FinancialAccountResponseDto> {
    return this.repo.create(ctx, input);
  }

  /**
   * Modifie les métadonnées d'un compte encore ouvert.
   *
   * @param ctx Contexte Treasury validé.
   * @param id UUID du compte à modifier.
   * @param input Champs modifiables validés par Zod.
   * @returns Le DTO du compte avec ses soldes après la mise à jour.
   * @throws NotFoundException si le compte est absent du tenant courant.
   * @throws ConflictException si le compte est déjà clôturé.
   * @throws BadRequestException si le compte comptable lié est invalide.
   */
  async update(
    ctx: TreasuryContext,
    id: string,
    input: UpdateFinancialAccountsDto,
  ): Promise<FinancialAccountResponseDto> {
    await this.repo.update(ctx, id, input);
    return this.findById(ctx, id);
  }

  /**
   * Clôture un compte si aucun mouvement ne reste à rapprocher.
   *
   * @param ctx Contexte Treasury validé.
   * @param id UUID du compte à clôturer.
   * @returns Le DTO du compte après la clôture définitive.
   * @throws NotFoundException si le compte est absent du tenant courant.
   * @throws ConflictException si le compte est déjà clôturé ou comporte des
   *   mouvements non rapprochés.
   */
  async close(
    ctx: TreasuryContext,
    id: string,
  ): Promise<FinancialAccountResponseDto> {
    await this.repo.close(ctx, id);
    return this.findById(ctx, id);
  }
}
