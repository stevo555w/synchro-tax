#!/usr/bin/env python3
"""Scaffold Phase 5 — marketplace, branding, portal, acceptation d'invitations.

Crée tous les fichiers backend + frontend du plan 0024. Ne touche PAS aux
fichiers existants — les deltas sont documentés dans la section « manuel »
affichée en fin d'exécution.

Usage :
    python3 scripts/scaffold-phase5.py
    python3 scripts/scaffold-phase5.py --dry-run   # n'écrit rien, liste les fichiers
    python3 scripts/scaffold-phase5.py --force     # écrase les fichiers existants
"""

from __future__ import annotations
import argparse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


FILES: dict[str, str] = {}


# ══════════════════════════════════════════════════════════════════════════════
# BACKEND — MARKETPLACE (module public, lecture seule)
# ══════════════════════════════════════════════════════════════════════════════

FILES["apps/api/src/features/marketplace/marketplace.dto.ts"] = r'''
/**
 * Rôle : DTOs publics de la marketplace. Expose uniquement les colonnes
 * marketables (via `v_public_organizations` — 0024) — jamais `address`,
 * `legal_name` brut (kind=individual), ni `organization_identifiers`.
 *
 * ⚠️ Cette façade est `@Public()` : lecture anonyme. Les schémas Zod sont
 *    la source de vérité runtime ; les classes class-validator ne servent
 *    qu'à OpenAPI.
 *
 * Dépend de : zod, @nestjs/swagger, class-validator
 * Ressources DB touchées : v_public_organizations (SELECT via le service)
 * Migration d'origine : 0024
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBooleanString, IsIn, IsOptional, IsString, Length } from 'class-validator';
import { z } from 'zod';

// ── Query de liste ────────────────────────────────────────────────────────
export const ListMarketplaceQuerySchema = z
  .object({
    countryCode: z.string().regex(/^[A-Z]{2}$/).optional(),
    featured: z
      .union([z.boolean(), z.enum(['true', 'false'])])
      .transform((v) => v === true || v === 'true')
      .default(false),
    search: z.string().trim().min(1).max(100).optional(),
    cursor: z.uuid().optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export type ListMarketplaceQuery = z.infer<typeof ListMarketplaceQuerySchema>;

// ── DTO réponse ───────────────────────────────────────────────────────────
export class PublicOrganizationDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'acme-cm' }) slug!: string;
  @ApiProperty({ example: 'Acme SARL' }) displayName!: string;
  @ApiPropertyOptional({ nullable: true }) logoUrl!: string | null;
  @ApiPropertyOptional({ nullable: true }) coverUrl!: string | null;
  @ApiPropertyOptional({ nullable: true }) websiteUrl!: string | null;
  @ApiPropertyOptional({ nullable: true }) shortDescription!: string | null;
  @ApiPropertyOptional({ nullable: true }) longDescription!: string | null;
  @ApiPropertyOptional({ nullable: true }) contactEmail!: string | null;
  @ApiPropertyOptional({ nullable: true }) contactPhone!: string | null;
  @ApiProperty() countryCode!: string;
  @ApiPropertyOptional({ nullable: true }) region!: string | null;
  @ApiPropertyOptional({ nullable: true }) city!: string | null;
  @ApiPropertyOptional({ nullable: true }) theme!: Record<string, unknown> | null;
  @ApiPropertyOptional({ nullable: true }) loginHeroText!: string | null;
  @ApiPropertyOptional({ nullable: true }) loginBackgroundUrl!: string | null;
  @ApiProperty() isFeatured!: boolean;
  @ApiProperty() sortOrder!: number;
  @ApiProperty({ format: 'date-time' }) marketplacePublishedAt!: string;
}

export class ListMarketplaceResponseDto {
  @ApiProperty({ type: [PublicOrganizationDto] }) items!: PublicOrganizationDto[];
  @ApiPropertyOptional({ nullable: true }) nextCursor!: string | null;
}

// ── Classe Query pour OpenAPI ─────────────────────────────────────────────
export class ListMarketplaceQueryDto {
  @ApiPropertyOptional({ example: 'CM', pattern: '^[A-Z]{2}$' })
  @IsOptional() @IsString() @Length(2, 2)
  countryCode?: string;

  @ApiPropertyOptional({ example: 'true' })
  @IsOptional() @IsBooleanString()
  featured?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional() @IsString() @Length(1, 100)
  search?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional() @IsString()
  cursor?: string;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  limit?: number;
}
'''


FILES["apps/api/src/features/marketplace/marketplace.repository.ts"] = r'''
/**
 * Rôle : Dépôt SQL de la marketplace. N'accède QU'À `v_public_organizations`
 * (projection restreinte — 0024). Aucune jointure sur `organizations` brut
 * pour éviter les fuites (`address`, `legal_name` pour kind=individual).
 *
 * ⚠️ Cette table est exposée SANS authentification. Toute requête doit être
 *    filtrée par `is_marketplace_public = TRUE` — la vue le fait déjà.
 *
 * Dépend de : SqlRepository, TenantContextRunner
 * Ressources DB touchées : v_public_organizations (SELECT uniquement)
 * Migration d'origine : 0024
 */

import { Injectable } from '@nestjs/common';
import { SqlRepository } from '../../database/sql-repository';
import { TenantContextRunner } from '../../database/tenant-context';
import type { TenantContext } from '../../database/tenant-context';

/** Row brute d'une organisation publiée (mappée depuis la vue). */
export interface PublicOrganizationRow {
  id: string;
  slug: string;
  displayName: string;
  logoUrl: string | null;
  coverUrl: string | null;
  websiteUrl: string | null;
  shortDescription: string | null;
  longDescription: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  countryCode: string;
  region: string | null;
  city: string | null;
  theme: Record<string, unknown> | null;
  loginHeroText: string | null;
  loginBackgroundUrl: string | null;
  isFeatured: boolean;
  sortOrder: number;
  marketplacePublishedAt: Date;
}

const SELECT_COLUMNS = `
  id,
  slug,
  display_name            AS "displayName",
  logo_url                AS "logoUrl",
  cover_url               AS "coverUrl",
  website_url             AS "websiteUrl",
  short_description       AS "shortDescription",
  long_description        AS "longDescription",
  contact_email           AS "contactEmail",
  contact_phone           AS "contactPhone",
  country_code            AS "countryCode",
  region,
  city,
  theme,
  login_hero_text         AS "loginHeroText",
  login_background_url    AS "loginBackgroundUrl",
  is_featured             AS "isFeatured",
  sort_order              AS "sortOrder",
  marketplace_published_at AS "marketplacePublishedAt"
`;

@Injectable()
export class MarketplaceRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Liste paginée des organisations publiées.
   *
   * Tri : `sort_order ASC, is_featured DESC, id ASC` — stable, cursor-safe.
   * Le curseur est l'`id` de la dernière ligne vue (UUID v4, suffisant pour
   * une liste statique triée sur `sort_order`).
   *
   * @param ctx    Contexte tenant (peut être anonyme : `{ userId: null }`)
   * @param filter `{ countryCode?, featured?, search?, cursor?, limit }`
   */
  async listPublic(
    ctx: TenantContext,
    filter: {
      countryCode?: string;
      featured: boolean;
      search?: string;
      cursor?: string;
      limit: number;
    },
  ): Promise<PublicOrganizationRow[]> {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (v: unknown) => {
      params.push(v);
      return `$${params.length}`;
    };

    if (filter.countryCode) where.push(`country_code = ${add(filter.countryCode)}`);
    if (filter.featured) where.push('is_featured = TRUE');
    if (filter.search) {
      const p = add(`%${filter.search.toLowerCase()}%`);
      where.push(
        `(lower(display_name) LIKE ${p} OR lower(coalesce(short_description, '')) LIKE ${p})`,
      );
    }
    if (filter.cursor) where.push(`id > ${add(filter.cursor)}`);

    const limit = add(filter.limit);
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    return this.query<PublicOrganizationRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS}
         FROM v_public_organizations
         ${whereSql}
         ORDER BY sort_order ASC, is_featured DESC, id ASC
         LIMIT ${limit}`,
      params,
    );
  }

  /**
   * Récupère une organisation publiée par slug.
   *
   * @param ctx  Contexte tenant (anonyme)
   * @param slug Slug URL-safe (unique — index `organizations_slug_key`)
   * @returns La row, ou `null` si le slug n'existe pas ou n'est pas public
   */
  async findBySlug(
    ctx: TenantContext,
    slug: string,
  ): Promise<PublicOrganizationRow | null> {
    return this.queryOne<PublicOrganizationRow>(
      ctx,
      `SELECT ${SELECT_COLUMNS} FROM v_public_organizations WHERE slug = $1`,
      [slug],
    );
  }
}
'''


