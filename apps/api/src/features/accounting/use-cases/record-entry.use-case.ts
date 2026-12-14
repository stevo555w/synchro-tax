/**
 * Rôle : Cas d'usage « enregistrer une écriture comptable » (UC-03) —
 * crée une écriture en `draft` avec conversion FX vers la devise de
 * référence de l'organisation et numérotation automatique.
 *
 * **Séquence** :
 *   1. Valide `ctx.userId` + `ctx.organizationId` (guards).
 *   2. Charge l'utilisateur (`UsersRepository.findById`) et vérifie
 *      `status = 'active'`.
 *   3. Charge l'organisation (`OrganizationsRepository.findById`) et
 *      vérifie qu'elle n'est pas clôturée (`closedAt === null`).
 *   4. Charge la catégorie (`AccountingCategoriesRepository.findById`)
 *      et vérifie que son `kind` correspond au `kind` demandé.
 *   5. Détermine la devise : `input.currency ?? org.baseCurrency`.
 *   6. Convertit `amount` → `amountBase` via `ConvertAmountUseCase`
 *      (3-tier : same-currency, direct, EUR pivot).
 *   7. Génère `entryNumber` via `DocumentSequencesRepository.nextValue`
 *      (format `TRX-{year}-{NNNN}` — année = `entryDate`).
 *   8. INSERT via `AccountingEntriesRepository.create` (status `draft`
 *      hardcodé).
 *   9. Audit best-effort (`accounting.entry_created`) — n'invalide pas
 *      la création si l'INSERT d'audit échoue.
 *  10. Mappe la row au DTO `AccountingEntryResponse`.
 *
 * ⚠️ **`status = 'draft'` hardcodé** — le use-case ne peut PAS créer
 *    une écriture en `validated` (workflow : draft → validated via
 *    `ValidateEntryUseCase`). Cf. `CreatePreparedAccountingEntryInput`
 *    qui n'expose pas `status`.
 *
 * ⚠️ **Cross-check `category.kind === input.kind`** — la table
 *    `accounting_categories` a `UNIQUE (organization_id, kind, code)`,
 *    mais **AUCUN CHECK DB** ne force
 *    `accounting_entries.kind = accounting_categories.kind`. C'est une
 *    **règle métier** (recette vs dépense) — le use-case DOIT la
 *    valider (sinon 400 `accounting_entries.category_kind_mismatch`).
 *    Sans cette vérification, une écriture `income` pourrait pointer
 *    sur une catégorie `expense`, cassant tous les rapports.
 *
 * ⚠️ **`org.closedAt` vérifié** — une org fermée refuse les nouvelles
 *    écritures (409 `organizations.closed`). Le RLS ne bloque PAS
 *    l'INSERT (SELECT-only sur l'org), c'est une décision métier
 *    portée par le use-case.
 *
 * ⚠️ **Année de séquence = `entryDate`** — une écriture backdatée
 *    (ex. entry_date 2025-12-31 créée en 2026) obtient un numéro
 *    `TRX-2025-XXXX`, cohérent avec la pratique comptable (numéro
 *    reflète l'exercice de l'opération). Pas `now().getFullYear()`.
 *
 * ⚠️ **`ConvertAmountUseCase` — même devise** — si
 *    `input.currency === org.baseCurrency` (ou `input.currency` omis),
 *    le use-case d'audit renvoie `amountBase = amount`,
 *    `exchangeRate = '1.0000000000'`, `exchangeRateId = null`. Pas de
 *    lookup `exchange_rates`. La branche same-currency du
 *    `ConvertAmountUseCase` gère ce cas (3-tier).
 *
 * ⚠️ **`ConvertAmountUseCase` peut throw 404** — si aucun taux n'est
 *    disponible (ni direct ni via pivot EUR) et que les devises
 *    diffèrent, l'exception `NotFoundException` du module reference
 *    remonte au client → 404 `reference.exchange_rate_not_found`.
 *    Le use-case NE CATCH PAS — la sémantique 404 est correcte
 *    (« ressource introuvable »).
 *
 * ⚠️ **`partyId` non pré-vérifié** — si `input.partyId` est fourni
 *    mais n'existe pas dans l'org, la FK composite
 *    `accounting_entries_party_id_organization_id_fkey` rejette →
 *    SQLSTATE 23503 → **409** via le filtre. Le use-case NE fait
 *    PAS de SELECT préalable (décision : la FK est la source de
 *    vérité, un pré-check ajouterait un round-trip et un TOCTOU).
 *    Idem pour `financialAccountId`.
 *
 * ⚠️ **Audit best-effort** — `INSERT INTO audit_events` (action
 *    `accounting.entry_created`). Si l'INSERT échoue (panne, lock,
 *    contrainte), un WARN est loggé mais la création N'EST PAS
 *    annulée. Le trail d'audit est en aval de la création métier.
 *
 * ⚠️ **`journalEntryId` non fourni à l'INSERT** — la colonne est
 *    nullable et sera renseignée plus tard par un trigger ou un
 *    use-case dédié (partie double — Vague ultérieure). Le use-case
 *    V1 laisse `journalEntryId = null`.
 *
 * Dépend de :
 *   - `../accounting-entries/accounting-entries.repository.ts`
 *     (`create`, type `AccountingEntriesRow`)
 *   - `../accounting-entries/accounting-entries.dto.ts`
 *     (`CreateAccountingEntryDto`, `AccountingEntryResponse`)
 *   - `../accounting-categories/accounting-categories.repository.ts`
 *     (`findById`)
 *   - `../document-sequences/document-sequences.repository.ts`
 *     (`nextValue`)
 *   - `../../auth/users/users.repository.ts` (`findById`)
 *   - `../../organizations/organizations/organizations.repository.ts`
 *     (`findById`)
 *   - `../../reference/use-cases/convert-amount.use-case.ts`
 *     (`ConvertAmountUseCase.execute`)
 *   - `../../../common/decorators/current-context.decorator.ts`
 *     (`RequestContext`)
 *   - `../../../database/tenant-context.ts` (`TenantContextRunner`)
 *
 * Ressources DB touchées :
 *   - `users` (SELECT)
 *   - `organizations` (SELECT)
 *   - `accounting_categories` (SELECT)
 *   - `exchange_rates` (SELECT — via `ConvertAmountUseCase`)
 *   - `document_sequences` (UPSERT — via `nextValue`)
 *   - `accounting_entries` (INSERT)
 *   - `audit_events` (INSERT best-effort)
 *
 * Migrations d'origine :
 *   - `0002_identity` (users)
 *   - `0003_organizations_access` (organizations, sequences)
 *   - `0004_accounting` (categories, entries)
 *   - `0011_row_level_security`
 */

