CREATE TABLE IF NOT EXISTS reporting.telemetry_batch (
    report_date Date,
    is_day_marker UInt8,
    prosthesis_id String,
    recorded_at DateTime64(6, 'UTC'),
    reading_id Int64,
    revision UUID
) ENGINE = MergeTree
PARTITION BY toYYYYMMDD(report_date)
ORDER BY (prosthesis_id, recorded_at, reading_id);

CREATE TABLE IF NOT EXISTS reporting.telemetry_stage AS reporting.telemetry_batch;

CREATE TABLE IF NOT EXISTS reporting.report_events (
    row_kind LowCardinality(String),
    report_date Date,
    client_id String,
    prosthesis_id String,
    recorded_at DateTime64(6, 'UTC'),
    revision UUID
) ENGINE = MergeTree
ORDER BY (row_kind, client_id, report_date, recorded_at, prosthesis_id);

CREATE MATERIALIZED VIEW IF NOT EXISTS reporting.report_events_refresh
REFRESH EVERY 30 SECOND TO reporting.report_events AS
SELECT * FROM (
    SELECT 'reading' AS row_kind, telemetry.report_date AS report_date,
           owners.client_id AS client_id, telemetry.prosthesis_id AS prosthesis_id,
           telemetry.recorded_at AS recorded_at, telemetry.revision AS revision
    FROM reporting.telemetry_batch AS telemetry
    INNER JOIN reporting.crm_prostheses_current AS owners
        ON telemetry.prosthesis_id = owners.prosthesis_id
    WHERE telemetry.is_day_marker = 0
    UNION ALL
    SELECT 'day', report_date, '', '', recorded_at, revision
    FROM reporting.telemetry_batch
    WHERE is_day_marker = 1
    UNION ALL
    SELECT 'owner', toDate('1970-01-01'), client_id, prosthesis_id,
           toDateTime64(0, 6, 'UTC'), toUUIDOrZero('')
    FROM reporting.crm_prostheses_current
)
SETTINGS enable_shared_storage_snapshot_in_query = 1;

CREATE OR REPLACE VIEW reporting.daily_usage AS
SELECT report_date, client_id, prosthesis_id, count() AS reading_count
FROM reporting.report_events
WHERE row_kind = 'reading'
GROUP BY report_date, client_id, prosthesis_id;

CREATE OR REPLACE VIEW reporting.processed_days AS
SELECT report_date
FROM reporting.report_events
WHERE row_kind = 'day';