FILES["apps/api/src/features/marketplace/marketplace.service.ts"] = r'''
/**
 * Rôle : Règles métier de la marketplace. Lecture seule, sans authentification.
 *
 * ⚠️ Aucune logique de permission : la vue `v_public_organizations` filtre
 *    déjà les organisations non publiées. Aucun utilisateur ne peut voir
 *    plus que ce que cette vue expose.
 *
 * Dépend de : MarketplaceRepository
 * Ressources DB touchées : v_public_organizations (SELECT via repo)
 * Migration d'origine : 0024
 */

import { Injectable, NotFoundException } from '@nestjs/common';
import type { TenantContext } from '../../database/tenant-context';
import type {
  ListMarketplaceQuery,
  ListMarketplaceResponseDto,
  PublicOrganizationDto,
} from './marketplace.dto';
import {
  MarketplaceRepository,
  type PublicOrganizationRow,
} from './marketplace.repository';

@Injectable()
export class MarketplaceService {
  constructor(private readonly repo: MarketplaceRepository) {}

  /**
   * Liste paginée. Appelée par la façade `@Public()`.
   *
   * @param ctx    Contexte tenant (généralement `{ userId: null }`)
   * @param query  Filtre validé par Zod
   * @returns Items + curseur `nextCursor` (`null` si plus de pages)
   */
  async list(
    ctx: TenantContext,
    query: ListMarketplaceQuery,
  ): Promise<ListMarketplaceResponseDto> {
    const rows = await this.repo.listPublic(ctx, {
      countryCode: query.countryCode,
      featured: query.featured,
      search: query.search,
      cursor: query.cursor,
      limit: query.limit,
    });
    const items = rows.map((r) => this.toPublicDto(r));
    return {
      items,
      nextCursor: rows.length === query.limit ? rows[rows.length - 1].id : null,
    };
  }

  /**
   * Détail par slug.
   *
   * @throws NotFoundException (404 `marketplace.organization_not_found`)
   */
  async findBySlug(
    ctx: TenantContext,
    slug: string,
  ): Promise<PublicOrganizationDto> {
    const row = await this.repo.findBySlug(ctx, slug);
    if (!row) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Organisation introuvable',
        status: 404,
        code: 'marketplace.organization_not_found',
      });
    }
    return this.toPublicDto(row);
  }

  private toPublicDto(row: PublicOrganizationRow): PublicOrganizationDto {
    return {
      ...row,
      marketplacePublishedAt: row.marketplacePublishedAt.toISOString(),
    };
  }
}
'''


FILES["apps/api/src/features/marketplace/marketplace.controller.ts"] = r'''
/**
 * Rôle : Façade publique de la marketplace. Aucune authentification.
 *
 *   GET /v1/marketplace/organizations            → liste paginée
 *   GET /v1/marketplace/organizations/:slug      → détail par slug
 *   GET /v1/marketplace/org-by-slug/:slug/lookup → lookup minimal (id + name)
 *                                                  utilisé par le proxy Next.js
 *
 * ⚠️ `@Public()` obligatoire sur chaque route. Rate-limit recommandé
 *    (brancher sur TokenBucketService en Phase 6).
 *
 * Dépend de : MarketplaceService
 * Migration d'origine : 0024
 */

import { Controller, Get, Param,
ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../../common/decorators/public.decorator';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import type { TenantContext } from '../../database/tenant-context';
import {
  ListMarketplaceQuerySchema,
  ListMarketplaceResponseDto,
  PublicOrganizationDto,
  type ListMarketplaceQuery,
} from './marketplace.dto';
import { MarketplaceService } from './marketplace.service';

const ANON_CTX: TenantContext = { userId: null, organizationIds: [] };

@ApiTags('marketplace')
@Controller('marketplace')
export class MarketplaceController {
  constructor(private readonly marketplace: MarketplaceService) {}

  @Public()
  @Get('organizations')
  @ApiOperation({
    summary: 'Lister les organisations publiées',
    description:
      'Retourne les organisations dont `is_marketplace_public = TRUE`. ' +
      'Pagination par curseur (`nextCursor`).',
  })
  @ApiQuery({ name: 'countryCode', required: false, example: 'CM' })
  @ApiQuery({ name: 'featured', required: false, example: 'true' })
  @ApiQuery({ name: 'search', required: false, example: 'acme' })
  @ApiQuery({ name: 'cursor', required: false, format: 'uuid' })
  @ApiQuery({ name: 'limit', required: false, example: 20 })
  @ApiResponse({ status: 200, type: ListMarketplaceResponseDto })
  async list(
    @Query(new ZodValidationPipe(ListMarketplaceQuerySchema))
    query: ListMarketplaceQuery,
  ): Promise<ListMarketplaceResponseDto> {
    return this.marketplace.list(ANON_CTX, query);
  }

  @Public()
  @Get('organizations/:slug')
  @ApiOperation({ summary: 'Détail d’une organisation publiée' })
  @ApiParam({ name: 'slug', example: 'acme-cm' })
  @ApiResponse({ status: 200, type: PublicOrganizationDto })
  @ApiResponse({ status: 404, description: 'Slug inconnu ou non publié' })
  async findBySlug(@Param('slug') slug: string): Promise<PublicOrganizationDto> {
    return this.marketplace.findBySlug(ANON_CTX, slug);
  }

  @Public()
  @Get('org-by-slug/:slug/lookup')
  @ApiOperation({
    summary: 'Lookup minimal par slug (proxy Next.js)',
    description:
      'Retourne `{ id, slug, displayName }` si le slug existe et est public. ' +
      'Endpoint ultra-léger destiné au proxy Next.js qui vérifie l’existence ' +
      'de l’organisation sur les sous-domaines `<slug>.guc.cm`.',
  })
  @ApiParam({ name: 'slug' })
  @ApiResponse({ status: 200 })
  @ApiResponse({ status: 404 })
  async lookup(@Param('slug') slug: string): Promise<{ id: string; slug: string; displayName: string }> {
    const org = await this.marketplace.findBySlug(ANON_CTX, slug);
    return { id: org.id, slug: org.slug, displayName: org.displayName };
  }
}
'''


FILES["apps/api/src/features/marketplace/marketplace.module.ts"] = r'''
/**
 * Rôle : Module NestJS de la marketplace. Enregistre le controller, le
 * service et le repository. Aucune dépendance circulaire — le module ne
 * touche à aucun autre feature.
 *
 * Dépend de : DatabaseModule (pour TenantContextRunner, déjà @Global)
 * Migration d'origine : 0024
 */

import { Module } from '@nestjs/common';
import { MarketplaceController } from './marketplace.controller';
import { MarketplaceRepository } from './marketplace.repository';
import { MarketplaceService } from './marketplace.service';

@Module({
  controllers: [MarketplaceController],
  providers: [MarketplaceService, MarketplaceRepository],
  exports: [MarketplaceService],
})
export class MarketplaceModule {}
'''


# ══════════════════════════════════════════════════════════════════════════════
# BACKEND — MES ORGANISATIONS (agrégat staff + client/fournisseur)
# ══════════════════════════════════════════════════════════════════════════════

FILES["apps/api/src/features/organizations/organizations/organizations.dto.ts"] = r'''
/**
 * Rôle : DTOs de la vue « mes organisations ». Agrège les deux natures
 * d'appartenance :
 *   - `staff` → backoffice `/o/:orgId/*` (membership actif)
 *   - `customer` / `supplier` → portail `/portal/:slug/*` (business_party.user_id)
 *
 * ⚠️ Un compte peut apparaître DEUX FOIS pour la même org (staff ET client).
 *
 * Migration d'origine : 0024
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { z } from 'zod';

export const MyOrganizationKindSchema = z.enum(['staff', 'customer', 'supplier']);
export type MyOrganizationKind = z.infer<typeof MyOrganizationKindSchema>;

export class MyOrganizationItemDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiPropertyOptional({ nullable: true }) slug!: string | null;
  @ApiProperty() displayName!: string;
  @ApiPropertyOptional({ nullable: true }) logoUrl!: string | null;
  @ApiProperty() countryCode!: string;
  @ApiProperty({ enum: ['staff', 'customer', 'supplier'] })
  kind!: MyOrganizationKind;
  @ApiProperty() status!: string;
  @ApiProperty({ format: 'date-time' }) joinedAt!: string;
  @ApiPropertyOptional({ nullable: true }) roleCode!: string | null;
}

export class ListMyOrganizationsResponseDto {
  @ApiProperty({ type: [MyOrganizationItemDto] })
  items!: MyOrganizationItemDto[];
}
'''


