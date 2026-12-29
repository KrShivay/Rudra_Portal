import { and, asc, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { appendAudit, type AuditContext } from "../../platform/audit.js";
import type { Database } from "../../platform/db.js";
import {
  agents,
  salesEmployees,
  salesOverdueLoanHistory,
  salesOverdueLoans,
  salesOverdueUploadBatches,
} from "../../platform/db-schema.js";
import { ApplicationError } from "../../platform/errors.js";
import { parseAndValidateOverdueCsv, sha256Digest, type ParsedOverdueLoanRow } from "./import.js";

type DbClient = Database["db"];
type Tx = Parameters<Parameters<DbClient["transaction"]>[0]>[0];
type DbLike = DbClient | Tx;

const OVERDUE_IMPORT_LOCK_KEY = 720022;
const BATCH_SIZE = 500;

interface ExistingOverdueLoan {
  id: string;
  loanId: string;
  customerName: string;
  customerMobile: string;
  customerType: "agent" | "merchant";
  overdueAmountPaise: number;
  dpd: number;
  assignedEmployeeId: string;
  asOfDate: string;
  shopAddress: string;
  pincode: string;
  agentCode: string | null;
  agentId: string | null;
  shopName: string | null;
  alternateMobile: string | null;
  lender: string | null;
  loanAmountPaise: number | null;
  ediPaise: number | null;
  disbursalDate: string | null;
  lastPaymentDate: string | null;
  latitude: number | null;
  longitude: number | null;
  listed: boolean;
  version: number;
}

function hasLoanDataChanged(existing: ExistingOverdueLoan, row: ParsedOverdueLoanRow): boolean {
  return (
    existing.customerName !== row.customerName ||
    existing.customerMobile !== row.customerMobile ||
    existing.customerType !== row.customerType ||
    existing.overdueAmountPaise !== row.overdueAmountPaise ||
    existing.dpd !== row.dpd ||
    existing.assignedEmployeeId !== row.assignedEmployeeId ||
    existing.shopAddress !== row.shopAddress ||
    existing.pincode !== row.pincode ||
    existing.agentCode !== row.agentCode ||
    existing.agentId !== row.agentId ||
    existing.shopName !== row.shopName ||
    existing.alternateMobile !== row.alternateMobile ||
    existing.lender !== row.lender ||
    existing.loanAmountPaise !== row.loanAmountPaise ||
    existing.ediPaise !== row.ediPaise ||
    existing.disbursalDate !== row.disbursalDate ||
    existing.lastPaymentDate !== row.lastPaymentDate ||
    existing.latitude !== row.latitude ||
    existing.longitude !== row.longitude
  );
}

function computeOverdueDiff(
  rows: readonly ParsedOverdueLoanRow[],
  existingLoans: readonly ExistingOverdueLoan[],
) {
  const existingByLoanIdLower = new Map<string, ExistingOverdueLoan>();
  let currentlyListedCount = 0;
  for (const loan of existingLoans) {
    existingByLoanIdLower.set(loan.loanId.toLowerCase(), loan);
    if (loan.listed) currentlyListedCount += 1;
  }

  const fileLoanIdsLower = new Set<string>();
  const toInsert: ParsedOverdueLoanRow[] = [];
  const toReturn: Array<{ existing: ExistingOverdueLoan; row: ParsedOverdueLoanRow }> = [];
  const toUpdate: Array<{ existing: ExistingOverdueLoan; row: ParsedOverdueLoanRow }> = [];
  const toUnchanged: Array<{ existing: ExistingOverdueLoan; row: ParsedOverdueLoanRow }> = [];

  for (const row of rows) {
    const lower = row.loanId.toLowerCase();
    fileLoanIdsLower.add(lower);
    const existing = existingByLoanIdLower.get(lower);
    if (!existing) {
      toInsert.push(row);
    } else if (!existing.listed) {
      toReturn.push({ existing, row });
    } else if (hasLoanDataChanged(existing, row)) {
      toUpdate.push({ existing, row });
    } else {
      toUnchanged.push({ existing, row });
    }
  }

  const toRemove: ExistingOverdueLoan[] = [];
  for (const loan of existingLoans) {
    if (loan.listed && !fileLoanIdsLower.has(loan.loanId.toLowerCase())) {
      toRemove.push(loan);
    }
  }

  const addedCount = toInsert.length + toReturn.length;
  const updatedCount = toUpdate.length;
  const unchangedCount = toUnchanged.length;
  const removedCount = toRemove.length;
  const requiresConfirm = currentlyListedCount > 0 && removedCount * 2 > currentlyListedCount;

  return {
    toInsert,
    toReturn,
    toUpdate,
    toUnchanged,
    toRemove,
    addedCount,
    updatedCount,
    unchangedCount,
    removedCount,
    requiresConfirm,
  };
}

async function loadLatestBatch(executor: DbLike) {
  const [latest] = await executor
    .select()
    .from(salesOverdueUploadBatches)
    .orderBy(desc(salesOverdueUploadBatches.asOfDate), desc(salesOverdueUploadBatches.createdAt))
    .limit(1);
  return latest ?? null;
}

async function loadOverdueContext(executor: DbLike, lockEmployees = false) {
  const employeeQuery = executor
    .select({
      id: salesEmployees.id,
      employeeCode: salesEmployees.employeeCode,
      status: salesEmployees.status,
    })
    .from(salesEmployees)
    .orderBy(asc(salesEmployees.id));
  // Wait for a deactivation in progress, and make a new one wait: it must see the loans we assign.
  const employees = await (lockEmployees ? employeeQuery.for("key share") : employeeQuery);
  const [agentRows, existingLoans, latestBatch] = await Promise.all([
    executor
      .select({
        id: agents.id,
        agentCode: agents.agentCode,
      })
      .from(agents),
    executor.select().from(salesOverdueLoans),
    loadLatestBatch(executor),
  ]);

  const agentIdByCode = new Map<string, string>();
  for (const agent of agentRows) {
    if (agent.agentCode !== null) {
      agentIdByCode.set(agent.agentCode.toString(), agent.id);
    }
  }

  return {
    employees,
    agentIdByCode,
    existingLoans,
    latestBatch,
  };
}

function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(JSON.stringify({ createdAt: createdAt.toISOString(), id }), "utf8").toString(
    "base64url",
  );
}

