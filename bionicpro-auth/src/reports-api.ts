import express from "express";
import { reportPeriod } from "./report-period.js";

const api = express();
const ownerQuery = `
  SELECT client_id FROM postgresql('report-sources:5432', 'reports', 'client_identities',
                                   'reports_reader', 'reports_reader', 'crm')
  WHERE keycloak_sub = {subject:String}
`;
const usageQuery = `
  SELECT report_date AS date, is_day_marker, prosthesis_id AS prosthesisId, count() AS readingCount
  FROM reporting.event_batch
  WHERE report_date BETWEEN {firstDay:Date} AND {lastDay:Date}
    AND (is_day_marker = 1 OR (
      client_id = {client:String}
      AND recorded_at >= parseDateTime64BestEffort({start:String}, 6, 'UTC')
      AND recorded_at < parseDateTime64BestEffort({end:String}, 6, 'UTC')
    ))
  GROUP BY report_date, is_day_marker, prosthesis_id
  ORDER BY report_date, prosthesis_id
`;

async function queryRows<T>(sql: string, parameters: Record<string, string>): Promise<T[]> {
  const url = new URL("http://clickhouse:8123");
  url.searchParams.set("wait_end_of_query", "1");
  for (const [key, value] of Object.entries(parameters)) {
    url.searchParams.set("param_" + key, value);
  }
  const result = await fetch(url, {
    method: "POST",
    headers: {
      "X-ClickHouse-User": process.env.CLICKHOUSE_USER!,
      "X-ClickHouse-Key": process.env.CLICKHOUSE_PASSWORD!,
    },
    body: sql + " FORMAT JSON",
    signal: AbortSignal.timeout(10_000),
  });
  if (!result.ok) throw new Error("ClickHouse query failed");
  const { data } = await result.json() as { data: T[] };
  return data;
}

type UsageRow = { date: string; is_day_marker: number; prosthesisId: string; readingCount: string };

api.get("/reports", async (req, res) => {
  const subject = req.get("X-Authenticated-Subject");
  if (!subject) {
    res.sendStatus(401);
    return;
  }
  const { from, to } = req.query;
  const period = reportPeriod(from, to);
  if (!period) {
    res.status(400).json({ error: "Укажите начало и конец периода с временем и часовым поясом." });
    return;
  }
  try {
    const [owner] = await queryRows<{ client_id: string }>(ownerQuery, { subject });
    if (!owner) {
      res.status(403).json({ error: "Учётная запись не связана с клиентом CRM." });
      return;
    }
    const rows = await queryRows<UsageRow>(usageQuery, {
      firstDay: period.firstDay, lastDay: period.lastDay,
      start: period.start, end: period.end, client: owner.client_id,
    });
    const days = rows.filter(row => row.is_day_marker === 1);
    if (days.length !== period.dayCount) {
      res.status(409).json({ error: "Airflow ещё не обработал весь выбранный период." });
      return;
    }
    const items = rows.filter(row => row.is_day_marker === 0)
      .map(row => ({ date: row.date, prosthesisId: row.prosthesisId, readingCount: Number(row.readingCount) }));
    res.json({ from, to, items });
  } catch {
    res.status(503).json({ error: "Хранилище отчётов недоступно." });
  }
});

api.listen(8000, "0.0.0.0");