import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';

import type { RequestContext } from '../../../common/decorators/current-context.decorator';
import { TenantContextRunner } from '../../../database/tenant-context';
import { UsersRepository } from '../../auth/users/users.repository';
import { OrganizationsRepository } from '../../organizations/organizations.repository';
import { ConvertAmountUseCase } from '../../reference/use-cases/convert-amount.use-case';
import { AccountingCategoriesRepository } from '../categories/accounting-categories.repository';
import type {
  AccountingEntryResponse,
  CreateAccountingEntryDto,
} from '../entries/accounting-entries.dto';
import {
  AccountingEntriesRepository,
  type AccountingEntriesRow,
} from '../entries/accounting-entries.repository';
import { DocumentSequencesRepository } from '../document-sequences/document-sequences.repository';

/**
 * Clé de séquence canonique pour les `entry_number` (cf.
 * `document_sequences.sequence_key`). Format final :
 * `TRX-{year}-{NNNN}` — ex. `TRX-2026-0042`.
 */
const ENTRY_NUMBER_SEQUENCE_KEY = 'entry_number';

/**
 * Préfixe des `entry_number` (T R X = tRansaction). Constante exposée
 * pour cohérence avec `DetectDuplicatesUseCase` / parsers éventuels.
 */
const ENTRY_NUMBER_PREFIX = 'TRX';

/**
 * Longueur du padding numérique du numéro (`0042`, `0001`, etc.).
 * Aligné sur le format `TRX-YYYY-NNNN`.
 */
const ENTRY_NUMBER_PADDING = 4;

@Injectable()
export class RecordEntryUseCase {
  private readonly logger = new Logger(RecordEntryUseCase.name);

  constructor(
    private readonly users: UsersRepository,
    private readonly orgs: OrganizationsRepository,
    private readonly categories: AccountingCategoriesRepository,
    private readonly sequences: DocumentSequencesRepository,
    private readonly entries: AccountingEntriesRepository,
    private readonly convertAmount: ConvertAmountUseCase,
    private readonly runner: TenantContextRunner,
  ) {}

