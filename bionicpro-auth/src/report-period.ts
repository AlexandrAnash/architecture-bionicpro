import { Temporal } from "@js-temporal/polyfill";

export function reportPeriod(from: unknown, to: unknown) {
  if (typeof from !== "string" || typeof to !== "string") return;

  try {
    const start = Temporal.Instant.from(from).toZonedDateTimeISO("UTC");
    const end = Temporal.Instant.from(to).toZonedDateTimeISO("UTC");
    if (Temporal.ZonedDateTime.compare(start, end) >= 0) return;
    if (start.nanosecond || end.nanosecond) return;

    const firstDay = start.toPlainDate();
    const lastDay = end.subtract({ microseconds: 1 }).toPlainDate();
    return {
      start: start.toInstant().toString(),
      end: end.toInstant().toString(),
      firstDay: firstDay.toString(),
      lastDay: lastDay.toString(),
      dayCount: firstDay.until(lastDay).days + 1,
    };
  } catch (error) {
    if (error instanceof RangeError) return;
    throw error;
  }
}
