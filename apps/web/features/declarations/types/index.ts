export type DeclarationStatus =
  | 'draft'
  | 'prepared'
  | 'awaiting_review'
  | 'ready'
  | 'submitting'
  | 'submitted'
  | 'accepted'
  | 'rejected'
  | 'error'
  | 'cancelled';

export interface DeclarationCase {
  id: string;
  organization_id: string;
  reference: string;
  obligation_id: string;
  calculation_id: string | null;
  status: DeclarationStatus;
  is_sandbox: boolean;
  review_required: boolean;
  prepared_by: string | null;
  prepared_at: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  submission_mode: 'integration' | 'manual' | null;
  submitted_by: string | null;
  submitted_at: string | null;
  external_reference: string | null;
  external_confirmed_at: string | null;
  confirmation_source: 'integration' | 'manual_proof' | null;
  rejection_reason: string | null;
  error_detail: string | null;
  kind: 'original' | 'amending';
  amends_declaration_id: string | null;
  amendment_reason: string | null;
  tax_authority_id: string | null;
  fiscal_year_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface DeclarationEvent {
  id: string;
  declaration_case_id: string;
  event_type: string;
  from_status: DeclarationStatus | null;
  to_status: DeclarationStatus | null;
  actor_user_id: string | null;
  actor_system: string | null;
  external_reference: string | null;
  note: string | null;
  occurred_at: string;
}

export interface DeclarationReviewFlag {
  id: string;
  declaration_case_id: string;
  accounting_entry_id: string;
  reason: 'entry_corrected' | 'entry_cancelled';
  detected_at: string;
  resolved_at: string | null;
  resolved_by_declaration_id: string | null;
  note: string | null;
}

export type { CursorPage } from '@/lib/api/pagination';
