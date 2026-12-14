/**
 * Rôle : couche applicative de lecture et de création de
 * `account_transactions`.
 *
 * Le service ne contient pas de SQL. Il délègue chaque opération au
 * repository tenant-aware, transforme l'absence de row en 404 uniforme et
 * conserve les exceptions de contrainte/outillage remontées par le dépôt.
 *
 * Les workflows `match`, `ignore`, `reopen` restent des use-cases dédiés
 * afin d'orchestrer le dépôt, le service de rapprochement FastAPI et les
 * gardes métier sans transformer ce service en agrégat SQL. L'organisation
 * n'est jamais reçue d'un paramètre URL : le contexte tenant validé par les
 * guards est transmis au dépôt.
 *
 * Dépendances : `AccountTransactionsRepository`, `RequestContext`.
 * Ressources DB : `account_transactions`.
 * Migrations : `0017_treasury_ledger`, `0021_rls_supabase_hardening`.
 */
import { Injectable, NotFoundException } from '@nestjs/common';

import type { TreasuryContext } from '../treasury.types';
import type {
  AccountTransactionResponseDto,
  AccountTransactionsPageResponseDto,
  CreateAccountTransactionsDto,
  ListAccountTransactionsQuery,
} from './account-transactions.dto';
import { AccountTransactionsRepository } from './account-transactions.repository';

/**
 * Couche applicative de consultation et de saisie des mouvements Treasury.
 */
@Injectable()
export class AccountTransactionsService {
  /**
   * Construit la façade des mouvements de trésorerie.
   *
   * @param repo Dépôt tenant-aware responsable des requêtes SQL.
   */
  constructor(private readonly repo: AccountTransactionsRepository) {}

  /**
   * Recherche un mouvement dans l'organisation portée par le contexte.
   *
   * @param ctx Contexte Treasury validé.
   * @param id UUID du mouvement.
   * @returns Le mouvement trouvé.
   * @throws NotFoundException si le mouvement n'existe pas dans ce tenant.
   */
  async findById(
    ctx: TreasuryContext,
    id: string,
  ): Promise<AccountTransactionResponseDto> {
    const row = await this.repo.findById(ctx, id);
    if (!row) throw new NotFoundException('Mouvement introuvable.');
    return row;
  }

  /**
   * Liste les mouvements de l'organisation courante avec les filtres fournis.
   *
   * @param ctx Contexte Treasury validé.
   * @param query Filtres et paramètres de pagination.
   * @returns Les lignes de la page et le curseur suivant, le cas échéant.
   */
  async list(
    ctx: TreasuryContext,
    query: ListAccountTransactionsQuery,
  ): Promise<AccountTransactionsPageResponseDto> {
    const { rows, nextCursor } = await this.repo.list(ctx, query);
    return { items: rows, nextCursor };
  }

  /**
   * Enregistre un mouvement manuel non rapproché.
   *
   * Le repository contrôle le compte financier, la devise et la date
   * d'ouverture avant insertion.
   *
   * @param ctx Contexte Treasury validé.
   * @param input Données validées par `CreateAccountTransactionsSchema`.
   * @returns Le mouvement persisté.
   */
  create(
    ctx: TreasuryContext,
    input: CreateAccountTransactionsDto,
  ): Promise<AccountTransactionResponseDto> {
    return this.repo.create(ctx, input);
  }
}
