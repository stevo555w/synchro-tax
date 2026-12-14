-- Retour arrière de 0018_commerce_payroll : généré par database/scripts/generate_down.py, ne pas modifier à la main.
SET LOCAL search_path = public, extensions;

DROP TRIGGER IF EXISTS payroll_lines_guard ON payroll_lines;
DROP TRIGGER IF EXISTS payroll_runs_guard ON payroll_runs;
DROP TRIGGER IF EXISTS payroll_runs_transition ON payroll_runs;
DROP TRIGGER IF EXISTS credit_note_applications_guard ON credit_note_applications;
DROP TRIGGER IF EXISTS customer_advances_guard ON customer_advances;
DROP TRIGGER IF EXISTS advance_applications_guard ON advance_applications;
DROP TRIGGER IF EXISTS credit_note_applications_append_only ON credit_note_applications;
DROP TRIGGER IF EXISTS advance_applications_append_only ON advance_applications;
DROP TRIGGER IF EXISTS catalog_item_images_sync ON catalog_item_images;
DROP TRIGGER IF EXISTS product_attribute_definitions_set_updated_at ON product_attribute_definitions;
DROP TRIGGER IF EXISTS catalog_items_set_updated_at ON catalog_items;
DROP TRIGGER IF EXISTS product_categories_set_updated_at ON product_categories;
DROP INDEX IF EXISTS tax_calculations_payroll_run_idx;
DROP INDEX IF EXISTS payroll_lines_employee_idx;
DROP INDEX IF EXISTS payroll_runs_period_key;
DROP INDEX IF EXISTS credit_note_applications_invoice_idx;
DROP INDEX IF EXISTS credit_note_applications_credit_note_idx;
DROP INDEX IF EXISTS advance_applications_invoice_idx;
DROP INDEX IF EXISTS advance_applications_advance_idx;
DROP INDEX IF EXISTS customer_advances_party_idx;
DROP INDEX IF EXISTS invoice_lines_catalog_item_idx;
DROP INDEX IF EXISTS catalog_items_tags_idx;
DROP INDEX IF EXISTS catalog_items_product_type_idx;
DROP INDEX IF EXISTS catalog_items_category_idx;
DROP INDEX IF EXISTS catalog_items_name_trgm_idx;
DROP INDEX IF EXISTS product_categories_parent_idx;
DROP INDEX IF EXISTS product_categories_org_idx;
DROP INDEX IF EXISTS product_types_scope_idx;
ALTER TABLE tax_calculations DROP CONSTRAINT IF EXISTS tax_calculations_payroll_run_fk;
ALTER TABLE invoice_lines DROP CONSTRAINT IF EXISTS invoice_lines_catalog_item_fk;
ALTER TABLE tax_calculations DROP COLUMN IF EXISTS payroll_run_id CASCADE;
ALTER TABLE invoice_lines DROP COLUMN IF EXISTS catalog_item_id CASCADE;
CREATE OR REPLACE VIEW v_invoice_balances AS
SELECT s.*,
  CASE
    WHEN s.status = 'draft' THEN 'draft'
    WHEN s.status = 'cancelled' THEN 'cancelled'
    WHEN s.balance <= 0 THEN 'paid'
    WHEN s.due_date IS NOT NULL AND s.due_date < CURRENT_DATE THEN 'overdue'
    WHEN s.paid_amount > 0 THEN 'partially_paid'
    WHEN s.sent_at IS NOT NULL THEN 'sent'
    ELSE 'issued'
  END AS display_status
FROM (
  SELECT i.id AS invoice_id, i.organization_id, i.number, i.status, i.party_id, i.issue_date, i.due_date, i.sent_at, i.currency, i.total,
    COALESCE(sum(p.applied_amount) FILTER (WHERE p.status = 'confirmed'), 0) AS paid_amount,
    COALESCE(sum(p.applied_amount) FILTER (WHERE p.status = 'pending_confirmation'), 0) AS pending_amount,
    i.total - COALESCE(sum(p.applied_amount) FILTER (WHERE p.status = 'confirmed'), 0) AS balance
  FROM invoices i
  LEFT JOIN invoice_payments p ON p.invoice_id = i.id
  WHERE i.doc_type = 'invoice'
  GROUP BY i.id
) s;

CREATE OR REPLACE FUNCTION invoice_settled_amount(p_invoice uuid, p_exclude uuid DEFAULT NULL) RETURNS numeric LANGUAGE sql STABLE AS $$
  SELECT COALESCE(sum(applied_amount), 0) FROM invoice_payments WHERE invoice_id = p_invoice AND status = 'confirmed' AND id IS DISTINCT FROM p_exclude;
$$;
DROP TABLE IF EXISTS payroll_lines CASCADE;
DROP TABLE IF EXISTS payroll_runs CASCADE;
DROP TABLE IF EXISTS employees CASCADE;
DROP TABLE IF EXISTS credit_note_applications CASCADE;
DROP TABLE IF EXISTS advance_applications CASCADE;
DROP TABLE IF EXISTS customer_advances CASCADE;
DROP TABLE IF EXISTS product_type_suggestions CASCADE;
DROP TABLE IF EXISTS catalog_item_attribute_values CASCADE;
DROP TABLE IF EXISTS catalog_item_images CASCADE;
DROP TABLE IF EXISTS product_attribute_definitions CASCADE;
DROP TABLE IF EXISTS catalog_items CASCADE;
DROP TABLE IF EXISTS product_categories CASCADE;
DROP TABLE IF EXISTS product_types CASCADE;
DROP FUNCTION IF EXISTS payroll_line_guard() CASCADE;
DROP FUNCTION IF EXISTS payroll_run_guard() CASCADE;
DROP FUNCTION IF EXISTS credit_note_application_guard() CASCADE;
DROP FUNCTION IF EXISTS customer_advance_guard() CASCADE;
DROP FUNCTION IF EXISTS advance_application_guard() CASCADE;
DROP FUNCTION IF EXISTS catalog_item_primary_image_sync() CASCADE;
