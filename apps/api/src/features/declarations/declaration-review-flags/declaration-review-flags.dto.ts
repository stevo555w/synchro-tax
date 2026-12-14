import { z } from 'zod';

export const ListDeclarationReviewFlagsQuerySchema = z.object({
  caseId: z.string().uuid().optional(),
  openOnly: z.enum(['true', 'false']).optional().default('true'),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export const ResolveDeclarationReviewFlagSchema = z
  .object({
    note: z.string().trim().min(1).max(2000).optional(),
    declaration_id: z.string().uuid().optional(),
  })
  .refine(
    (input) => input.note || input.declaration_id,
    'A note or amendment declaration is required',
  );

export type ListDeclarationReviewFlagsQuery = z.infer<
  typeof ListDeclarationReviewFlagsQuerySchema
>;
export type ResolveDeclarationReviewFlagDto = z.infer<
  typeof ResolveDeclarationReviewFlagSchema
>;
