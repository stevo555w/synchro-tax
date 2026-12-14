-- Removes the durable verification-code outbox introduced by migration 0026.
-- Existing challenges remain intact; their pending asynchronous deliveries
-- are discarded when this table is dropped.
DROP TABLE IF EXISTS auth_verification_deliveries;
