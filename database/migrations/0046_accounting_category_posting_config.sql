-- Add account-posting defaults and metadata to accounting categories.
SET LOCAL search_path = public, extensions;

ALTER TABLE public.accounting_categories
  ADD COLUMN default_account_number text,
  ADD COLUMN account_class smallint,
  ADD COLUMN description text,
  ADD COLUMN counterparty_account_number text,
  ADD COLUMN ledger_kind public.ledger_account_kind,
  ADD CONSTRAINT accounting_categories_default_account_number_check
    CHECK (
      default_account_number IS NULL
      OR default_account_number ~ '^[1-8][0-9]{1,9}$'
    ),
  ADD CONSTRAINT accounting_categories_account_class_check
    CHECK (account_class IS NULL OR account_class BETWEEN 1 AND 8),
  ADD CONSTRAINT accounting_categories_class_matches_account_check
    CHECK (
      (default_account_number IS NULL AND account_class IS NULL)
      OR (
        default_account_number IS NOT NULL
        AND account_class IS NOT NULL
        AND left(default_account_number, 1) = account_class::text
      )
    ),
  ADD CONSTRAINT accounting_categories_counterparty_account_check
    CHECK (
      counterparty_account_number IS NULL
      OR counterparty_account_number ~ '^[1-8][0-9]{1,9}$'
    );

COMMENT ON COLUMN public.accounting_categories.default_account_number IS
  'Numéro du compte d’imputation par défaut; doit commencer par la classe comptable associée.';
COMMENT ON COLUMN public.accounting_categories.account_class IS
  'Classe comptable de 1 à 8 du compte d’imputation par défaut.';
COMMENT ON COLUMN public.accounting_categories.description IS
  'Description métier facultative de la catégorie comptable.';
COMMENT ON COLUMN public.accounting_categories.counterparty_account_number IS
  'Numéro facultatif du compte de contrepartie associé à la catégorie.';
COMMENT ON COLUMN public.accounting_categories.ledger_kind IS
  'Type facultatif du compte du grand livre associé à la catégorie.';