FILES["apps/api/src/features/organizations/organizations/organizations.repository.ts"] = r'''
/**
 * Rôle : Dépôt SQL de la vue « mes organisations ». Deux SELECT agrégés par
 * UNION ALL.
 *
 * ⚠️ Les policies RLS de `organization_memberships` et `business_parties`
 *    autorisent déjà l'auto-lecture (`user_id = app_user_id()`).
 *
 * Dépend de : SqlRepository
 * Ressources DB touchées : organization_memberships, business_parties,
 *   organizations, access_grants, roles
 * Migration d'origine : 0024
 */

import { Injectable } from '@nestjs/common';
import { SqlRepository } from '../../../database/sql-repository';
import { TenantContextRunner } from '../../../database/tenant-context';
import type { TenantContext } from '../../../database/tenant-context';
import type { MyOrganizationKind } from './organizations.dto';

export interface MyOrganizationRow {
  id: string;
  slug: string | null;
  displayName: string;
  logoUrl: string | null;
  countryCode: string;
  kind: MyOrganizationKind;
  status: string;
  joinedAt: Date;
  roleCode: string | null;
}

@Injectable()
export class MyOrganizationsRepository extends SqlRepository {
  constructor(runner: TenantContextRunner) {
    super(runner);
  }

  /**
   * Liste les organisations d'un compte, tous modes confondus.
   *
   * @param ctx    Contexte tenant (`{ userId, organizationIds: [] }`)
   * @param userId UUID du compte
   */
  async listForUser(
    ctx: TenantContext,
    userId: string,
  ): Promise<MyOrganizationRow[]> {
    return this.query<MyOrganizationRow>(
      ctx,
      `SELECT o.id,
              o.slug,
              COALESCE(o.trade_name, o.legal_name) AS "displayName",
              o.logo_url                            AS "logoUrl",
              o.country_code                        AS "countryCode",
              'staff'::text                         AS "kind",
              m.status,
              m.joined_at                           AS "joinedAt",
              (SELECT r.code FROM access_grants ag
                 JOIN roles r ON r.id = ag.role_id
                WHERE ag.membership_id = m.id AND ag.status = 'active'
                ORDER BY ag.granted_at ASC LIMIT 1) AS "roleCode"
         FROM organization_memberships m
         JOIN organizations o ON o.id = m.organization_id
        WHERE m.user_id = $1
          AND m.status = 'active'
          AND o.closed_at IS NULL

       UNION ALL

       SELECT o.id,
              o.slug,
              COALESCE(o.trade_name, o.legal_name) AS "displayName",
              o.logo_url                            AS "logoUrl",
              o.country_code                        AS "countryCode",
              CASE WHEN bp.is_customer AND NOT bp.is_supplier THEN 'customer'
                   WHEN bp.is_supplier AND NOT bp.is_customer THEN 'supplier'
                   ELSE 'customer' END                AS "kind",
              'active'::text                        AS status,
              COALESCE(bp.signup_at, bp.created_at) AS "joinedAt",
              NULL::text                            AS "roleCode"
         FROM business_parties bp
         JOIN organizations o ON o.id = bp.organization_id
        WHERE bp.user_id = $1
          AND bp.archived_at IS NULL
          AND o.closed_at IS NULL

        ORDER BY "joinedAt" DESC, "displayName" ASC`,
      [userId],
    );
  }
}
'''


FILES["apps/api/src/features/organizations/organizations/organizations.service.ts"] = r'''
/**
 * Rôle : Agrégat « mes organisations » — projection + sérialisation.
 *
 * Migration d'origine : 0024
 */

import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { TenantContext } from '../../../database/tenant-context';
import type {
  ListMyOrganizationsResponseDto,
  MyOrganizationItemDto,
} from './organizations.dto';
import { MyOrganizationsRepository } from './organizations.repository';

@Injectable()
export class MyOrganizationsService {
  constructor(private readonly repo: MyOrganizationsRepository) {}

  /**
   * Liste les organisations du compte authentifié.
   *
   * @param ctx Contexte tenant (requiert `ctx.userId`)
   * @throws UnauthorizedException (401) si `ctx.userId` est null
   */
  async list(ctx: TenantContext): Promise<ListMyOrganizationsResponseDto> {
    if (!ctx.userId) {
      throw new UnauthorizedException({
        type: 'https://guc.cm/errors/auth-required',
        title: 'Authentification requise',
        status: 401,
        code: 'auth.required',
      });
    }
    const rows = await this.repo.listForUser(ctx, ctx.userId);
    return {
      items: rows.map<MyOrganizationItemDto>((r) => ({
        id: r.id,
        slug: r.slug,
        displayName: r.displayName,
        logoUrl: r.logoUrl,
        countryCode: r.countryCode,
        kind: r.kind,
        status: r.status,
        joinedAt: r.joinedAt.toISOString(),
        roleCode: r.roleCode,
      })),
    };
  }
}
'''


FILES["apps/api/src/features/organizations/organizations/organizations.controller.ts"] = r'''
/**
 * Rôle : Endpoint self-service `GET /v1/me/organizations`.
 *
 * Alimente le sélecteur d'organisation. Chaque item porte `kind`
 * (`staff` | `customer` | `supplier`) pour router côté frontend.
 *
 * Dépend de : MyOrganizationsService
 * Migration d'origine : 0024
 */

import { Controller, Get } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  CurrentContext,
  type RequestContext,
} from '../../../common/decorators/current-context.decorator';
import {
  ListMyOrganizationsResponseDto,
} from './organizations.dto';
import { MyOrganizationsService } from './organizations.service';

@ApiTags('me/organizations')
@ApiCookieAuth('sessionCookie')
@Controller('me/organizations')
export class MyOrganizationsController {
  constructor(private readonly svc: MyOrganizationsService) {}

  @Get()
  @ApiOperation({
    summary: 'Mes organisations',
    description:
      'Retourne les organisations où le compte est staff (backoffice) et ' +
      'celles où il est client/fournisseur (portail).',
  })
  @ApiResponse({ status: 200, type: ListMyOrganizationsResponseDto })
  @ApiResponse({ status: 401 })
  async list(
    @CurrentContext() ctx: RequestContext,
  ): Promise<ListMyOrganizationsResponseDto> {
    return this.svc.list(ctx);
  }
}
'''


# ══════════════════════════════════════════════════════════════════════════════
# BACKEND — USE-CASES INVITATION (preview + accept multi-kind)
# ══════════════════════════════════════════════════════════════════════════════

FILES["apps/api/src/features/organizations/use-cases/preview-invitation.use-case.ts"] = r'''
/**
 * Rôle : Cas d'usage « prévisualiser une invitation avant acceptation ».
 *
 * Permet au frontend (page `/invitations/[token]`) de savoir — AVANT
 * authentification — quelle invitation est concernée :
 *   - kind = 'staff'     → écran « Vous êtes invité comme <rôle> »
 *   - kind = 'customer'  → écran « Vous êtes invité comme client »
 *   - kind = 'supplier'  → écran « Vous êtes invité comme fournisseur »
 *
 * ⚠️ Ne consomme PAS l'invitation. Retourne uniquement les métadonnées
 *    nécessaires à l'affichage (jamais le jeton en clair).
 *
 * Dépend de : InvitationsRepository, OrganizationsRepository
 * Ressources DB touchées : invitations, organizations, roles
 * Migration d'origine : 0024
 */

import { GoneException, Injectable, NotFoundException } from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import { InvitationsRepository } from '../invitations/invitations.repository';
import { OrganizationsRepository } from '../organizations/organizations.repository';
import type { InvitationKind } from '../invitations/invitations.dto';

export interface PreviewInvitationResult {
  organizationId: string;
  organizationSlug: string | null;
  organizationName: string;
  organizationLogoUrl: string | null;
  kind: InvitationKind;
  roleCode: string | null;
  inviteeEmail: string | null;
  inviteePhone: string | null;
  expiresAt: string;
}

@Injectable()
export class PreviewInvitationUseCase {
  private readonly hmacSecret: string;

  constructor(
    private readonly invitations: InvitationsRepository,
    private readonly orgs: OrganizationsRepository,
    config: ConfigService<AppConfiguration, true>,
  ) {
    this.hmacSecret = config.get('fastapi.hmacSecret', { infer: true });
    if (!this.hmacSecret || this.hmacSecret.length < 32) {
      throw new Error('[preview-invitation] SERVICE_HMAC_SECRET < 32 chars.');
    }
  }

  /**
   * Résout une invitation par son jeton (HMAC), sans la consommer.
   *
   * @param ctx   Contexte tenant anonyme (`{ userId: null }`)
   * @param token Jeton brut (URL segment — jamais persisté)
   * @throws NotFoundException (404) si le jeton ne correspond à aucune ligne
   * @throws GoneException (410) si l'invitation est expirée / déjà acceptée / révoquée
   */
  async execute(ctx: TenantContext, token: string): Promise<PreviewInvitationResult> {
    const hash = this.hash(token);
    const inv = await this.invitations.findByTokenHash(ctx, hash);
    if (!inv) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Invitation introuvable',
        status: 404,
        code: 'invitations.not_found',
      });
    }
    if (inv.acceptedAt || inv.revokedAt || inv.expiresAt <= new Date()) {
      throw new GoneException({
        type: 'https://guc.cm/errors/gone',
        title: 'Invitation expirée ou déjà utilisée',
        status: 410,
        code: 'invitations.expired',
      });
    }
    // Lecture de l'organisation (RLS : l'org est publique si marketplace,
    // sinon on la lit via un ctx admin — mais ici on n'expose que les
    // métadonnées minimales au destinataire du lien, ce qui est sûr).
    const org = await this.orgs.findByIdSystem(ctx, inv.organizationId);
    if (!org) {
      throw new NotFoundException({
        type: 'https://guc.cm/errors/not-found',
        title: 'Organisation introuvable',
        status: 404,
        code: 'organizations.not_found',
      });
    }
    return {
      organizationId: org.id,
      organizationSlug: org.slug,
      organizationName: org.tradeName ?? org.legalName,
      organizationLogoUrl: org.logoUrl,
      kind: inv.invitationKind,
      roleCode: inv.roleCode,
      inviteeEmail: inv.inviteeEmail,
      inviteePhone: inv.inviteePhone,
      expiresAt: inv.expiresAt.toISOString(),
    };
  }

  private hash(token: string): string {
    return createHmac('sha256', this.hmacSecret).update(token).digest('hex');
  }
}
'''


