CREATE TABLE IF NOT EXISTS crm.client_identities (
    keycloak_sub text PRIMARY KEY,
    client_id text NOT NULL
);

CREATE SCHEMA IF NOT EXISTS reporting;

CREATE TABLE IF NOT EXISTS reporting.published_days (
    report_day date PRIMARY KEY,
    revision uuid NOT NULL DEFAULT gen_random_uuid()
);

GRANT USAGE ON SCHEMA reporting TO reports_reader;
GRANT SELECT ON reporting.published_days TO reports_reader;

CREATE OR REPLACE VIEW telemetry.report_readings AS
SELECT reading_id, prosthesis_id, (recorded_at AT TIME ZONE 'UTC')::date AS reading_day,
       (extract(epoch FROM recorded_at) * 1000000)::bigint AS recorded_us
FROM telemetry.readings;

CREATE INDEX IF NOT EXISTS readings_utc_day ON telemetry.readings
    (((recorded_at AT TIME ZONE 'UTC')::date));

CREATE INDEX IF NOT EXISTS prostheses_client_lookup ON crm.prostheses (client_id, prosthesis_id);

GRANT SELECT ON crm.client_identities, telemetry.report_readings TO reports_reader;
