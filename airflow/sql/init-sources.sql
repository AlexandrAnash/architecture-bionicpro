CREATE SCHEMA crm;
CREATE SCHEMA telemetry;

CREATE TABLE crm.prostheses (
    prosthesis_id text PRIMARY KEY,
    client_id text NOT NULL
);

CREATE TABLE telemetry.readings (
    reading_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    prosthesis_id text NOT NULL,
    recorded_at timestamptz NOT NULL
);
CREATE INDEX ON telemetry.readings (recorded_at);

CREATE ROLE reports_reader LOGIN PASSWORD 'reports_reader';
GRANT USAGE ON SCHEMA crm, telemetry TO reports_reader;
GRANT SELECT ON crm.prostheses, telemetry.readings TO reports_reader;

INSERT INTO crm.prostheses VALUES ('P-17', 'alice'), ('P-23', 'boris');

-- Seed the most recent UTC day whose scheduled 01:00 run is already due.
WITH fixture AS (
    SELECT ((now() AT TIME ZONE 'UTC' - interval '1 hour')::date - 1) AS day
)
INSERT INTO telemetry.readings (prosthesis_id, recorded_at)
SELECT prosthesis_id, (day + reading_time) AT TIME ZONE 'UTC'
FROM fixture CROSS JOIN (VALUES
    ('P-17', time '00:00'), ('P-17', time '23:59:59'), ('P-23', time '12:00')
) AS readings(prosthesis_id, reading_time);