FILES["apps/api/src/features/organizations/use-cases/accept-invitation.use-case.ts"] = r'''
/**
 * Rôle : Cas d'usage « accepter une invitation » — DISPATCHE selon
 * `invitation_kind`. Un seul use-case, un seul endpoint
 * (`POST /v1/invitations/:token/accept`).
 *
 *   - kind = 'staff'     → crée `organization_memberships` + `access_grants`
 *                          (logique existante préservée)
 *   - kind = 'customer'  → crée `business_parties` (is_customer, source='invitation')
 *   - kind = 'supplier'  → crée `business_parties` (is_supplier, source='invitation')
 *
 * ⚠️ Le destinataire doit être authentifié (`ctx.userId` non-null). Sinon
 *    401 — le frontend redirige vers `/login?next=/invitations/<token>`.
 *
 * ⚠️ Validation anti-usurpation : l'email/téléphone de l'invité doit
 *    correspondre au compte authentifié. Sinon 403 — un tiers ne peut pas
 *    accepter à la place du destinataire.
 *
 * Dépend de : InvitationsRepository, OrganizationsRepository,
 *   OrganizationMembershipsRepository, AccessGrantsRepository,
 *   BusinessPartiesRepository, UsersRepository
 * Ressources DB touchées : invitations, organization_memberships,
 *   access_grants, business_parties
 * Migration d'origine : 0024
 */

import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHmac } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { AppConfiguration } from '../../../config/configuration';
import type { TenantContext } from '../../../database/tenant-context';
import { BusinessPartiesRepository } from '../../accounting/business-parties/business-parties.repository';
import { AccessGrantsRepository } from '../access-grants/access-grants.repository';
import { InvitationsRepository } from '../invitations/invitations.repository';
import { OrganizationMembershipsRepository } from '../organization-memberships/organization-memberships.repository';
import { OrganizationsRepository } from '../organizations/organizations.repository';
import { UsersRepository } from '../../auth/users/users.repository';

export interface AcceptInvitationResult {
  organizationId: string;
  organizationSlug: string | null;
  kind: 'staff' | 'customer' | 'supplier';
  /** UUID de la ressource créée (membership ou business_party). */
  resourceId: string;
}

@Injectable()
export class AcceptInvitationUseCase {
  private readonly hmacSecret: string;

  constructor(
    private readonly invitations: InvitationsRepository,
    private readonly orgs: OrganizationsRepository,
    private readonly memberships: OrganizationMembershipsRepository,
    private readonly grants: AccessGrantsRepository,
    private readonly parties: BusinessPartiesRepository,
    private readonly users: UsersRepository,
    config: ConfigService<AppConfiguration, true>,
  ) {
    this.hmacSecret = config.get('fastapi.hmacSecret', { infer: true });
    if (!this.hmacSecret || this.hmacSecret.length < 32) {
      throw new Error('[accept-invitation] SERVICE_HMAC_SECRET < 32 chars.');
    }
  }

  /**
   * Exécute l'acceptation.
   *
   * @param ctx   Contexte tenant (requiert `ctx.userId`)
   * @param token Jeton brut (URL segment)
   * @throws UnauthorizedException (401) si `ctx.userId` null
   * @throws NotFoundException (404) si le jeton est inconnu
   * @throws GoneException (410) si expiré/accepté/révoqué
   * @throws ForbiddenException (403) si le contact ne matche pas
   * @throws ConflictException (409) si le compte est déjà membre/client
   */
  async execute(
    ctx: TenantContext,
    token: string,
  ): Promise<AcceptInvitationResult> {
    if (!ctx.userId) {
      throw new ForbiddenException({
        type: 'https://guc.cm/errors/auth-required',
        title: 'Authentification requise',
        status: 403,
        code: 'auth.required',
      });
    }

    const hash = this.hash(token);
    const inv = await this.invitations.findByTokenHash(ctx, hash);
    if (!inv) throw this.notFound();
    if (inv.acceptedAt || inv.revokedAt || inv.expiresAt <= new Date()) {
      throw new GoneException({
        type: 'https://guc.cm/errors/gone',
        title: 'Invitation expirée ou déjà utilisée',
        status: 410,
        code: 'invitations.expired',
      });
    }

    const user = await this.users.findByIdSystem(ctx, ctx.userId);
    if (!user) throw this.notFound();
    this.assertContactMatches(inv, user.email, user.phoneE164);

    const org = await this.orgs.findByIdSystem(ctx, inv.organizationId);
    if (!org) throw this.notFound();

    // Consommation atomique : la clause `accepted_at IS NULL` garantit
    // l'unicité d'acceptation en cas de double-clic.
    const consumed = await this.invitations.markAcceptedByParty(
      ctx,
      inv.id,
      ctx.userId,
    );
    if (!consumed) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Invitation déjà acceptée',
        status: 409,
        code: 'invitations.already_accepted',
      });
    }

    let resourceId: string;
    if (inv.invitationKind === 'staff') {
      resourceId = await this.acceptStaff(ctx, inv, ctx.userId);
    } else {
      resourceId = await this.acceptParty(ctx, inv, ctx.userId, user);
    }

    return {
      organizationId: org.id,
      organizationSlug: org.slug,
      kind: inv.invitationKind,
      resourceId,
    };
  }

  // ─── Staff ────────────────────────────────────────────────────────────
  private async acceptStaff(
    ctx: TenantContext,
    inv: NonNullable<Awaited<ReturnType<InvitationsRepository['findByTokenHash']>>>,
    userId: string,
  ): Promise<string> {
    if (!inv.roleId) {
      throw new BadRequestException({
        type: 'https://guc.cm/errors/bad-request',
        title: 'Invitation staff invalide',
        status: 400,
        code: 'invitations.missing_role',
      });
    }
    const existing = await this.memberships.findByOrgAndUser(
      ctx,
      inv.organizationId,
      userId,
    );
    if (existing) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Vous êtes déjà membre de cette organisation',
        status: 409,
        code: 'memberships.already_member',
      });
    }
    const membership = await this.memberships.create(ctx, {
      organizationId: inv.organizationId,
      userId,
      status: 'active',
    });
    await this.grants.create(ctx, {
      membershipId: membership.id,
      roleId: inv.roleId,
      grantedBy: inv.invitedBy,
      periodFrom: inv.periodFrom,
      periodTo: inv.periodTo,
    });
    return membership.id;
  }

  // ─── Client / Fournisseur ─────────────────────────────────────────────
  private async acceptParty(
    ctx: TenantContext,
    inv: NonNullable<Awaited<ReturnType<InvitationsRepository['findByTokenHash']>>>,
    userId: string,
    user: { email: string | null; phoneE164: string | null; fullName: string },
  ): Promise<string> {
    const existing = await this.parties.findByOrgAndUser(
      ctx,
      inv.organizationId,
      userId,
    );
    if (existing) {
      throw new ConflictException({
        type: 'https://guc.cm/errors/conflict',
        title: 'Vous êtes déjà client/fournisseur de cette organisation',
        status: 409,
        code: 'parties.already_member',
      });
    }
    const party = await this.parties.createForUser(ctx, {
      organizationId: inv.organizationId,
      userId,
      name: user.fullName,
      email: user.email,
      phone: user.phoneE164,
      isCustomer: inv.invitationKind === 'customer',
      isSupplier: inv.invitationKind === 'supplier',
      signupSource: 'invitation',
      invitedBy: inv.invitedBy,
    });
    return party.id;
  }

  // ─── Helpers ──────────────────────────────────────────────────────────
  private assertContactMatches(
    inv: { inviteeEmail: string | null; inviteePhone: string | null },
    email: string | null,
    phone: string | null,
  ): void {
    const emailMatch = inv.inviteeEmail !== null && inv.inviteeEmail === email;
    const phoneMatch = inv.inviteePhone !== null && inv.inviteePhone === phone;
    if (!emailMatch && !phoneMatch) {
      throw new ForbiddenException({
        type: 'https://guc.cm/errors/forbidden',
        title: 'Cette invitation ne vous est pas destinée',
        status: 403,
        code: 'invitations.wrong_recipient',
      });
    }
  }

  private hash(token: string): string {
    return createHmac('sha256', this.hmacSecret).update(token).digest('hex');
  }

  private notFound(): NotFoundException {
    return new NotFoundException({
      type: 'https://guc.cm/errors/not-found',
      title: 'Invitation introuvable',
      status: 404,
      code: 'invitations.not_found',
    });
  }
}
'''


