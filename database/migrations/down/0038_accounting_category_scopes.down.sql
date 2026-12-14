SET LOCAL search_path = public, extensions;

DROP POLICY IF EXISTS accounting_categories_platform_manage ON accounting_categories;
DROP POLICY IF EXISTS accounting_categories_system_read ON accounting_categories;

DROP TRIGGER IF EXISTS accounting_categories_system_delete_guard ON accounting_categories;
DROP FUNCTION IF EXISTS accounting_system_category_delete_guard();
DROP TRIGGER IF EXISTS accounting_categories_identity_guard ON accounting_categories;
DROP FUNCTION IF EXISTS accounting_category_identity_guard();
DROP TRIGGER IF EXISTS accounting_category_accounts_scope_guard ON accounting_category_accounts;
DROP FUNCTION IF EXISTS accounting_category_account_scope_guard();
DROP TRIGGER IF EXISTS accounting_entries_category_scope_guard ON accounting_entries;
DROP FUNCTION IF EXISTS accounting_entry_category_scope_guard();

-- Referenced global categories cannot be removed by this rollback because the
-- foreign keys below intentionally reject destructive loss of ledger history.
DELETE FROM accounting_categories WHERE is_system;

ALTER TABLE accounting_category_accounts
  DROP CONSTRAINT accounting_category_accounts_category_id_fkey,
  DROP CONSTRAINT accounting_category_accounts_pkey,
  ADD CONSTRAINT accounting_category_accounts_pkey PRIMARY KEY (category_id),
  ADD CONSTRAINT accounting_category_accounts_category_id_organization_id_fkey
    FOREIGN KEY (category_id, organization_id)
    REFERENCES accounting_categories (id, organization_id);

ALTER TABLE accounting_entries
  DROP CONSTRAINT accounting_entries_category_id_fkey,
  ADD CONSTRAINT accounting_entries_category_id_organization_id_fkey
    FOREIGN KEY (category_id, organization_id)
    REFERENCES accounting_categories (id, organization_id);

DROP INDEX IF EXISTS accounting_categories_system_kind_code_key;

ALTER TABLE accounting_categories
  DROP CONSTRAINT accounting_categories_scope_check,
  DROP COLUMN is_system,
  ALTER COLUMN organization_id SET NOT NULL;
