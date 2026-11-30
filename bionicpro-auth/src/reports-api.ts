import { createHash } from "node:crypto";
import {
  GetObjectCommand, HeadObjectCommand, NoSuchKey, PutObjectCommand, S3Client, S3ServiceException,
} from "@aws-sdk/client-s3";
import express from "express";
import { Pool } from "pg";
import { reportPeriod } from "./report-period.js";

const api = express();
const REPORT_STORAGE_TIMEOUT_MS = 5_000;
const REPORT_SOURCES_TIMEOUT_MS = 5_000;
const reportSources = new Pool({
  connectionString: process.env.REPORT_SOURCES_DSN,
  connectionTimeoutMillis: REPORT_SOURCES_TIMEOUT_MS,
  statement_timeout: REPORT_SOURCES_TIMEOUT_MS,
});
reportSources.on("error", error => {
  console.error("Report sources connection failed:", error.message);
});
const s3 = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  forcePathStyle: true,
});
const ownerQuery = `
  SELECT client_id FROM crm.client_identities
  WHERE keycloak_sub = $1
`;
const reportMetadataQuery = `
  SELECT ARRAY(
    SELECT revision::text FROM reporting.published_days
    WHERE report_day BETWEEN $1 AND $2
    ORDER BY report_day
  ) AS revisions, ARRAY(
    SELECT prosthesis_id FROM crm.prostheses
    WHERE client_id = $3
  ) AS prostheses
`;
const usageQuery = `
  SELECT report_date AS date, row_kind, prosthesis_id AS prosthesisId, revision,
         count() AS readingCount
  FROM reporting.report_events
  WHERE (row_kind = 'owner' AND client_id = {client:String})
     OR (row_kind = 'day' AND report_date BETWEEN {firstDay:Date} AND {lastDay:Date})
     OR (row_kind = 'reading' AND client_id = {client:String}
         AND report_date BETWEEN {firstDay:Date} AND {lastDay:Date}
         AND recorded_at >= parseDateTime64BestEffort({start:String}, 6, 'UTC')
         AND recorded_at < parseDateTime64BestEffort({end:String}, 6, 'UTC'))
  GROUP BY report_date, row_kind, prosthesis_id, revision
  ORDER BY report_date, prosthesis_id
`;

async function queryRowsClickHouse<T>(sql: string, parameters: Record<string, string>): Promise<T[]> {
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

type UsageRow = {
  date: string;
  row_kind: "owner" | "day" | "reading";
  prosthesisId: string;
  revision: string;
  readingCount: string;
};
type ReportPeriod = NonNullable<ReturnType<typeof reportPeriod>>;
type ReportMetadata = { revisions: string[]; prostheses: string[] };

async function findReportOwner(subject: string): Promise<string | undefined> {
  const { rows: [owner] } = await reportSources.query<{ client_id: string }>(ownerQuery, [subject]);
  console.log('owner', owner)
  return owner?.client_id;
}

async function resolveReport(clientId: string, period: ReportPeriod) {
  const { rows: [metadata] } = await reportSources.query<ReportMetadata>(reportMetadataQuery, [
    period.firstDay,
    period.lastDay,
    clientId,
  ]);
  if (metadata.revisions.length !== period.dayCount) return;
  const { revisions, prostheses } = metadata;
  prostheses.sort();
  const reportId = createHash("sha256")
    .update(JSON.stringify(["json-v2", clientId, period.start, period.end, revisions, prostheses]))
    .digest("hex");
  return { filename: `${reportId}.json`, revisions, prostheses };
}

function matchesReportMetadata(rows: UsageRow[], expected: ReportMetadata): boolean {
  const revisions = rows.filter(row => row.row_kind === "day").map(row => row.revision);
  const prostheses = rows.filter(row => row.row_kind === "owner").map(row => row.prosthesisId).sort();
  return JSON.stringify(revisions) === JSON.stringify(expected.revisions)
    && JSON.stringify(prostheses) === JSON.stringify(expected.prostheses);
}

function reportDownloadUrl(filename: string, period: ReportPeriod): string {
  const query = new URLSearchParams({ from: period.start, to: period.end });
  return `/report-files/${filename}?${query}`;
}

async function reportExists(filename: string): Promise<boolean> {
  try {
    await s3.send(new HeadObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: `reports/${filename}`,
    }), { abortSignal: AbortSignal.timeout(REPORT_STORAGE_TIMEOUT_MS) });
    return true;
  } catch (error) {
    if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) return false;
    throw error;
  }
}