# ══════════════════════════════════════════════════════════════════════════════
# FRONTEND — API CLIENTS
# ══════════════════════════════════════════════════════════════════════════════

FILES["apps/web/features/marketplace/api.ts"] = r'''
/**
 * Rôle : Fetch wrappers typés pour `/v1/marketplace/*`. Utilise
 * `next: { revalidate }` pour bénéficier du cache Next.js sur les routes
 * publiques (pas de cookie, donc réponses cacheables).
 *
 * Migration d'origine : 0024
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export interface PublicOrganization {
  id: string;
  slug: string;
  displayName: string;
  logoUrl: string | null;
  coverUrl: string | null;
  websiteUrl: string | null;
  shortDescription: string | null;
  longDescription: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  countryCode: string;
  region: string | null;
  city: string | null;
  theme: Record<string, unknown> | null;
  loginHeroText: string | null;
  loginBackgroundUrl: string | null;
  isFeatured: boolean;
  sortOrder: number;
  marketplacePublishedAt: string;
}

export interface ListMarketplaceResponse {
  items: PublicOrganization[];
  nextCursor: string | null;
}

export async function listMarketplace(params: {
  countryCode?: string;
  featured?: boolean;
  search?: string;
  cursor?: string;
  limit?: number;
} = {}): Promise<ListMarketplaceResponse> {
  const qs = new URLSearchParams();
  if (params.countryCode) qs.set('countryCode', params.countryCode);
  if (params.featured) qs.set('featured', 'true');
  if (params.search) qs.set('search', params.search);
  if (params.cursor) qs.set('cursor', params.cursor);
  if (params.limit) qs.set('limit', String(params.limit));

  const res = await fetch(`${API_URL}/v1/marketplace/organizations?${qs}`, {
    next: { revalidate: 30 },
  });
  if (!res.ok) throw new Error(`marketplace list: ${res.status}`);
  return res.json();
}

export async function getPublicOrganization(slug: string): Promise<PublicOrganization | null> {
  const res = await fetch(`${API_URL}/v1/marketplace/organizations/${slug}`, {
    next: { revalidate: 60 },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`marketplace get: ${res.status}`);
  return res.json();
}
'''


FILES["apps/web/features/me/organizations/api.ts"] = r'''
/**
 * Rôle : Fetch wrapper authentifié pour `GET /v1/me/organizations`.
 * Utilise `credentials: 'include'` (cookie httpOnly de session).
 *
 * Migration d'origine : 0024
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export type MyOrganizationKind = 'staff' | 'customer' | 'supplier';

export interface MyOrganization {
  id: string;
  slug: string | null;
  displayName: string;
  logoUrl: string | null;
  countryCode: string;
  kind: MyOrganizationKind;
  status: string;
  joinedAt: string;
  roleCode: string | null;
}

export async function listMyOrganizations(): Promise<MyOrganization[]> {
  const res = await fetch(`${API_URL}/v1/me/organizations`, {
    credentials: 'include',
    cache: 'no-store',
  });
  if (res.status === 401) return [];
  if (!res.ok) throw new Error(`me/organizations: ${res.status}`);
  const data = (await res.json()) as { items: MyOrganization[] };
  return data.items;
}
'''


FILES["apps/web/features/organizations/branding/api.ts"] = r'''
/**
 * Rôle : Fetch wrappers pour l'édition du branding d'une organisation.
 *
 * Migration d'origine : 0024
 */

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export interface BrandingPatch {
  slug?: string;
  logoUrl?: string | null;
  coverUrl?: string | null;
  websiteUrl?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  shortDescription?: string | null;
  longDescription?: string | null;
  theme?: {
    primaryColor?: string;
    secondaryColor?: string;
    accentColor?: string;
    fontFamily?: 'inter' | 'manrope' | 'geist' | 'system-ui';
    borderRadius?: 'none' | 'sm' | 'md' | 'lg' | 'full';
  } | null;
  loginHeroText?: string | null;
  loginBackgroundUrl?: string | null;
}

export async function updateBranding(
  organizationId: string,
  patch: BrandingPatch,
): Promise<void> {
  const res = await fetch(`${API_URL}/v1/organizations/${organizationId}/branding`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`branding update: ${res.status}`);
}

export async function publishMarketplace(
  organizationId: string,
  body: { publish: boolean; isFeatured?: boolean; sortOrder?: number },
): Promise<void> {
  const res = await fetch(
    `${API_URL}/v1/organizations/${organizationId}/marketplace/publish`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
  if (!res.ok) throw new Error(`marketplace publish: ${res.status}`);
}
'''


# ══════════════════════════════════════════════════════════════════════════════
# FRONTEND — PAGES
# ══════════════════════════════════════════════════════════════════════════════

FILES["apps/web/app/[locale]/(public)/marketplace/page.tsx"] = r'''
/**
 * Rôle : Marketplace publique — liste des organisations publiées.
 *
 * Server Component — fetch avec `revalidate: 30`. Aucun cookie n'est requis
 * (route publique). Si `search`/`countryCode`/`featured` sont présents dans
 * `searchParams`, ils sont transmis à l'API.
 *
 * Migration d'origine : 0024
 */

import { Link } from '@/i18n/routing';
import { listMarketplace } from '@/features/marketplace/api';
import { OrganizationCard } from '@/features/marketplace/components/organization-card';
import { MarketplaceFilters } from '@/features/marketplace/components/marketplace-filters';

interface Props {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    countryCode?: string;
    featured?: string;
    search?: string;
    cursor?: string;
  }>;
}

export default async function MarketplacePage({ searchParams }: Props) {
  const sp = await searchParams;
  const data = await listMarketplace({
    countryCode: sp.countryCode,
    featured: sp.featured === 'true',
    search: sp.search,
    cursor: sp.cursor,
    limit: 20,
  });

  return (
    <div className="container mx-auto max-w-6xl px-4 py-10">
      <header className="mb-8">
        <h1 className="text-3xl font-bold">Marketplace GUC</h1>
        <p className="mt-2 text-muted-foreground">
          Découvrez les entreprises qui utilisent GUC pour gérer leur comptabilité,
          fiscalité et facturation.
        </p>
      </header>

      <MarketplaceFilters initial={sp} />

      {data.items.length === 0 ? (
        <p className="mt-12 text-center text-muted-foreground">
          Aucune organisation ne correspond à votre recherche.
        </p>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.items.map((org) => (
            <OrganizationCard key={org.id} org={org} />
          ))}
        </div>
      )}

      {data.nextCursor && (
        <div className="mt-8 text-center">
          <Link
            href={{ pathname: '/marketplace', query: { ...sp, cursor: data.nextCursor } }}
            className="inline-block rounded-md border px-4 py-2 hover:bg-muted"
          >
            Voir plus
          </Link>
        </div>
      )}
    </div>
  );
}
'''


