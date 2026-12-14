import { z } from 'zod';

export const CreateDeclarationCasesSchema = z.object({
  reference: z
    .string()
    .trim()
    .regex(/^[A-Z]{2,5}-[0-9]{4}-[0-9]{3,6}$/),
  obligation_id: z.string().uuid(),
  calculation_id: z.string().uuid().optional().nullable(),
  fiscal_year_id: z.string().uuid().optional().nullable(),
  is_sandbox: z.boolean().optional().default(false),
});

export const UpdateDeclarationCasesSchema = z.object({
  reference: z
    .string()
    .trim()
    .regex(/^[A-Z]{2,5}-[0-9]{4}-[0-9]{3,6}$/)
    .optional(),
  calculation_id: z.string().uuid().nullable().optional(),
  fiscal_year_id: z.string().uuid().nullable().optional(),
  is_sandbox: z.boolean().optional(),
});

export const AmendDeclarationSchema = z.object({
  reference: z
    .string()
    .trim()
    .regex(/^[A-Z]{2,5}-[0-9]{4}-[0-9]{3,6}$/),
  amendment_reason: z.string().trim().min(3).max(2000),
  fiscal_year_id: z.string().uuid().optional().nullable(),
});

export const ListDeclarationCasesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).optional().default(50),
  cursor: z.string().optional(),
  status: z
    .enum([
      'draft',
      'prepared',
      'awaiting_review',
      'ready',
      'submitting',
      'submitted',
      'accepted',
      'rejected',
      'error',
      'cancelled',
    ])
    .optional(),
});

export type CreateDeclarationCasesDto = z.infer<
  typeof CreateDeclarationCasesSchema
>;
export type UpdateDeclarationCasesDto = z.infer<
  typeof UpdateDeclarationCasesSchema
>;
export type AmendDeclarationDto = z.infer<typeof AmendDeclarationSchema>;
export type ListDeclarationCasesQuery = z.infer<
  typeof ListDeclarationCasesQuerySchema
>;
