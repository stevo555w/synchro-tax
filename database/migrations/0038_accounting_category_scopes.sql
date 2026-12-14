-- Allow global system accounting categories alongside organization-owned ones.
SET LOCAL search_path = public, extensions;

ALTER TABLE accounting_categories
  ALTER COLUMN organization_id DROP NOT NULL,
  ADD COLUMN is_system boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT accounting_categories_scope_check CHECK (
    (is_system AND organization_id IS NULL)
    OR (NOT is_system AND organization_id IS NOT NULL)
  );

CREATE UNIQUE INDEX accounting_categories_system_kind_code_key
  ON accounting_categories (kind, code)
  WHERE is_system;

ALTER TABLE accounting_entries
  DROP CONSTRAINT accounting_entries_category_id_organization_id_fkey,
  ADD CONSTRAINT accounting_entries_category_id_fkey
    FOREIGN KEY (category_id) REFERENCES accounting_categories (id);

ALTER TABLE accounting_category_accounts
  DROP CONSTRAINT accounting_category_accounts_category_id_organization_id_fkey,
  DROP CONSTRAINT accounting_category_accounts_pkey,
  ALTER COLUMN category_id SET NOT NULL,
  ADD CONSTRAINT accounting_category_accounts_pkey
    PRIMARY KEY (category_id, organization_id),
  ADD CONSTRAINT accounting_category_accounts_category_id_fkey
    FOREIGN KEY (category_id) REFERENCES accounting_categories (id);

CREATE FUNCTION accounting_entry_category_scope_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
SET row_security = off
AS $$
DECLARE
  v_category_organization_id uuid;
  v_category_is_system boolean;
  v_category_kind entry_kind;
BEGIN
  SELECT organization_id, is_system, kind
    INTO v_category_organization_id, v_category_is_system, v_category_kind
    FROM public.accounting_categories
   WHERE id = NEW.category_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF NOT v_category_is_system
     AND v_category_organization_id IS DISTINCT FROM NEW.organization_id THEN
    RAISE EXCEPTION 'category % does not belong to organization %',
      NEW.category_id, NEW.organization_id
      USING ERRCODE = '23514';
  END IF;

  IF v_category_kind <> NEW.kind THEN
    RAISE EXCEPTION 'category % kind does not match entry kind',
      NEW.category_id
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION accounting_entry_category_scope_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION accounting_entry_category_scope_guard() TO guc_app;

CREATE TRIGGER accounting_entries_category_scope_guard
  BEFORE INSERT OR UPDATE OF category_id, organization_id, kind
  ON accounting_entries
  FOR EACH ROW
  EXECUTE FUNCTION accounting_entry_category_scope_guard();

CREATE FUNCTION accounting_category_account_scope_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
SET row_security = off
AS $$
DECLARE
  v_category_organization_id uuid;
  v_category_is_system boolean;
BEGIN
  SELECT organization_id, is_system
    INTO v_category_organization_id, v_category_is_system
    FROM public.accounting_categories
   WHERE id = NEW.category_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF NOT v_category_is_system
     AND v_category_organization_id IS DISTINCT FROM NEW.organization_id THEN
    RAISE EXCEPTION 'category % does not belong to organization %',
      NEW.category_id, NEW.organization_id
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION accounting_category_account_scope_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION accounting_category_account_scope_guard() TO guc_app;

CREATE TRIGGER accounting_category_accounts_scope_guard
  BEFORE INSERT OR UPDATE OF category_id, organization_id
  ON accounting_category_accounts
  FOR EACH ROW
  EXECUTE FUNCTION accounting_category_account_scope_guard();

CREATE FUNCTION accounting_category_identity_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.organization_id IS DISTINCT FROM OLD.organization_id
     OR NEW.is_system IS DISTINCT FROM OLD.is_system
     OR NEW.kind IS DISTINCT FROM OLD.kind
     OR NEW.code IS DISTINCT FROM OLD.code THEN
    RAISE EXCEPTION 'accounting category scope and identity are immutable'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER accounting_categories_identity_guard
  BEFORE UPDATE ON accounting_categories
  FOR EACH ROW
  EXECUTE FUNCTION accounting_category_identity_guard();

CREATE FUNCTION accounting_system_category_delete_guard()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF OLD.is_system THEN
    RAISE EXCEPTION 'system accounting categories cannot be deleted'
      USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$$;

CREATE TRIGGER accounting_categories_system_delete_guard
  BEFORE DELETE ON accounting_categories
  FOR EACH ROW
  EXECUTE FUNCTION accounting_system_category_delete_guard();

CREATE POLICY accounting_categories_system_read
  ON accounting_categories
  FOR SELECT
  TO guc_app
  USING (is_system);

CREATE POLICY accounting_categories_platform_manage
  ON accounting_categories
  FOR ALL
  TO guc_app
  USING (app_has_platform_permission('platform.manage_references'))
  WITH CHECK (app_has_platform_permission('platform.manage_references'));

COMMENT ON TABLE accounting_categories IS
  'Catégories comptables système (is_system=true, sans organisation) et catégories propres à une organisation.';
COMMENT ON COLUMN accounting_categories.organization_id IS
  'Organisation propriétaire; NULL pour une catégorie système partagée.';
COMMENT ON COLUMN accounting_categories.is_system IS
  'Vrai pour une catégorie système partagée; faux pour une catégorie propre à une organisation.';
