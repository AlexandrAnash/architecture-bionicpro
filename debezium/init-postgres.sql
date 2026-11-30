\set ON_ERROR_STOP on
\set replication_password `printenv CRM_REPLICATOR_PASSWORD`

BEGIN;

SELECT length(:'replication_password') > 0 AS has_replication_password
\gset
\if :has_replication_password
\else
DO $$ BEGIN RAISE EXCEPTION 'Set CRM_REPLICATOR_PASSWORD'; END $$;
\endif

SELECT 'CREATE ROLE crm_replicator'
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'crm_replicator')
\gexec

ALTER ROLE crm_replicator WITH LOGIN REPLICATION PASSWORD :'replication_password';
\unset replication_password

GRANT CONNECT ON DATABASE reports TO crm_replicator;
GRANT USAGE ON SCHEMA crm TO crm_replicator;
GRANT SELECT ON crm.prostheses TO crm_replicator;

SELECT 'CREATE PUBLICATION crm_cdc FOR TABLE crm.prostheses'
WHERE NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'crm_cdc')
\gexec

ALTER PUBLICATION crm_cdc SET TABLE crm.prostheses;

COMMIT;
