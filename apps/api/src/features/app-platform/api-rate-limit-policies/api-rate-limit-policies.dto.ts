/**
 * Rôle : Schémas Zod de `api_rate_limit_policies` : création, modification, liste, filtres. Les CHECK de la base restent la référence — le schéma refuse tôt les entrées invalides. Aligné sur l'OpenAPI généré.
 *
 * Dépend de :
 *   - apps/api/src/features/app-platform/api-rate-limit-policies/api-rate-limit-policies.repository.ts
 *
 * Ressources DB touchées : api_rate_limit_policies
 *
 * À implémenter :
 *   - export const CreateApiRateLimitPoliciesSchema: z.ZodObject<...>
 *   - export const UpdateApiRateLimitPoliciesSchema = CreateApiRateLimitPoliciesSchema.partial()
 *   - export const ListApiRateLimitPoliciesQuerySchema: z.ZodObject<{ limit?, cursor?, ...filtres }>
 *   - export type CreateApiRateLimitPoliciesDto = z.infer<typeof CreateApiRateLimitPoliciesSchema>
 *   - export type UpdateApiRateLimitPoliciesDto = z.infer<typeof UpdateApiRateLimitPoliciesSchema>
 *   - export type ListApiRateLimitPoliciesQuery = z.infer<typeof ListApiRateLimitPoliciesQuerySchema>
 *
 * À respecter :
 *   - Ne jamais autoriser l'écriture directe de id/organization_id/row_version.
 *   - Types PostgreSQL → Zod : NUMERIC → z.string().regex(/^-?\d+(\.\d+)?$/), timestamptz → z.iso.datetime(), daterange → { from: z.string(), to: z.string() }.
 *   - Exporter aussi les types Row depuis le Repository pour cohérence.
 *   - Les champs calculés (created_at, updated_at) sont retirés du Create/Update.
 *
 * Migrations d'origine : 0020_app_platform
 */
import { z } from 'zod';

/** Schéma Zod pour la création d'un ApiRateLimitPolicies. */
export const CreateApiRateLimitPoliciesSchema = z.object({
  // TODO: déclarer les champs obligatoires/optionnels
});

export const UpdateApiRateLimitPoliciesSchema =
  CreateApiRateLimitPoliciesSchema.partial();

/** Schéma Zod pour la liste paginée. */
export const ListApiRateLimitPoliciesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
});

export type CreateApiRateLimitPoliciesDto = z.infer<
  typeof CreateApiRateLimitPoliciesSchema
>;
export type UpdateApiRateLimitPoliciesDto = z.infer<
  typeof UpdateApiRateLimitPoliciesSchema
>;
export type ListApiRateLimitPoliciesQuery = z.infer<
  typeof ListApiRateLimitPoliciesQuerySchema
>;

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class CreateTaskDto {
  @ApiProperty({ example: 'Learn NestJS' })
  @IsString()
  @IsNotEmpty()
  title: string;

  @ApiPropertyOptional({ example: 'Build my first API' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  done?: boolean;
}