function decodeCursor(cursor: string): { createdAt: Date; id: string } {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as {
      createdAt?: unknown;
      id?: unknown;
    };
    if (typeof parsed.createdAt !== "string" || typeof parsed.id !== "string") {
      throw new Error("bad shape");
    }
    const createdAt = new Date(parsed.createdAt);
    if (Number.isNaN(createdAt.getTime())) throw new Error("bad date");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parsed.id)) {
      throw new Error("bad id");
    }
    return { createdAt, id: parsed.id };
  } catch {
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid pagination cursor", ["cursor"], {
      reason: "OVERDUE_BATCHES_INVALID_CURSOR",
      fieldErrors: { cursor: "FIELD_INVALID_CURSOR" },
    });
  }
}

function toBatchView(row: typeof salesOverdueUploadBatches.$inferSelect) {
  return {
    id: row.id,
    digest: row.fileDigest,
    asOfDate: row.asOfDate,
    isCorrection: row.isCorrection,
    reason: row.reason,
    totalRows: row.totalRows,
    addedCount: row.addedCount,
    updatedCount: row.updatedCount,
    unchangedCount: row.unchangedCount,
    removedCount: row.removedCount,
    warningCount: row.warningCount,
    uploadedBy: row.uploadedBy,
    createdAt: row.createdAt.toISOString(),
  };
}

function toHistorySnapshot(
  overdueLoanId: string,
  batchId: string,
  eventType: "upload_add" | "upload_update" | "upload_remove" | "upload_return",
  row: {
    loanId: string;
    customerName: string;
    customerMobile: string;
    customerType: "agent" | "merchant";
    overdueAmountPaise: number;
    dpd: number;
    assignedEmployeeId: string;
    asOfDate: string;
    shopAddress: string;
    pincode: string;
    agentCode: string | null;
    agentId: string | null;
    shopName: string | null;
    alternateMobile: string | null;
    lender: string | null;
    loanAmountPaise: number | null;
    ediPaise: number | null;
    disbursalDate: string | null;
    lastPaymentDate: string | null;
    latitude: number | null;
    longitude: number | null;
  },
  listed: boolean,
  actorId: string | null,
  reason: string,
  requestId: string | null,
): typeof salesOverdueLoanHistory.$inferInsert {
  return {
    overdueLoanId,
    loanId: row.loanId,
    batchId,
    eventType,
    customerName: row.customerName,
    customerMobile: row.customerMobile,
    customerType: row.customerType,
    overdueAmountPaise: row.overdueAmountPaise,
    dpd: row.dpd,
    assignedEmployeeId: row.assignedEmployeeId,
    asOfDate: row.asOfDate,
    shopAddress: row.shopAddress,
    pincode: row.pincode,
    agentCode: row.agentCode,
    agentId: row.agentId,
    shopName: row.shopName,
    alternateMobile: row.alternateMobile,
    lender: row.lender,
    loanAmountPaise: row.loanAmountPaise,
    ediPaise: row.ediPaise,
    disbursalDate: row.disbursalDate,
    lastPaymentDate: row.lastPaymentDate,
    latitude: row.latitude,
    longitude: row.longitude,
    listed,
    actorId,
    reason,
    requestId,
  };
}