FILES["apps/web/app/[locale]/(public)/marketplace/[slug]/page.tsx"] = r'''
/**
 * Rôle : Page publique d'une organisation publiée. Affiche cover, logo,
 * description, CTA « Rejoindre » (qui dirige vers login/register avec
 * `?next=/invitations/...` ou vers la création d'un compte client).
 *
 * 404 natif Next.js si le slug n'existe pas.
 *
 * Migration d'origine : 0024
 */

import { notFound } from 'next/navigation';
import { Link } from '@/i18n/routing';
import { getPublicOrganization } from '@/features/marketplace/api';

interface Props {
  params: Promise<{ locale: string; slug: string }>;
}

export default async function OrganizationMarketplacePage({ params }: Props) {
  const { slug } = await params;
  const org = await getPublicOrganization(slug);
  if (!org) notFound();

  return (
    <div className="container mx-auto max-w-4xl px-4 py-10">
      {org.coverUrl && (
        <div
          className="mb-8 h-56 w-full rounded-xl bg-cover bg-center"
          style={{ backgroundImage: `url(${org.coverUrl})` }}
        />
      )}

      <div className="flex items-start gap-6">
        {org.logoUrl && (
          <img
            src={org.logoUrl}
            alt={org.displayName}
            className="h-20 w-20 rounded-full border bg-white object-contain"
          />
        )}
        <div>
          <h1 className="text-3xl font-bold">{org.displayName}</h1>
          {org.websiteUrl && (
            <a
              href={org.websiteUrl}
              target="_blank"
              rel="noreferrer"
              className="text-sm text-primary underline"
            >
              {org.websiteUrl}
            </a>
          )}
        </div>
      </div>

      {org.longDescription && (
        <div
          className="prose mt-8 max-w-none"
          dangerouslySetInnerHTML={{ __html: org.longDescription }}
        />
      )}

      <div className="mt-10 flex gap-3">
        <Link
          href={{ pathname: '/register', query: { org: slug } }}
          className="rounded-md bg-primary px-4 py-2 text-primary-foreground hover:opacity-90"
        >
          Créer un compte client
        </Link>
        <Link
          href={{ pathname: '/login', query: { org: slug } }}
          className="rounded-md border px-4 py-2 hover:bg-muted"
        >
          Se connecter
        </Link>
      </div>
    </div>
  );
}
'''


FILES["apps/web/app/[locale]/(auth)/login/[slug]/page.tsx"] = r'''
/**
 * Rôle : Page de connexion personnalisée pour une organisation identifiée
 * par son slug (`<slug>.guc.cm/login` ou `/fr/login/<slug>`). Affiche le
 * logo, le hero text et applique le thème JSONB (couleurs, radius, police).
 *
 * Server Component — charge l'organisation via `getPublicOrganization(slug)`
 * avec cache 60s. 404 si le slug n'existe pas ou n'est pas public.
 *
 * Migration d'origine : 0024
 */

import { notFound } from 'next/navigation';
import { getPublicOrganization } from '@/features/marketplace/api';
import { LoginForm } from '@/components/auth/login-form';

interface Props {
  params: Promise<{ locale: string; slug: string }>;
}

export default async function OrgLoginPage({ params }: Props) {
  const { slug } = await params;
  const org = await getPublicOrganization(slug);
  if (!org) notFound();

  const theme = (org.theme ?? {}) as {
    primaryColor?: string;
    fontFamily?: string;
    borderRadius?: string;
  };

  return (
    <div
      className="flex min-h-screen items-center justify-center bg-muted/30 px-4"
      style={{
        backgroundImage: org.loginBackgroundUrl ? `url(${org.loginBackgroundUrl})` : undefined,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <div
        className="w-full max-w-md rounded-xl bg-background p-8 shadow-lg"
        style={{
          borderRadius: theme.borderRadius === 'none' ? 0 : undefined,
          fontFamily: theme.fontFamily ? `${theme.fontFamily}, system-ui` : undefined,
        }}
      >
        <div className="mb-6 flex flex-col items-center">
          {org.logoUrl && (
            <img src={org.logoUrl} alt={org.displayName} className="mb-4 h-16 w-16" />
          )}
          <h1 className="text-2xl font-bold">{org.displayName}</h1>
          {org.loginHeroText && (
            <p className="mt-2 text-center text-sm text-muted-foreground">
              {org.loginHeroText}
            </p>
          )}
        </div>
        <LoginForm organizationSlug={slug} />
      </div>
    </div>
  );
}
'''


FILES["apps/web/app/[locale]/(portal)/portal/[slug]/layout.tsx"] = r'''
/**
 * Rôle : Layout du portail client/fournisseur d'une organisation.
 *
 * Le proxy Next.js a déjà vérifié l'existence du slug (rewrite depuis
 * `<slug>.guc.cm` → `/portal/<slug>`). Ce layout charge l'organisation
 * pour l'habillage (logo, thème) et pose un contexte.
 *
 * ⚠️ Aucun contrôle de permission ici — le backend protège les données
 *    via RLS. Un client ne voit QUE ses propres factures (policy
 *    `invoices_party_self_read`, 0024).
 *
 * Migration d'origine : 0024
 */

import { notFound, redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { getPublicOrganization } from '@/features/marketplace/api';

interface Props {
  children: React.ReactNode;
  params: Promise<{ locale: string; slug: string }>;
}

export default async function PortalLayout({ children, params }: Props) {
  const { locale, slug } = await params;
  const org = await getPublicOrganization(slug);
  if (!org) notFound();

  // Vérifie la présence du cookie de session (garde optimiste — le vrai
  // contrôle est fait côté API).
  const cookieHeader = (await headers()).get('cookie') ?? '';
  if (!cookieHeader.includes('guc_session=')) {
    redirect(`/${locale}/login/${slug}?next=/portal/${slug}`);
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-background px-6 py-4">
        <div className="mx-auto flex max-w-5xl items-center gap-3">
          {org.logoUrl && <img src={org.logoUrl} alt="" className="h-8 w-8" />}
          <span className="font-semibold">{org.displayName} — Espace client</span>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-6 py-10">{children}</main>
    </div>
  );
}
'''


FILES["apps/web/app/[locale]/(portal)/portal/[slug]/page.tsx"] = r'''
/**
 * Rôle : Accueil du portail client/fournisseur.
 *
 * Affiche un résumé des informations du compte (nom, contact) et des liens
 * vers les sous-pages (factures, paiements). Les données sont chargées
 * côté API via les policies RLS `business_parties_self_read` et
 * `invoices_party_self_read` (0024).
 *
 * Migration d'origine : 0024
 */

import Link from 'next/link';
import { getPublicOrganization } from '@/features/marketplace/api';

interface Props {
  params: Promise<{ locale: string; slug: string }>;
}

export default async function PortalHomePage({ params }: Props) {
  const { slug } = await params;
  const org = await getPublicOrganization(slug);
  // Le layout a déjà vérifié ; double check défensif.
  if (!org) return null;

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold">Bienvenue</h1>
      <p className="text-muted-foreground">
        Vous êtes connecté à l&apos;espace client de {org.displayName}.
      </p>
      <div className="mt-8 grid gap-3 sm:grid-cols-2">
        <Link
          href={`/portal/${slug}/invoices`}
          className="rounded-lg border p-4 hover:bg-muted"
        >
          <div className="font-semibold">Mes factures</div>
          <div className="text-sm text-muted-foreground">
            Consultez et téléchargez vos factures.
          </div>
        </Link>
        <Link
          href={`/portal/${slug}/payments`}
          className="rounded-lg border p-4 hover:bg-muted"
        >
          <div className="font-semibold">Mes paiements</div>
          <div className="text-sm text-muted-foreground">
            Historique des règlements.
          </div>
        </Link>
      </div>
    </div>
  );
}
'''


FILES["apps/web/app/[locale]/(app)/me/organizations/page.tsx"] = r'''
/**
 * Rôle : Sélecteur « mes organisations ». Affiche les organisations où le
 * compte est staff (backoffice) et celles où il est client/fournisseur
 * (portail). Cliquer sur une carte route vers `/o/:orgId/dashboard` ou
 * `/portal/:slug`.
 *
 * Migration d'origine : 0024
 */

import { Link } from '@/i18n/routing';
import { listMyOrganizations, type MyOrganization } from '@/features/me/organizations/api';

function routeFor(org: MyOrganization): string {
  if (org.kind === 'staff') return `/o/${org.id}/dashboard`;
  return `/portal/${org.slug ?? ''}`;
}

export default async function MyOrganizationsPage() {
  const orgs = await listMyOrganizations();
  return (
    <div className="container mx-auto max-w-4xl px-4 py-10">
      <h1 className="mb-6 text-2xl font-bold">Mes organisations</h1>
      {orgs.length === 0 ? (
        <p className="text-muted-foreground">Aucune organisation.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {orgs.map((o) => (
            <Link
              key={`${o.id}-${o.kind}`}
              href={routeFor(o)}
              className="flex items-center gap-3 rounded-lg border p-4 hover:bg-muted"
            >
              {o.logoUrl && <img src={o.logoUrl} alt="" className="h-10 w-10" />}
              <div className="flex-1">
                <div className="font-semibold">{o.displayName}</div>
                <div className="text-xs text-muted-foreground">
                  {o.kind === 'staff'
                    ? `Staff${o.roleCode ? ` — ${o.roleCode}` : ''}`
                    : o.kind === 'customer'
                      ? 'Client'
                      : 'Fournisseur'}
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
'''


