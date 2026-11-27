CREATE TABLE IF NOT EXISTS crm.client_identities (
    keycloak_sub text PRIMARY KEY,
    client_id text NOT NULL
);

CREATE OR REPLACE VIEW telemetry.report_readings AS
SELECT reading_id, prosthesis_id, (recorded_at AT TIME ZONE 'UTC')::date AS reading_day,
       (extract(epoch FROM recorded_at) * 1000000)::bigint AS recorded_us
FROM telemetry.readings;

CREATE INDEX IF NOT EXISTS readings_utc_day ON telemetry.readings
    (((recorded_at AT TIME ZONE 'UTC')::date));

GRANT SELECT ON crm.client_identities, telemetry.report_readings TO reports_reader;
