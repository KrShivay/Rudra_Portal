import { createHash } from "node:crypto";
import type postgres from "postgres";
import type { createKeyring } from "../../platform/keyring.js";
import { seal, unseal } from "../../platform/sealed.js";

type Doc = { application_id: string; type: string; sha256: string; data_enc: string };

// Same rules as resealSlips: batches of 100, skip-locked, failures logged once
// per run by key (never content). Rows are always sealed; a row that is not a
// valid envelope or fails its sha256 check is counted as failed.
export async function resealOnboardingDocuments(
  pool: postgres.Sql,
  keyring: ReturnType<typeof createKeyring>,
  currentVersion: string,
  options: { rotate?: boolean; logFailure?: (id: string) => void } = {},
) {
  const counts = { resealed: 0, skipped: 0, failed: 0 };
  let cursor: { application_id: string; type: string; sha256: string } | null = null;
  for (;;) {
    const after = cursor;
    const batch = await pool.begin(async (tx) => {
      const rows: Doc[] = after
        ? await tx<Doc[]>`
            select application_id, type, sha256, data_enc from onboarding_documents
            where (application_id, type, sha256) > (${after.application_id}::uuid, ${after.type}, ${after.sha256})
            order by application_id, type, sha256 limit 100 for update skip locked`
        : await tx<Doc[]>`
            select application_id, type, sha256, data_enc from onboarding_documents
            order by application_id, type, sha256 limit 100 for update skip locked`;
      const result = { resealed: 0, skipped: 0, failed: 0 };
      for (const row of rows) {
        // Documents are never plaintext, so only --rotate has work to do.
        if (!options.rotate || row.data_enc.startsWith(`${currentVersion}.`)) {
          result.skipped++;
          continue;
        }
        let bytes: Buffer;
        try {
          bytes = Buffer.from(unseal(keyring, row.data_enc), "base64");
          if (createHash("sha256").update(bytes).digest("hex") !== row.sha256)
            throw new Error("Onboarding document integrity mismatch");
        } catch {
          result.failed++;
          (
            options.logFailure ??
            ((id: string) => console.error(`Onboarding document reseal failed: ${id}`))
          )(`${row.application_id}/${row.type}`);
          continue;
        }
        const envelope = seal(keyring, bytes.toString("base64"));
        await tx`update onboarding_documents set data_enc = ${envelope}
          where application_id = ${row.application_id} and type = ${row.type} and sha256 = ${row.sha256}`;
        result.resealed++;
      }
      return { rows, result };
    });
    counts.resealed += batch.result.resealed;
    counts.skipped += batch.result.skipped;
    counts.failed += batch.result.failed;
    if (batch.rows.length === 0) return counts;
    const last: Doc = batch.rows[batch.rows.length - 1]!;
    cursor = { application_id: last.application_id, type: last.type, sha256: last.sha256 };
  }
}

type Binding = { scope: string; pending_enc: string | null; verified_email_enc: string | null };

// Same rules for the two sealed binding columns. The scope holds a mobile or review id,
// so failures are logged by a short scope hash only.
export async function resealOnboardingBindings(
  pool: postgres.Sql,
  keyring: ReturnType<typeof createKeyring>,
  currentVersion: string,
  options: { rotate?: boolean; logFailure?: (id: string) => void } = {},
) {
  const counts = { resealed: 0, skipped: 0, failed: 0 };
  let cursor: string | null = null;
  for (;;) {
    const after = cursor;
    const batch = await pool.begin(async (tx) => {
      const rows: Binding[] = after
        ? await tx<Binding[]>`
            select scope, pending_enc, verified_email_enc from onboarding_bindings
            where scope > ${after} order by scope limit 100 for update skip locked`
        : await tx<Binding[]>`
            select scope, pending_enc, verified_email_enc from onboarding_bindings
            order by scope limit 100 for update skip locked`;
      const result = { resealed: 0, skipped: 0, failed: 0 };
      for (const row of rows) {
        const updates: Partial<Pick<Binding, "pending_enc" | "verified_email_enc">> = {};
        for (const column of ["pending_enc", "verified_email_enc"] as const) {
          const value = row[column];
          if (!value) continue;
          if (!options.rotate || value.startsWith(`${currentVersion}.`)) {
            result.skipped++;
            continue;
          }
          try {
            updates[column] = seal(keyring, unseal(keyring, value));
            result.resealed++;
          } catch {
            result.failed++;
            const id = `${createHash("sha256").update(row.scope).digest("hex").slice(0, 12)}/${column}`;
            (
              options.logFailure ??
              ((key: string) => console.error(`Onboarding binding reseal failed: ${key}`))
            )(id);
          }
        }
        if (updates.pending_enc || updates.verified_email_enc)
          await tx`update onboarding_bindings set
            pending_enc = coalesce(${updates.pending_enc ?? null}, pending_enc),
            verified_email_enc = coalesce(${updates.verified_email_enc ?? null}, verified_email_enc)
            where scope = ${row.scope}`;
      }
      return { rows, result };
    });
    counts.resealed += batch.result.resealed;
    counts.skipped += batch.result.skipped;
    counts.failed += batch.result.failed;
    if (batch.rows.length === 0) return counts;
    cursor = batch.rows[batch.rows.length - 1]!.scope;
  }
}