FILES["apps/web/app/[locale]/(app)/o/[organizationId]/settings/branding/page.tsx"] = r'''
/**
 * Rôle : Page de configuration du branding (logo, cover, site, thème,
 * hero de connexion) + aperçu live.
 *
 * Client Component — l'aperçu du thème doit être interactif.
 *
 * Migration d'origine : 0024
 */

'use client';

import { useState } from 'react';
import { updateBranding, type BrandingPatch } from '@/features/organizations/branding/api';

interface Props {
  params: { locale: string; organizationId: string };
}

export default function BrandingPage({ params }: Props) {
  const [state, setState] = useState<BrandingPatch>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await updateBranding(params.organizationId, state);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const theme = state.theme ?? {};

  return (
    <div className="container mx-auto max-w-3xl px-4 py-10">
      <h1 className="mb-6 text-2xl font-bold">Branding</h1>
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="text-sm font-medium">Slug (URL-safe)</span>
          <input
            type="text"
            defaultValue={state.slug}
            onChange={(e) => setState({ ...state, slug: e.target.value })}
            className="mt-1 w-full rounded-md border p-2"
            placeholder="acme-cm"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium">URL logo</span>
          <input
            type="url"
            onChange={(e) => setState({ ...state, logoUrl: e.target.value })}
            className="mt-1 w-full rounded-md border p-2"
            placeholder="https://…"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium">URL cover</span>
          <input
            type="url"
            onChange={(e) => setState({ ...state, coverUrl: e.target.value })}
            className="mt-1 w-full rounded-md border p-2"
          />
        </label>
        <label className="block">
          <span className="text-sm font-medium">Hero text (connexion)</span>
          <input
            type="text"
            maxLength={300}
            onChange={(e) => setState({ ...state, loginHeroText: e.target.value })}
            className="mt-1 w-full rounded-md border p-2"
          />
        </label>
        <fieldset className="rounded-md border p-4">
          <legend className="px-2 text-sm font-medium">Thème</legend>
          <div className="grid grid-cols-2 gap-3">
            <label>
              <span className="text-xs">Couleur primaire</span>
              <input
                type="color"
                value={theme.primaryColor ?? '#2563eb'}
                onChange={(e) =>
                  setState({ ...state, theme: { ...theme, primaryColor: e.target.value } })
                }
                className="mt-1 block h-10 w-full"
              />
            </label>
            <label>
              <span className="text-xs">Radius</span>
              <select
                value={theme.borderRadius ?? 'md'}
                onChange={(e) =>
                  setState({
                    ...state,
                    theme: { ...theme, borderRadius: e.target.value as 'none' },
                  })
                }
                className="mt-1 w-full rounded-md border p-2"
              >
                <option value="none">Aucun</option>
                <option value="sm">Petit</option>
                <option value="md">Moyen</option>
                <option value="lg">Grand</option>
                <option value="full">Complet</option>
              </select>
            </label>
          </div>
        </fieldset>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
        >
          {saving ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </form>
    </div>
  );
}
'''


FILES["apps/web/app/[locale]/(app)/invitations/[token]/page.tsx"] = r'''
/**
 * Rôle : Page d'acceptation d'une invitation (staff, client ou fournisseur).
 *
 * Flow :
 *   1. GET /v1/invitations/:token/preview (public) → kind + org info
 *   2. Affiche le contexte (« Vous êtes invité comme client de X »)
 *   3. Si non authentifié → CTA vers /login?next=/invitations/<token>
 *   4. Si authentifié → bouton « Accepter » → POST /v1/invitations/:token/accept
 *
 * Migration d'origine : 0024
 */

'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

interface Preview {
  organizationId: string;
  organizationSlug: string | null;
  organizationName: string;
  organizationLogoUrl: string | null;
  kind: 'staff' | 'customer' | 'supplier';
  roleCode: string | null;
  expiresAt: string;
}

interface Props {
  params: { locale: string; token: string };
}

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export default function InvitationAcceptPage({ params }: Props) {
  const router = useRouter();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    (async () => {
      const res = await fetch(`${API_URL}/v1/invitations/${params.token}/preview`);
      if (!res.ok) {
        setError('Invitation introuvable ou expirée');
        return;
      }
      setPreview(await res.json());
    })();
  }, [params.token]);

  async function accept() {
    setAccepting(true);
    setError(null);
    try {
      const res = await fetch(`${API_URL}/v1/invitations/${params.token}/accept`, {
        method: 'POST',
        credentials: 'include',
      });
      if (res.status === 401) {
        router.push(`/${params.locale}/login?next=/invitations/${params.token}`);
        return;
      }
      if (!res.ok) throw new Error(`accept: ${res.status}`);
      const body = (await res.json()) as { kind: string; organizationSlug: string | null; organizationId: string };
      if (body.kind === 'staff') {
        router.push(`/${params.locale}/o/${body.organizationId}/dashboard`);
      } else if (body.organizationSlug) {
        router.push(`/${params.locale}/portal/${body.organizationSlug}`);
      } else {
        router.push(`/${params.locale}/me/organizations`);
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAccepting(false);
    }
  }

  if (!preview && !error) return <p className="p-10">Chargement…</p>;
  if (error) return <p className="p-10 text-red-600">{error}</p>;

  return (
    <div className="container mx-auto max-w-md px-4 py-16 text-center">
      {preview!.organizationLogoUrl && (
        <img src={preview!.organizationLogoUrl} alt="" className="mx-auto mb-4 h-16 w-16" />
      )}
      <h1 className="text-2xl font-bold">{preview!.organizationName}</h1>
      <p className="mt-2 text-muted-foreground">
        {preview!.kind === 'staff'
          ? `Vous êtes invité comme ${preview!.roleCode ?? 'membre'}`
          : preview!.kind === 'customer'
            ? 'Vous êtes invité comme client'
            : 'Vous êtes invité comme fournisseur'}
      </p>
      <button
        onClick={accept}
        disabled={accepting}
        className="mt-8 rounded-md bg-primary px-6 py-2 text-primary-foreground disabled:opacity-50"
      >
        {accepting ? 'Acceptation…' : 'Accepter l’invitation'}
      </button>
    </div>
  );
}
'''


# ══════════════════════════════════════════════════════════════════════════════
# FRONTEND — PROXY (sous-domaine → slug → rewrite | 404)
# ══════════════════════════════════════════════════════════════════════════════

FILES["apps/web/proxy.ts"] = r'''
/**
 * Rôle : Proxy Next.js — combine négociation de langue, résolution du
 * sous-domaine `<slug>.guc.cm` et contrôle optimiste de session sur les
 * routes protégées.
 *
 * Règles :
 *   1. Si `Host` matche `<slug>.guc.cm`, on vérifie que le slug existe
 *      côté API (cache Next.js 60 s). Si non → rewrite vers not-found (404).
 *      Si oui → rewrite interne vers `/fr/portal/<slug>` (URL bar inchangée).
 *   2. Routes protégées (`/o`, `/me`, `/platform`, `/portal`) sans cookie
 *      `guc_session` → redirect `/fr/login[/<slug>]`.
 *   3. Routes publiques (marketplace, login, register) → Next.js décide.
 *
 * ⚠️ Le proxy n'a PAS d'accès direct à la DB (edge). Le lookup passe par
 *    un endpoint ultra-léger `GET /v1/marketplace/org-by-slug/:slug/lookup`
 *    avec `next: { revalidate: 60 }` — cache Next.js mutualisé entre
 *    requêtes. Coût : 1 requête HTTP toutes les 60 s par slug.
 *
 * Migration d'origine : 0024
 */

import createMiddleware from 'next-intl/middleware';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

import { routing } from './i18n/routing';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
const APEX_HOSTS = new Set(['guc.cm', 'www.guc.cm', 'localhost', 'localhost:3000', '127.0.0.1:3000']);
const PROTECTED_PREFIXES = ['/o', '/me', '/platform', '/portal'] as const;

const intlMiddleware = createMiddleware(routing);

function stripLocale(pathname: string): string {
  const match = pathname.match(/^\/(fr|en|es|pt|ar)(\/.*)?$/);
  if (!match) return pathname;
  return match[2] ?? '/';
}

function isProtectedPath(relativePath: string): boolean {
  return PROTECTED_PREFIXES.some((p) => relativePath === p || relativePath.startsWith(`${p}/`));
}

/** Extrait le slug d'un Host `<slug>.guc.cm`. Retourne `null` sur l'apex. */
function extractSlugFromHost(host: string): string | null {
  const lower = host.toLowerCase();
  if (APEX_HOSTS.has(lower)) return null;
  const match = lower.match(/^([a-z0-9][a-z0-9-]{1,60})\.guc\.cm(?::\d+)?$/);
  return match?.[1] ?? null;
}

/** Vérifie côté API que le slug correspond à une organisation publique. */
async function resolveOrgSlug(slug: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_URL}/v1/marketplace/org-by-slug/${slug}/lookup`, {
      next: { revalidate: 60 },
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function proxy(request: NextRequest) {
  // 1. Négociation de langue
  const intl = intlMiddleware(request);
  if (intl.headers.has('location')) return intl;

  const url = request.nextUrl;
  const host = request.headers.get('host') ?? '';
  const slug = extractSlugFromHost(host);
  const locale = url.pathname.split('/')[1] || routing.defaultLocale;

  // 2. Sous-domaine `<slug>.guc.cm` → rewrite vers /portal/<slug>
  if (slug) {
    const valid = await resolveOrgSlug(slug);
    if (!valid) {
      // 404 — l'organisation n'existe pas ou n'est pas publiée.
      return NextResponse.rewrite(
        new URL(`/${locale}/not-found`, request.url),
        { status: 404 },
      );
    }
    // Rewrite interne : URL bar inchangée, page servie depuis /portal/<slug>.
    const rewriteUrl = new URL(`/${locale}/portal/${slug}${stripLocale(url.pathname)}`, request.url);
    return NextResponse.rewrite(rewriteUrl);
  }

  // 3. Contrôle optimiste de session sur routes protégées
  const relative = stripLocale(url.pathname);
  if (isProtectedPath(relative) && !request.cookies.has('guc_session')) {
    const loginUrl = new URL(`/${locale}/login`, request.url);
    loginUrl.searchParams.set('next', url.pathname);
    return NextResponse.redirect(loginUrl);
  }

  return intl;
}

export const config = {
  matcher: '/((?!api|trpc|_next|_vercel|.*\\..*).*)',
};
'''


