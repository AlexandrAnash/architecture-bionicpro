CREATE TABLE IF NOT EXISTS reporting.crm_prostheses_kafka (
    message String
)
ENGINE = Kafka
SETTINGS kafka_broker_list = 'kafka:9092',
         kafka_topic_list = 'bionicpro.crm.prostheses',
         kafka_group_name = 'bionicpro-clickhouse-crm',
         kafka_format = 'JSONAsString';

CREATE TABLE IF NOT EXISTS reporting.crm_prostheses_events (
    kafka_partition UInt64,
    kafka_offset UInt64,
    message String
)
ENGINE = ReplacingMergeTree
ORDER BY (kafka_partition, kafka_offset);

CREATE MATERIALIZED VIEW IF NOT EXISTS reporting.crm_prostheses_ingest
TO reporting.crm_prostheses_events AS
SELECT
    _partition AS kafka_partition,
    _offset AS kafka_offset,
    message
FROM reporting.crm_prostheses_kafka;

CREATE OR REPLACE VIEW reporting.crm_prostheses_current AS
SELECT
    prosthesis_id,
    tupleElement(latest, 1) AS client_id
FROM (
    SELECT
        prosthesis_id,
        argMax(tuple(client_id, operation), kafka_offset) AS latest
    FROM (
        SELECT
            kafka_offset,
            JSONExtractString(message, 'payload', 'op') AS operation,
            if(
                operation = 'd',
                JSONExtractString(message, 'payload', 'before', 'prosthesis_id'),
                JSONExtractString(message, 'payload', 'after', 'prosthesis_id')
            ) AS prosthesis_id,
            JSONExtractString(message, 'payload', 'after', 'client_id') AS client_id
        FROM reporting.crm_prostheses_events
        WHERE operation IN ('r', 'c', 'u', 'd')
    )
    GROUP BY prosthesis_id
)
WHERE tupleElement(latest, 2) != 'd';