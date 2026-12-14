\set ON_ERROR_STOP on
BEGIN;
\o /dev/null
\ir _helpers.sql
\ir _fixtures.sql

SELECT pg_temp.expect_ok('valid category posting configuration', $q$
  UPDATE accounting_categories
     SET default_account_number = '4110',
         account_class = 4,
         description = 'Ventes aux clients.',
         counterparty_account_number = '7010',
         ledger_kind = 'income'
   WHERE id = '00000000-0000-0000-0000-0000000000d1'
$q$);
SELECT pg_temp.expect_true('category posting configuration is persisted', (
  SELECT default_account_number = '4110'
     AND account_class = 4
     AND description = 'Ventes aux clients.'
     AND counterparty_account_number = '7010'
     AND ledger_kind = 'income'
    FROM accounting_categories
   WHERE id = '00000000-0000-0000-0000-0000000000d1'
));
SELECT pg_temp.expect_error('default account format is constrained', $q$
  UPDATE accounting_categories
     SET default_account_number = '0910', account_class = 0
   WHERE id = '00000000-0000-0000-0000-0000000000d1'
$q$, '23514');
SELECT pg_temp.expect_error('default account number must match its class', $q$
  UPDATE accounting_categories
     SET default_account_number = '4110', account_class = 5
   WHERE id = '00000000-0000-0000-0000-0000000000d1'
$q$, '23514');
SELECT pg_temp.expect_error('default account number and class are paired', $q$
  UPDATE accounting_categories
     SET default_account_number = NULL, account_class = 4
   WHERE id = '00000000-0000-0000-0000-0000000000d1'
$q$, '23514');
SELECT pg_temp.expect_error('counterparty account format is constrained', $q$
  UPDATE accounting_categories
     SET counterparty_account_number = '0910'
   WHERE id = '00000000-0000-0000-0000-0000000000d1'
$q$, '23514');
SELECT pg_temp.expect_ok('nullable posting fields can be cleared', $q$
  UPDATE accounting_categories
     SET default_account_number = NULL,
         account_class = NULL,
         description = NULL,
         counterparty_account_number = NULL,
         ledger_kind = NULL
   WHERE id = '00000000-0000-0000-0000-0000000000d1'
$q$);

ROLLBACK;
