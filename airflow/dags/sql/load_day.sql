INSERT INTO reporting.event_stage
    (report_date, is_day_marker, client_id, prosthesis_id, recorded_at, reading_id)
SELECT {report_day:Date}, 0, owners.client_id, readings.prosthesis_id,
       fromUnixTimestamp64Micro(readings.recorded_us, 'UTC'), readings.reading_id
FROM postgresql('report-sources:5432', 'reports', 'report_readings',
                'reports_reader', 'reports_reader', 'telemetry') AS readings
INNER JOIN postgresql('report-sources:5432', 'reports', 'prostheses',
                      'reports_reader', 'reports_reader', 'crm') AS owners
    ON readings.prosthesis_id = owners.prosthesis_id
WHERE readings.reading_day = {report_day:Date}
UNION ALL
SELECT {report_day:Date}, 1, '', '', toDateTime64({report_day:Date}, 6, 'UTC'), 0
