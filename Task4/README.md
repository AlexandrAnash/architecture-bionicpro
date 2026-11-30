# Задание 4. CDC для CRM

Debezium передает изменения `crm.prostheses` из PostgreSQL в Kafka. ClickHouse читает топик через KafkaEngine и объединяет актуальных владельцев с телеметрией. Airflow загружает только телеметрию, а `/reports` читает новую витрину.

## Запуск

Задаем `CRM_REPLICATOR_PASSWORD` в локальном `.env`

```sh
docker compose up -d --wait report-sources
docker compose up -d --wait kafka kafka-connect clickhouse
```

На пустых томах SQL применится автоматически. Для существующих томов выполни:

```sh
docker compose exec -T report-sources psql -U reports_admin -d reports \
  -f /docker-entrypoint-initdb.d/30-crm-cdc.sql

docker compose exec -T report-sources psql -v ON_ERROR_STOP=1 \
  -U reports_admin -d reports < airflow/sql/source-reports.sql

for sql in clickhouse/01-crm-cdc.sql clickhouse/02-reporting-cdc.sql; do
  docker compose exec -T clickhouse clickhouse-client \
    --user reports_etl --password reports_etl --multiquery < "$sql"
done
```

Когда Kafka Connect отвечает на `GET /connectors`, зарегистрируй коннектор:

```sh
docker compose exec -T kafka-connect curl -fsS \
  -X PUT -H 'Content-Type: application/json' --data-binary @- \
  http://localhost:8083/connectors/crm-prostheses/config \
  < debezium/crm-prostheses.json

docker compose exec kafka-connect curl -fsS \
  http://localhost:8083/connectors/crm-prostheses/status
```

## Результаты на стенде

Коннектор `crm-prostheses` и его задача вернули статус `RUNNING`.

В Kafka пришли две строки начального снимка (`r`) и одна новая запись (`c`):

```jsonl
{"op":"r","after":{"prosthesis_id":"P-17","client_id":"alice"}}
{"op":"r","after":{"prosthesis_id":"P-23","client_id":"boris"}}
{"op":"c","after":{"prosthesis_id":"P-CDC-DEMO","client_id":"alice"}}
```

В таблице событий ClickHouse получили:

```text
0       r       P-17
1       r       P-23
2       c       P-CDC-DEMO
```
