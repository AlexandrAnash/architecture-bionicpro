CREATE DATABASE IF NOT EXISTS reporting;

CREATE TABLE IF NOT EXISTS reporting.event_batch (
    report_date Date,
    is_day_marker UInt8,
    client_id String,
    prosthesis_id String,
    recorded_at DateTime64(6, 'UTC'),
    reading_id Int64
) ENGINE = MergeTree
PARTITION BY toYYYYMMDD(report_date)
ORDER BY (client_id, recorded_at, prosthesis_id, reading_id);

CREATE TABLE IF NOT EXISTS reporting.event_stage AS reporting.event_batch;

CREATE OR REPLACE VIEW reporting.daily_usage AS
SELECT report_date, client_id, prosthesis_id, count() AS reading_count
FROM reporting.event_batch WHERE is_day_marker = 0
GROUP BY report_date, client_id, prosthesis_id;

CREATE OR REPLACE VIEW reporting.processed_days AS
SELECT report_date FROM reporting.event_batch WHERE is_day_marker = 1;
