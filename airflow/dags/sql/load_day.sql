INSERT INTO reporting.telemetry_stage
    (report_date, is_day_marker, prosthesis_id, recorded_at, reading_id, revision)
SELECT {report_day:Date}, 0, readings.prosthesis_id,
       fromUnixTimestamp64Micro(readings.recorded_us, 'UTC'), readings.reading_id, {revision:UUID}
FROM postgresql('report-sources:5432', 'reports', 'report_readings',
                'reports_reader', 'reports_reader', 'telemetry') AS readings
WHERE readings.reading_day = {report_day:Date}
UNION ALL
SELECT {report_day:Date}, 1, '', toDateTime64({report_day:Date}, 6, 'UTC'), 0, {revision:UUID}