async function readStoredReport(filename: string): Promise<string | undefined> {
  try {
    const { Body } = await s3.send(new GetObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: `reports/${filename}`,
    }), { abortSignal: AbortSignal.timeout(REPORT_STORAGE_TIMEOUT_MS) });
    if (!Body) throw new Error("Stored report has no body");
    return await Body.transformToString();
  } catch (error) {
    if (error instanceof NoSuchKey) return;
    throw error;
  }
}

api.get("/reports", async (req, res) => {
  console.log('reports-api /reports')

  const subject = req.get("X-Authenticated-Subject");
  console.log('subject', subject)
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
    const clientId = await findReportOwner(subject);
    console.log('clientId', clientId)
    if (!clientId) {
      res.status(403).json({ error: "Учётная запись не связана с клиентом CRM." });
      return;
    }
    const expected = await resolveReport(clientId, period);
    if (!expected) {
      res.status(409).json({ error: "Airflow ещё не обработал весь выбранный период." });
      return;
    }
    const { filename } = expected;
    console.log('filename', filename)
    const downloadUrl = reportDownloadUrl(filename, period);
    if (await reportExists(filename)) {
      res.set("X-Report-Cache", "HIT").json({ downloadUrl });
      return;
    }

    const rows = await queryRowsClickHouse<UsageRow>(usageQuery, {
      firstDay: period.firstDay,
      lastDay: period.lastDay,
      start: period.start,
      end: period.end,
      client: clientId,
    });
    if (!matchesReportMetadata(rows, expected) || (await resolveReport(clientId, period))?.filename !== filename) {
      res.status(409).json({ error: "Данные за выбранный период обновляются. Повторите запрос." });
      return;
    }
    const items = rows.filter(row => row.row_kind === "reading")
      .map(row => ({ date: row.date, prosthesisId: row.prosthesisId, readingCount: Number(row.readingCount) }));
    const report = { from: period.start, to: period.end, items };
    const body = JSON.stringify(report);
    await s3.send(new PutObjectCommand({
      Bucket: process.env.S3_BUCKET,
      Key: `reports/${filename}`,
      Body: body,
      ContentType: "application/json",
    }), { abortSignal: AbortSignal.timeout(REPORT_STORAGE_TIMEOUT_MS) });

    res.set("X-Report-Cache", "MISS").json({ downloadUrl });
  } catch {
    res.status(503).json({ error: "Хранилище отчётов недоступно." });
  }
});

api.get("/report-access/:filename", async (req, res) => {
  const subject = req.get("X-Authenticated-Subject");
  if (!subject) {
    res.sendStatus(401);
    return;
  }
  const period = reportPeriod(req.query.from, req.query.to);
  if (!period) {
    res.sendStatus(400);
    return;
  }
  try {
    const clientId = await findReportOwner(subject);
    const current = clientId ? await resolveReport(clientId, period) : undefined;
    res.sendStatus(current?.filename === req.params.filename ? 204 : 403);
  } catch {
    res.sendStatus(503);
  }
});

api.get("/report-objects/:filename", async (req, res) => {
  const { filename } = req.params;
  if (!/^[a-f0-9]{64}\.json$/.test(filename)) {
    res.sendStatus(404);
    return;
  }
  try {
    const body = await readStoredReport(filename);
    if (body === undefined) {
      res.sendStatus(404);
      return;
    }
    res.type("json").send(body);
  } catch {
    res.sendStatus(503);
  }
});

api.listen(8000, "0.0.0.0");
