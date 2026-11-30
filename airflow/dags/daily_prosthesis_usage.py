from contextlib import closing
from datetime import date, timedelta
from os import environ
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import pendulum
import psycopg2
from airflow.decorators import dag, task
from airflow.operators.python import get_current_context


def execute_sql(statement, report_day):
    parameters = urlencode({"param_report_day": report_day.isoformat(), "wait_end_of_query": 1})
    request = Request(
        f"http://clickhouse:8123/?{parameters}",
        data=statement.encode(),
        headers={
            "X-ClickHouse-User": environ["CLICKHOUSE_USER"],
            "X-ClickHouse-Key": environ["CLICKHOUSE_PASSWORD"],
        },
    )
    with urlopen(request, timeout=300) as response:
        response.read()


def publish_partition(report_day, partition):
    with closing(psycopg2.connect(environ["REPORT_SOURCES_DSN"], connect_timeout=5)) as connection:
        # Hide the previous revision before changing its data in ClickHouse.
        with connection, connection.cursor() as cursor:
            cursor.execute(
                "DELETE FROM reporting.published_days WHERE report_day = %s",
                (report_day,),
            )
        execute_sql(
            f"ALTER TABLE reporting.event_batch REPLACE PARTITION {partition} "
            "FROM reporting.event_stage",
            report_day,
        )
        with connection, connection.cursor() as cursor:
            cursor.execute(
                "INSERT INTO reporting.published_days (report_day) VALUES (%s)",
                (report_day,),
            )


@dag(
    schedule="0 1 * * *",
    start_date=pendulum.datetime(2024, 1, 1, tz="UTC"),
    catchup=False,
    max_active_runs=1,
    default_args={"retries": 2, "retry_delay": timedelta(minutes=1)},
)
def daily_prosthesis_usage():
    @task
    def publish_day():
        context = get_current_context()
        interval_end = context["data_interval_end"].in_timezone("UTC")
        report_day = interval_end.date() - timedelta(days=1)
        requested_day = (context["dag_run"].conf or {}).get("report_day")
        if requested_day is not None:
            report_day = date.fromisoformat(requested_day)
            if report_day >= pendulum.now("UTC").date():
                raise ValueError("Only complete UTC days can be published")
        partition = report_day.strftime("%Y%m%d")
        clear_stage = f"ALTER TABLE reporting.event_stage DROP PARTITION {partition}"
        load_day = (Path(__file__).parent / "sql" / "load_day.sql").read_text()

        execute_sql(clear_stage, report_day)
        execute_sql(load_day, report_day)
        publish_partition(report_day, partition)
        execute_sql(clear_stage, report_day)

    publish_day()


daily_prosthesis_usage()