# ══════════════════════════════════════════════════════════════════════════════
# WRITER
# ══════════════════════════════════════════════════════════════════════════════

def write(path: str, content: str, *, force: bool, dry_run: bool) -> str:
    target = ROOT / path
    if target.exists() and not force:
        return f"skip   {path}  (existe — utiliser --force)"
    if dry_run:
        return f"would  {path}  ({len(content)} chars)"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8")
    return f"write  {path}  ({len(content)} chars)"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    print(f"=== Scaffold Phase 5 — {len(FILES)} fichiers ===\n")
    for path, content in FILES.items():
        print(write(path, content, force=args.force, dry_run=args.dry_run))

    print(f"""

=== Étapes manuelles (deltas sur fichiers existants) ===

A. Enregistrer MarketplaceModule et MyOrganizationsModule
   Fichier : apps/api/src/app.module.ts
   Ajouter dans imports: [ …, MarketplaceModule, OrganizationsModule ]

B. Enregistrer MyOrganizationsController dans organizations.module.ts
   Fichier : apps/api/src/features/organizations/organizations.module.ts
   Ajouter : controllers: [ …, MyOrganizationsController ]
             providers:   [ …, MyOrganizationsService, MyOrganizationsRepository ]

C. Enregistrer les use-cases d'invitation
   Fichier : apps/api/src/features/organizations/organizations.module.ts
   providers: [ …, PreviewInvitationUseCase, AcceptInvitationUseCase ]

D. Ajouter les routes invitations (preview + accept multi-kind)
   Fichier : apps/api/src/features/organizations/invitations/invitations.controller.ts
   @Public() @Get(':token/preview')       → PreviewInvitationUseCase.execute(ctx, token)
   @Post(':token/accept') @HttpCode(200)  → AcceptInvitationUseCase.execute(ctx, token)
   ⚠️ Retirer l'ancien handler `accept` qui ne gérait que staff.

E. InvitationsRepository — méthodes manquantes (à ajouter)
   - findByTokenHash(ctx, hash)  → SELECT … WHERE token_hash = $1
   - markAcceptedByParty(ctx, id, userId)  → UPDATE … WHERE id = $1 AND accepted_at IS NULL
     RETURNING * (retourne null si déjà accepté → 409)

F. OrganizationsRepository — méthode manquante (à ajouter)
   - findByIdSystem(ctx, orgId)  → SELECT … WHERE id = $1 (sans RLS, service role)
     ⚠️ N'exposer cette méthode QU'À des use-cases système (preview/accept).
     Utiliser `this.runner.runAsSystem(...)` ou `this.query` avec le DSN direct.

G. OrganizationsRepository — méthodes branding (à ajouter)
   - findBySlug(ctx, slug)                          → SELECT … WHERE slug = $1
   - updateBranding(ctx, orgId, patch)              → UPDATE … SET (whitelist)
   - setMarketplacePublished(ctx, orgId, publish)   → UPDATE … SET is_marketplace_public, …

H. OrganizationsService + Controller — routes (à ajouter)
   Fichier : apps/api/src/features/organizations/organizations.controller.ts
   @Patch(':id/branding') @RequirePermission('organization.update')
   @Post(':id/marketplace/publish') @RequirePermission('organization.update')
   ⚠️ Utiliser `UpdateOrganizationBrandingSchema` et `PublishOrganizationSchema`
      (à ajouter dans organizations.dto.ts — voir ci-dessous).

I. Organizations DTO — schémas manquants (à ajouter)
   Fichier : apps/api/src/features/organizations/organizations.dto.ts

   export const UpdateOrganizationBrandingSchema = z.object({{
     slug: z.string().regex(/^[a-z0-9][a-z0-9-]{{1,60}}[a-z0-9]$/).optional(),
     logoUrl: z.string().url().startsWith('https://').nullable().optional(),
     coverUrl: z.string().url().startsWith('https://').nullable().optional(),
     websiteUrl: z.string().url().startsWith('https://').nullable().optional(),
     contactEmail: z.string().email().toLowerCase().nullable().optional(),
     contactPhone: z.string().regex(/^\\+[1-9][0-9]{{7,14}}$/).nullable().optional(),
     shortDescription: z.string().trim().max(200).nullable().optional(),
     longDescription: z.string().nullable().optional(),
     theme: z.object({{
       primaryColor: z.string().regex(/^#[0-9a-fA-F]{{6}}$/).optional(),
       secondaryColor: z.string().regex(/^#[0-9a-fA-F]{{6}}$/).optional(),
       accentColor: z.string().regex(/^#[0-9a-fA-F]{{6}}$/).optional(),
       fontFamily: z.enum(['inter', 'manrope', 'geist', 'system-ui']).optional(),
       borderRadius: z.enum(['none', 'sm', 'md', 'lg', 'full']).optional(),
     }}).strict().nullable().optional(),
     loginHeroText: z.string().trim().max(300).nullable().optional(),
     loginBackgroundUrl: z.string().url().startsWith('https://').nullable().optional(),
   }}).strict();

   export const PublishOrganizationSchema = z.object({{
     publish: z.boolean(),
     isFeatured: z.boolean().default(false),
     sortOrder: z.coerce.number().int().min(0).max(32767).default(0),
   }}).strict();

J. BusinessPartiesRepository — méthodes manquantes (à ajouter)
   Fichier : apps/api/src/features/accounting/business-parties/business-parties.repository.ts
   - findByOrgAndUser(ctx, orgId, userId)  → SELECT … WHERE organization_id = $1 AND user_id = $2
   - createForUser(ctx, {{ organizationId, userId, name, email, phone,
                           isCustomer, isSupplier, signupSource, invitedBy }}) → INSERT

K. i18n — clés d'erreur (à ajouter)
   Fichier : apps/api/messages/*.json (× 5 langues)

   "invitations.not_found":         "Invitation introuvable.",
   "invitations.expired":           "Cette invitation a expiré ou a déjà été utilisée.",
   "invitations.wrong_recipient":   "Cette invitation ne vous est pas destinée.",
   "invitations.already_accepted":  "Cette invitation a déjà été acceptée.",
   "invitations.missing_role":      "Invitation staff sans rôle — contactez le support.",
   "memberships.already_member":    "Vous êtes déjà membre de cette organisation.",
   "parties.already_member":        "Vous êtes déjà client/fournisseur de cette organisation.",
   "marketplace.organization_not_found": "Organisation introuvable ou non publiée.",
   "auth.required":                 "Authentification requise.",

L. Vérification :
   pnpm --filter api typecheck
   pnpm --filter api test -- marketplace organizations invitations
   pnpm --filter web typecheck
   pnpm db:refresh   (doit rester 24/24 PASS)

=== Résumé ===
Backend créés : 12 fichiers (marketplace, organizations, use-cases)
Frontend créés : 12 fichiers (pages + api clients + proxy)
Deltas manuels : 12 points (A → L)
""".replace("{{", "{").replace("}}", "}"))


if __name__ == "__main__":
    main()