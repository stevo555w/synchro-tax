/**
 * Rôle : contexte tenant strict requis par les repositories Treasury.
 *
 * Le contexte de requête accepte une organisation active nulle avant ou
 * pendant la validation des guards. Les opérations Treasury, elles, ne
 * démarrent qu'avec un identifiant d'organisation confirmé; ce module porte
 * le type strict et le garde-fou de conversion entre ces deux états.
 *
 * Dépendances : `TenantContext` fourni par `TenantContextRunner` et
 * `ForbiddenException` de NestJS.
 * Ressources DB touchées : aucune.
 */
import { ForbiddenException } from '@nestjs/common';

import type { TenantContext } from '../../database/tenant-context';

/**
 * Contexte Treasury strict d'une organisation active.
 *
 * Il étend le contexte tenant commun avec un `organizationId` non nullable.
 * Les controllers et use-cases le construisent avec
 * `requireTreasuryContext` avant d'appeler les repositories. L'identifiant
 * provient du contexte authentifié et n'est jamais fourni par le client dans
 * l'URL ou le corps.
 */
export interface TreasuryContext extends TenantContext {
  /**
   * UUID de l'organisation active sélectionnée dans la session.
   *
   * Cette propriété est obligatoire pour appliquer le filtrage tenant et les
   * politiques de sécurité au niveau de la base.
   */
  organizationId: string;
}

/**
 * Valide la présence de l'organisation active et construit le contexte
 * Treasury non nullable.
 *
 * À appeler à la frontière entre le contexte HTTP (où l'organisation est
 * nullable) et les services/repositories Treasury. La fonction ne sélectionne
 * ni ne devine un tenant et ne consulte pas la base.
 *
 * @param ctx Contexte tenant enrichi par les guards; son organisation doit
 *   être déjà sélectionnée et validée.
 * @returns Le contexte tenant limité aux identifiants nécessaires à Treasury,
 *   avec `organizationId` garanti non nul.
 * @throws ForbiddenException si aucune organisation active n'est sélectionnée.
 */
export function requireTreasuryContext(
  ctx: TenantContext & { organizationId: string | null },
): TreasuryContext {
  if (ctx.organizationId === null) throw new ForbiddenException();
  return {
    userId: ctx.userId,
    organizationIds: ctx.organizationIds,
    organizationId: ctx.organizationId,
  };
}