export function createOverdueRepository(db: DbClient) {
  return {
    async previewImport(csv: string) {
      const { employees, agentIdByCode, existingLoans, latestBatch } = await loadOverdueContext(db);
      const parsed = parseAndValidateOverdueCsv({
        csv,
        employees,
        agentIdByCode,
      });

      const diff = computeOverdueDiff(parsed.rows, existingLoans);
      const olderAsOfDate = Boolean(
        latestBatch && parsed.asOfDate && parsed.asOfDate < latestBatch.asOfDate,
      );
      const isCorrection = Boolean(
        latestBatch && parsed.asOfDate && parsed.asOfDate === latestBatch.asOfDate,
      );

      return {
        digest: parsed.digest,
        asOfDate: parsed.asOfDate,
        isCorrection,
        olderAsOfDate,
        requiresConfirm: parsed.valid && diff.requiresConfirm,
        totalRows: parsed.totalRows,
        validRows: parsed.validRows,
        errorRows: parsed.errorRows,
        addedCount: parsed.valid ? diff.addedCount : 0,
        updatedCount: parsed.valid ? diff.updatedCount : 0,
        unchangedCount: parsed.valid ? diff.unchangedCount : 0,
        removedCount: parsed.valid ? diff.removedCount : 0,
        valid: parsed.valid && !olderAsOfDate,
        totalErrors: parsed.totalErrors,
        errorsTruncated: parsed.errorsTruncated,
        errors: parsed.errors,
        totalWarnings: parsed.totalWarnings,
        warningsTruncated: parsed.warningsTruncated,
        warnings: parsed.warnings,
      };
    },

    async commitImport(
      context: AuditContext,
      input: { csv: string; digest: string; reason: string; confirm?: boolean },
    ) {
      if (sha256Digest(input.csv) !== input.digest) {
        throw new ApplicationError(
          422,
          "VALIDATION_ERROR",
          "File digest does not match the uploaded CSV",
          ["digest"],
          {
            reason: "OVERDUE_IMPORT_DIGEST_MISMATCH",
            fieldErrors: { digest: "FIELD_DIGEST_MISMATCH" },
          },
        );
      }

      return db.transaction(async (tx) => {
        const lockRows = await tx.execute(
          sql`SELECT pg_try_advisory_xact_lock(${OVERDUE_IMPORT_LOCK_KEY}) AS locked`,
        );
        const locked = (lockRows as unknown as Array<{ locked: boolean }>)[0]?.locked === true;
        if (!locked) {
          throw new ApplicationError(
            409,
            "CONFLICT",
            "Another overdue upload is already in progress. Try again.",
            undefined,
            { reason: "OVERDUE_IMPORT_CONFLICT" },
          );
        }

        // A retry after a lost answer. An earlier file sent again is a real upload: it may undo a
        // wrong correction of the same date.
        const lastCommitted = await loadLatestBatch(tx);
        if (lastCommitted?.fileDigest === input.digest) return toBatchView(lastCommitted);

        const { employees, agentIdByCode, existingLoans, latestBatch } = await loadOverdueContext(
          tx,
          true,
        );
        const parsed = parseAndValidateOverdueCsv({
          csv: input.csv,
          employees,
          agentIdByCode,
        });

        if (!parsed.valid || !parsed.asOfDate) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            `Overdue import validation failed (${parsed.errorRows} invalid row(s))`,
            ["csv"],
            {
              reason: "OVERDUE_IMPORT_VALIDATION_FAILED",
              fieldErrors: { csv: "FIELD_IMPORT_VALIDATION_FAILED" },
            },
          );
        }

        if (latestBatch && parsed.asOfDate < latestBatch.asOfDate) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            `as_of_date (${parsed.asOfDate}) is older than the last committed upload (${latestBatch.asOfDate})`,
            ["csv"],
            {
              reason: "OVERDUE_IMPORT_OLDER_AS_OF_DATE",
              fieldErrors: { csv: "FIELD_OVERDUE_OLDER_AS_OF_DATE" },
            },
          );
        }

        const diff = computeOverdueDiff(parsed.rows, existingLoans);
        if (diff.requiresConfirm && input.confirm !== true) {
          throw new ApplicationError(
            422,
            "VALIDATION_ERROR",
            "More than half of the listed loans would leave the list. Explicit confirmation is required.",
            ["confirm"],
            {
              reason: "OVERDUE_IMPORT_CONFIRM_REQUIRED",
              fieldErrors: { confirm: "FIELD_OVERDUE_CONFIRM_REQUIRED" },
            },
          );
        }

        const isCorrection = Boolean(latestBatch && parsed.asOfDate === latestBatch.asOfDate);
        const actorId = context.actor?.id ?? null;
        const now = new Date();

        const [batch] = await tx
          .insert(salesOverdueUploadBatches)
          .values({
            fileDigest: input.digest,
            asOfDate: parsed.asOfDate,
            isCorrection,
            reason: input.reason,
            totalRows: parsed.totalRows,
            addedCount: diff.addedCount,
            updatedCount: diff.updatedCount,
            unchangedCount: diff.unchangedCount,
            removedCount: diff.removedCount,
            warningCount: parsed.totalWarnings,
            uploadedBy: actorId,
            requestId: context.requestId,
            createdAt: now,
          })
          .returning();

        const historyRows: Array<typeof salesOverdueLoanHistory.$inferInsert> = [];

        for (let offset = 0; offset < diff.toInsert.length; offset += BATCH_SIZE) {
          const chunk = diff.toInsert.slice(offset, offset + BATCH_SIZE);
          const inserted = await tx
            .insert(salesOverdueLoans)
            .values(
              chunk.map((row) => ({
                loanId: row.loanId,
                customerName: row.customerName,
                customerMobile: row.customerMobile,
                customerType: row.customerType,
                overdueAmountPaise: row.overdueAmountPaise,
                dpd: row.dpd,
                assignedEmployeeId: row.assignedEmployeeId,
                asOfDate: row.asOfDate,
                shopAddress: row.shopAddress,
                pincode: row.pincode,
                agentCode: row.agentCode,
                agentId: row.agentId,
                shopName: row.shopName,
                alternateMobile: row.alternateMobile,
                lender: row.lender,
                loanAmountPaise: row.loanAmountPaise,
                ediPaise: row.ediPaise,
                disbursalDate: row.disbursalDate,
                lastPaymentDate: row.lastPaymentDate,
                latitude: row.latitude,
                longitude: row.longitude,
                listed: true,
                firstSeenBatchId: batch!.id,
                lastSeenBatchId: batch!.id,
                version: 1,
                createdAt: now,
                updatedAt: now,
              })),
            )
            .returning({ id: salesOverdueLoans.id, loanId: salesOverdueLoans.loanId });

          const idByLoanId = new Map(inserted.map((r) => [r.loanId, r.id]));
          for (const row of chunk) {
            historyRows.push(
              toHistorySnapshot(
                idByLoanId.get(row.loanId)!,
                batch!.id,
                "upload_add",
                row,
                true,
                actorId,
                input.reason,
                context.requestId,
              ),
            );
          }
        }

        for (const { existing, row } of diff.toReturn) {
          await tx
            .update(salesOverdueLoans)
            .set({
              customerName: row.customerName,
              customerMobile: row.customerMobile,
              customerType: row.customerType,
              overdueAmountPaise: row.overdueAmountPaise,
              dpd: row.dpd,
              assignedEmployeeId: row.assignedEmployeeId,
              asOfDate: row.asOfDate,
              shopAddress: row.shopAddress,
              pincode: row.pincode,
              agentCode: row.agentCode,
              agentId: row.agentId,
              shopName: row.shopName,
              alternateMobile: row.alternateMobile,
              lender: row.lender,
              loanAmountPaise: row.loanAmountPaise,
              ediPaise: row.ediPaise,
              disbursalDate: row.disbursalDate,
              lastPaymentDate: row.lastPaymentDate,
              latitude: row.latitude,
              longitude: row.longitude,
              listed: true,
              lastSeenBatchId: batch!.id,
              version: existing.version + 1,
              updatedAt: now,
            })
            .where(eq(salesOverdueLoans.id, existing.id));

          historyRows.push(
            toHistorySnapshot(
              existing.id,
              batch!.id,
              "upload_return",
              row,
              true,
              actorId,
              input.reason,
              context.requestId,
            ),
          );
        }

        for (const { existing, row } of diff.toUpdate) {
          await tx
            .update(salesOverdueLoans)
            .set({
              customerName: row.customerName,
              customerMobile: row.customerMobile,
              customerType: row.customerType,
              overdueAmountPaise: row.overdueAmountPaise,
              dpd: row.dpd,
              assignedEmployeeId: row.assignedEmployeeId,
              asOfDate: row.asOfDate,
              shopAddress: row.shopAddress,
              pincode: row.pincode,
              agentCode: row.agentCode,
              agentId: row.agentId,
              shopName: row.shopName,
              alternateMobile: row.alternateMobile,
              lender: row.lender,
              loanAmountPaise: row.loanAmountPaise,
              ediPaise: row.ediPaise,
              disbursalDate: row.disbursalDate,
              lastPaymentDate: row.lastPaymentDate,
              latitude: row.latitude,
              longitude: row.longitude,
              lastSeenBatchId: batch!.id,
              version: existing.version + 1,
              updatedAt: now,
            })
            .where(eq(salesOverdueLoans.id, existing.id));

          historyRows.push(
            toHistorySnapshot(
              existing.id,
              batch!.id,
              "upload_update",
              row,
              true,
              actorId,
              input.reason,
              context.requestId,
            ),
          );
        }

        if (diff.toUnchanged.length > 0) {
          const unchangedIds = diff.toUnchanged.map(({ existing }) => existing.id);
          for (let offset = 0; offset < unchangedIds.length; offset += BATCH_SIZE) {
            await tx
              .update(salesOverdueLoans)
              .set({
                asOfDate: parsed.asOfDate,
                lastSeenBatchId: batch!.id,
                updatedAt: now,
              })
              .where(
                inArray(salesOverdueLoans.id, unchangedIds.slice(offset, offset + BATCH_SIZE)),
              );
          }
        }

        for (const existing of diff.toRemove) {
          await tx
            .update(salesOverdueLoans)
            .set({
              listed: false,
              version: existing.version + 1,
              updatedAt: now,
            })
            .where(eq(salesOverdueLoans.id, existing.id));

          historyRows.push(
            toHistorySnapshot(
              existing.id,
              batch!.id,
              "upload_remove",
              existing,
              false,
              actorId,
              input.reason,
              context.requestId,
            ),
          );
        }

        for (let offset = 0; offset < historyRows.length; offset += BATCH_SIZE) {
          await tx
            .insert(salesOverdueLoanHistory)
            .values(historyRows.slice(offset, offset + BATCH_SIZE));
        }

        await appendAudit(tx, context, "overdue.import", batch!.id, input.reason, undefined, {
          asOfDate: batch!.asOfDate,
          isCorrection: batch!.isCorrection,
          totalRows: batch!.totalRows,
          addedCount: batch!.addedCount,
          updatedCount: batch!.updatedCount,
          unchangedCount: batch!.unchangedCount,
          removedCount: batch!.removedCount,
          warningCount: batch!.warningCount,
          digest: batch!.fileDigest,
        });

        return toBatchView(batch!);
      });
    },

    async listBatches(query: { cursor?: string; limit?: number }) {
      const limit = Math.min(Math.max(query.limit ?? 50, 1), 100);
      const decoded = query.cursor ? decodeCursor(query.cursor) : null;

      const rows = await db
        .select()
        .from(salesOverdueUploadBatches)
        .where(
          decoded
            ? or(
                lt(salesOverdueUploadBatches.createdAt, decoded.createdAt),
                and(
                  eq(salesOverdueUploadBatches.createdAt, decoded.createdAt),
                  lt(salesOverdueUploadBatches.id, decoded.id),
                ),
              )
            : undefined,
        )
        .orderBy(desc(salesOverdueUploadBatches.createdAt), desc(salesOverdueUploadBatches.id))
        .limit(limit + 1);

      const hasMore = rows.length > limit;
      const items = (hasMore ? rows.slice(0, limit) : rows).map(toBatchView);
      const last = hasMore ? rows[limit - 1] : undefined;
      return {
        items,
        nextCursor: last ? encodeCursor(last.createdAt, last.id) : null,
      };
    },

    async getBatch(id: string) {
      const [row] = await db
        .select()
        .from(salesOverdueUploadBatches)
        .where(eq(salesOverdueUploadBatches.id, id))
        .limit(1);
      if (!row) {
        throw new ApplicationError(404, "NOT_FOUND", "Overdue upload batch not found", undefined, {
          reason: "OVERDUE_BATCH_NOT_FOUND",
        });
      }
      return toBatchView(row);
    },
  };
}
