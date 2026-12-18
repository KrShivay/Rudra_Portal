import { z } from "zod";
import { ApplicationError } from "../../platform/errors.js";

const dayMs = 86_400_000;
type Sort = "date" | "amount";
type Direction = "asc" | "desc";
const keySchemas = {
  date: z.iso.datetime(),
  amount: z
    .string()
    .regex(/^\d{1,19}$/)
    .refine((value) => BigInt(value) <= 9223372036854775807n),
};

export function reportDateRange(fromDay: string, toDay: string) {
  const from = new Date(`${fromDay}T00:00:00+05:30`);
  const until = new Date(Date.parse(`${toDay}T00:00:00+05:30`) + dayMs);
  if (until <= from || until.getTime() - from.getTime() > 31 * dayMs)
    throw new ApplicationError(
      422,
      "VALIDATION_ERROR",
      "Select an IST date range of up to 31 days",
      { reason: "REPORTS_DATE_RANGE_INVALID" },
    );
  return { from, until };
}

export function encodeReportCursor(
  value: string,
  id: string,
  sort: Sort = "date",
  direction: Direction = "desc",
) {
  const tuple =
    sort === "date" && direction === "desc" ? [value, id] : [value, id, sort, direction];
  return Buffer.from(JSON.stringify(tuple)).toString("base64url");
}

export function decodeReportCursor(
  cursor: string,
  sort: Sort = "date",
  direction: Direction = "desc",
) {
  const key = keySchemas[sort];
  const cursorSchema =
    sort === "date" && direction === "desc"
      ? z.tuple([key, z.uuid()])
      : z.tuple([key, z.uuid(), z.literal(sort), z.literal(direction)]);
  try {
    if (/^[\w-]+$/.test(cursor)) {
      const decoded = cursorSchema.safeParse(
        JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")),
      );
      if (decoded.success) return [decoded.data[0], decoded.data[1]] as const;
    }
  } catch {
    // Invalid JSON is the same validation failure as a malformed cursor tuple.
  }
  throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid cursor", {
    reason: "REPORTS_CURSOR_INVALID",
  });
}
