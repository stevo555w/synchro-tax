import { z } from 'zod';

export const ListDeclarationEventsQuerySchema = z.object({
  caseId: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
});

export type ListDeclarationEventsQuery = z.infer<
  typeof ListDeclarationEventsQuerySchema
>;
