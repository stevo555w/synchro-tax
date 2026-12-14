/**
 * Rôle : schémas Zod des cibles polymorphes autorisées pour un rattachement
 * documentaire et des paramètres de liste.
 *
 * Une cible parmi cinq est obligatoire : écriture comptable, facture,
 * dossier déclaratif, tentative de paiement ou profil de l'organisation.
 * La validation de forme est complétée par les clés étrangères composites
 * `(target_id, organization_id)` de PostgreSQL.
 *
 * Contraintes SQL :
 *   - `document_links_exactly_one_target` garantit une cible exacte;
 *   - index uniques partiels par document et cible préviennent les doublons;
 *   - `document_links_guard` refuse les documents supprimés/infectés.
 *
 * Dépend de : Zod.
 * Ressources DB touchées indirectement : `document_links`, `documents`.
 * Migration d'origine : `0008_payments_links`; garde `0010_guards_views`.
 *
 * @module features/documents/document-links/document-links.dto
 */

import { z } from 'zod';

/** Cibles polymorphes réellement prises en charge par le schéma SQL. */
export const DOCUMENT_LINK_TARGET_TYPES = [
  'accounting_entry',
  'invoice',
  'declaration_case',
  'payment_attempt',
  'organization_profile',
] as const;

/** Union discriminante des cinq formes de rattachement possibles. */
export const DocumentLinkTargetSchema = z.discriminatedUnion('targetType', [
  z
    .object({
      targetType: z.literal('accounting_entry'),
      targetId: z.string().uuid(),
    })
    .strict(),
  z
    .object({ targetType: z.literal('invoice'), targetId: z.string().uuid() })
    .strict(),
  z
    .object({
      targetType: z.literal('declaration_case'),
      targetId: z.string().uuid(),
    })
    .strict(),
  z
    .object({
      targetType: z.literal('payment_attempt'),
      targetId: z.string().uuid(),
    })
    .strict(),
  z.object({ targetType: z.literal('organization_profile') }).strict(),
]);

/** Cible complète validée pour créer, comparer ou supprimer un lien. */
export type DocumentLinkTarget = z.infer<typeof DocumentLinkTargetSchema>;

/** Body accepté pour l'opération de rattachement. */
export const CreateDocumentLinkSchema = DocumentLinkTargetSchema;

/** Type inféré pour la création d'un rattachement. */
export type CreateDocumentLinkDto = z.infer<typeof CreateDocumentLinkSchema>;

/** Query stricte d'une liste de rattachements d'une cible donnée. */
export const ListDocumentLinksQuerySchema = z
  .object({
    targetType: z.enum(DOCUMENT_LINK_TARGET_TYPES),
    targetId: z.string().uuid().optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    cursor: z.string().optional(),
  })
  .strict()
  .superRefine((query, context) => {
    const profileTarget = query.targetType === 'organization_profile';
    if (profileTarget && query.targetId !== undefined) {
      context.addIssue({
        code: 'custom',
        path: ['targetId'],
        message: 'Le profil de l’organisation ne prend pas de targetId.',
      });
    } else if (!profileTarget && query.targetId === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['targetId'],
        message: 'Cette cible exige un targetId UUID.',
      });
    }
  });

/** Query validée pour la liste de rattachements par cible. */
export type ListDocumentLinksQuery = z.infer<
  typeof ListDocumentLinksQuerySchema
>;
