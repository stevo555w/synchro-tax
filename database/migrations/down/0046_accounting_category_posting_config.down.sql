SET LOCAL search_path = public, extensions;

ALTER TABLE public.accounting_categories
  DROP CONSTRAINT IF EXISTS accounting_categories_counterparty_account_check,
  DROP CONSTRAINT IF EXISTS accounting_categories_class_matches_account_check,
  DROP CONSTRAINT IF EXISTS accounting_categories_account_class_check,
  DROP CONSTRAINT IF EXISTS accounting_categories_default_account_number_check;

ALTER TABLE public.accounting_categories
  DROP COLUMN IF EXISTS ledger_kind CASCADE,
  DROP COLUMN IF EXISTS counterparty_account_number CASCADE,
  DROP COLUMN IF EXISTS description CASCADE,
  DROP COLUMN IF EXISTS account_class CASCADE,
  DROP COLUMN IF EXISTS default_account_number CASCADE;