  /**
   * Enregistre une nouvelle écriture comptable en `draft`.
   *
   * @param ctx   Contexte requête (`userId` + `organizationId` +
   *              `correlationId` requis — SessionGuard + OrganizationGuard)
   * @param input Body validé par `CreateAccountingEntrySchema`
   * @returns DTO `AccountingEntryResponse` complet (status `draft`,
   *          `validatedAt` / `cancelledAt` / `correctsEntryId` null)
   *
   * @throws InternalServerErrorException (500) si `ctx.userId` ou
   *         `ctx.organizationId` absent — bug de câblage (guards manquants)
   * @throws NotFoundException (404) si l'utilisateur, l'organisation,
   *         ou la catégorie n'existe pas ; ou si la conversion FX
   *         échoue (propagée par `ConvertAmountUseCase`)
   * @throws BadRequestException (400) si l'utilisateur n'est pas
   *         `active`, ou si `category.kind !== input.kind`
   * @throws ConflictException (409) si l'organisation est clôturée
   */
  async execute(
    ctx: RequestContext,
    input: CreateAccountingEntryDto,
  ): Promise<AccountingEntryResponse> {
    // ── 1. Garde-fous guards ──────────────────────────────────────────
    if (!ctx.userId) {
      throw new InternalServerErrorException(
        'RecordEntryUseCase : userId manquant (SessionGuard ?)',
      );
    }
    if (!ctx.organizationId) {
      throw new InternalServerErrorException(
        'RecordEntryUseCase : organizationId manquant (OrganizationGuard ?)',
      );
    }
    const organizationId = ctx.organizationId;

    // ── 2. Vérification utilisateur actif ─────────────────────────────
    const user = await this.users.findById(ctx, ctx.userId);
    if (!user) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Utilisateur introuvable',
        status: 404,
        detail: `Aucun utilisateur avec l’identifiant ${ctx.userId}.`,
        code: 'users.not_found',
      });
    }
    if (user.status !== 'active') {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Utilisateur non actif',
        status: 400,
        detail:
          `L’utilisateur ${ctx.userId} est dans le statut « ` +
          `${user.status} ». Seuls les comptes « active » peuvent ` +
          `enregistrer des écritures.`,
        code: 'users.not_active',
      });
    }

    // ── 3. Vérification organisation (non clôturée) ───────────────────
    const org = await this.orgs.findById(ctx, organizationId);
    if (!org) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Organisation introuvable',
        status: 404,
        detail: `Aucune organisation avec l’identifiant ${organizationId}.`,
        code: 'organizations.not_found',
      });
    }
    if (org.closedAt !== null) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Organisation clôturée',
        status: 409,
        detail:
          'Cette organisation est clôturée — aucune nouvelle écriture ' +
          'ne peut y être enregistrée.',
        code: 'organizations.closed',
      });
    }

    // ── 4. Vérification catégorie ─────────────────────────────────────
    const category = await this.categories.findById(ctx, input.categoryId);
    if (!category) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Catégorie introuvable',
        status: 404,
        detail:
          `Aucune catégorie comptable avec l’identifiant ` +
          `${input.categoryId} dans cette organisation.`,
        code: 'accounting_categories.not_found',
      });
    }
    if (category.kind !== input.kind) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Nature de catégorie incompatible',
        status: 400,
        detail:
          `La catégorie ${category.code} est de nature ` +
          `« ${category.kind} », mais l’écriture déclarée est de ` +
          `nature « ${input.kind} ». Utilisez une catégorie du même ` +
          `kind.`,
        code: 'accounting_entries.category_kind_mismatch',
      });
    }

    // ── 5. Devise + conversion FX ─────────────────────────────────────
    //    Si `input.currency` est omis, on utilise la devise de
    //    référence de l'org. `ConvertAmountUseCase` gère la branche
    //    same-currency (rate=1, rateId=null) sans accès DB.
    const sourceCurrency = input.currency ?? org.baseCurrency;
    const conversion = await this.convertAmount.execute(ctx, {
      amount: Number(input.amount),
      from: sourceCurrency,
      to: org.baseCurrency,
      date: input.entryDate,
    });

    // ── 6. Numérotation ───────────────────────────────────────────────
    //    Année = année de `entryDate` (pratique comptable : le numéro
    //    reflète l'exercice de l'opération, pas l'année de saisie).
    const sequenceYear = parseInt(input.entryDate.substring(0, 4), 10);
    const rawSequence = await this.sequences.nextValue(
      ctx,
      organizationId,
      ENTRY_NUMBER_SEQUENCE_KEY,
      sequenceYear,
    );
    const entryNumber =
      `${ENTRY_NUMBER_PREFIX}-${sequenceYear}-` +
      rawSequence.padStart(ENTRY_NUMBER_PADDING, '0');

    // ── 7. Insertion (status draft hardcodé) ──────────────────────────
    const row = await this.entries.create(ctx, organizationId, {
      entryNumber,
      createdBy: ctx.userId,
      kind: input.kind,
      entryDate: input.entryDate,
      amount: input.amount,
      currency: sourceCurrency,
      categoryId: input.categoryId,
      description: input.description,
      paymentMethod: input.paymentMethod ?? null,
      partyId: input.partyId ?? null,
      exchangeRate: conversion.rate,
      amountBase: Number(conversion.converted),
      exchangeRateId: null,
      financialAccountId: input.financialAccountId ?? null,
    });

    // ── 8. Audit best-effort (n'invalide pas la création) ─────────────
    await this.auditCreate(ctx, {
      entryId: row.id,
      entryNumber: row.entryNumber,
      kind: row.kind,
      amount: row.amount,
      currency: row.currency,
      amountBase: row.amountBase,
      categoryId: row.categoryId,
      partyId: row.partyId,
    });

    this.logger.log(
      `Écriture créée (id=${row.id}, entryNumber=${row.entryNumber}, ` +
        `kind=${row.kind}, org=${organizationId}, by=${ctx.userId})`,
    );

    // ── 9. Réponse ────────────────────────────────────────────────────
    return this.toResponse(row);
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — audit
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Insère une ligne `audit_events` pour tracer la création
   * (best-effort). Une erreur d'audit NE FAIT PAS échouer la création.
   *
   * ⚠️ **`organization_id = ctx.organizationId`** — l'événement est
   *    org-scoped (le user agit dans une org précise). Contrairement
   *    à `AssignPlatformRoleUseCase` où `organization_id` est null
   *    (plateforme-level).
   *
   * @param ctx  Contexte requête (`userId`, `organizationId`,
   *             `correlationId`)
   * @param meta Métadonnées structurées (entry fields)
   */
  private async auditCreate(
    ctx: RequestContext,
    meta: {
      entryId: string;
      entryNumber: string;
      kind: string;
      amount: string;
      currency: string;
      amountBase: string;
      categoryId: string;
      partyId: string | null;
    },
  ): Promise<void> {
    try {
      await this.runner.run(
        { userId: ctx.userId, organizationIds: ctx.organizationIds },
        async (q) => {
          await q.query(
            `INSERT INTO audit_events
               (actor_type, actor_user_id, organization_id, action,
                object_type, object_id, outcome, reason, correlation_id,
                ip_address, metadata)
             VALUES
               ('user', $1, $2, 'accounting.entry_created',
                'accounting_entry', $3, 'success', $4, $5,
                NULL, $6::jsonb)`,
            [
              ctx.userId,
              ctx.organizationId,
              meta.entryId,
              `Created entry ${meta.entryNumber}`,
              ctx.correlationId,
              JSON.stringify({
                entryNumber: meta.entryNumber,
                kind: meta.kind,
                amount: meta.amount,
                currency: meta.currency,
                amountBase: meta.amountBase,
                categoryId: meta.categoryId,
                partyId: meta.partyId,
              }),
            ],
          );
        },
      );
    } catch (err) {
      this.logger.warn(
        `Audit accounting.entry_created ignoré : ${(err as Error).message}`,
      );
    }
  }

  // ══════════════════════════════════════════════════════════════════════════
  // INTERNES — mapping
  // ══════════════════════════════════════════════════════════════════════════

  /**
   * Mappe une row `accounting_entries` vers `AccountingEntryResponse`.
   *
   * ⚠️ **Conversions Date → ISO 8601** — `createdAt`, `updatedAt`,
   *    `validatedAt`, `cancelledAt` (nullable).
   *
   * ⚠️ **`hasDocument` / `receiptMissing` omis** — non applicables
   *    pour une écriture fraîchement créée (draft, pas de document
   *    rattaché). Le client les obtiendra via `GET /:id`.
   */
  private toResponse(row: AccountingEntriesRow): AccountingEntryResponse {
    return {
      id: row.id,
      organizationId: row.organizationId,
      entryNumber: row.entryNumber,
      kind: row.kind,
      entryDate: row.entryDate,
      amount: row.amount,
      currency: row.currency,
      categoryId: row.categoryId,
      description: row.description,
      paymentMethod: row.paymentMethod,
      partyId: row.partyId,
      status: row.status,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      validatedAt: row.validatedAt ? row.validatedAt.toISOString() : null,
      validatedBy: row.validatedBy,
      correctsEntryId: row.correctsEntryId,
      correctionReason: row.correctionReason,
      cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
      cancelledBy: row.cancelledBy,
      cancellationReason: row.cancellationReason,
      exchangeRate: row.exchangeRate,
      amountBase: row.amountBase,
      exchangeRateId: row.exchangeRateId,
      financialAccountId: row.financialAccountId,
      journalEntryId: row.journalEntryId,
      rowVersion: row.rowVersion,
    };
  }
}
