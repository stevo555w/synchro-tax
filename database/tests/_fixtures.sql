INSERT INTO users (id, full_name, email, email_verified_at, status) VALUES
  ('00000000-0000-0000-0000-0000000000a1', 'Owner One', 'owner@a.test', now(), 'active'),
  ('00000000-0000-0000-0000-0000000000a2', 'Accountant Two', 'acct@a.test', now(), 'active'),
  ('00000000-0000-0000-0000-0000000000a3', 'Preparer Three', 'prep@a.test', now(), 'active'),
  ('00000000-0000-0000-0000-0000000000b1', 'Owner Bee', 'owner@b.test', now(), 'active'),
  ('00000000-0000-0000-0000-0000000000c1', 'Rule Validator', 'validator@guc.test', now(), 'active'),
  ('00000000-0000-0000-0000-0000000000c2', 'Rule Author', 'author@guc.test', now(), 'active');

INSERT INTO organizations (id, kind, legal_name, country_code, created_by) VALUES
  ('00000000-0000-0000-0000-00000000000a', 'legal_entity', 'Org A', 'CM', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-00000000000b', 'legal_entity', 'Org B', 'CM', '00000000-0000-0000-0000-0000000000b1'),
  ('00000000-0000-0000-0000-00000000000c', 'legal_entity', 'Org C', 'GA', '00000000-0000-0000-0000-0000000000c1');

INSERT INTO organization_authorities (organization_id, authority_id, is_primary)
SELECT organization_id, authority.id, true
  FROM (VALUES
    ('00000000-0000-0000-0000-00000000000a'::uuid, 'cm_dgi'),
    ('00000000-0000-0000-0000-00000000000b'::uuid, 'cm_dgi'),
    ('00000000-0000-0000-0000-00000000000c'::uuid, 'ga_dgi')
  ) AS assignments(organization_id, authority_code)
  JOIN tax_authorities authority ON authority.code = assignments.authority_code;

INSERT INTO organization_memberships (id, organization_id, user_id) VALUES
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2'),
  ('00000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3'),
  ('00000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b1');

INSERT INTO access_grants (membership_id, role_id, granted_by)
SELECT m.id, r.id, '00000000-0000-0000-0000-0000000000a1'
FROM (VALUES ('00000000-0000-0000-0000-0000000000e1'::uuid, 'org_owner'), ('00000000-0000-0000-0000-0000000000e2'::uuid, 'accountant'),
             ('00000000-0000-0000-0000-0000000000e3'::uuid, 'preparer'), ('00000000-0000-0000-0000-0000000000e4'::uuid, 'org_owner')) AS v(mid, rcode)
JOIN organization_memberships m ON m.id = v.mid
JOIN roles r ON r.code = v.rcode AND r.organization_id IS NULL;

INSERT INTO accounting_categories (id, organization_id, kind, code, label) VALUES
  ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000a', 'income', 'sales', 'Ventes'),
  ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-00000000000a', 'expense', 'rent', 'Loyer'),
  ('00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-00000000000b', 'income', 'sales', 'Ventes B');

INSERT INTO business_parties (id, organization_id, name, is_customer, is_supplier) VALUES
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000000a', 'Client A', true, false),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-00000000000a', 'Fournisseur A', false, true),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-00000000000b', 'Client B', true, false);
