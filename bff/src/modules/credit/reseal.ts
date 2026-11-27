import { createHash } from "node:crypto";
import type postgres from "postgres";
import type { createKeyring } from "../../platform/keyring.js";
import { seal, unseal } from "../../platform/sealed.js";

type Slip = {
  id: string;
  data: Buffer | null;
  data_enc: string | null;
  size: number;
  sha256: string;
};

// A cursor ensures corrupt rows are reported once per run, even across batches.
export async function resealSlips(
  pool: postgres.Sql,
  keyring: ReturnType<typeof createKeyring>,
  currentVersion: string,
  options: { rotate?: boolean; logFailure?: (id: string) => void } = {},
) {
  const counts = { resealed: 0, skipped: 0, failed: 0 };
  let cursor: string | null = null;
  for (;;) {
    const batch = await pool.begin(async (tx) => {
      const rows: Slip[] = await tx<Slip[]>`
        select id, data, data_enc, size, sha256 from credit_slips
        where (${cursor}::uuid is null or id > ${cursor}::uuid)
        order by id limit 100 for update skip locked
      `;
      const result = { resealed: 0, skipped: 0, failed: 0 };
      for (const row of rows) {
        if (
          row.data === null &&
          (!options.rotate || row.data_enc?.startsWith(`${currentVersion}.`))
        ) {
          result.skipped++;
          continue;
        }
        let bytes: Buffer;
        try {
          bytes = row.data ?? Buffer.from(unseal(keyring, row.data_enc!), "base64");
          if (
            bytes.length !== row.size ||
            createHash("sha256").update(bytes).digest("hex") !== row.sha256
          )
            throw new Error("Slip integrity mismatch");
        } catch {
          result.failed++;
          (options.logFailure ?? ((id: string) => console.error(`Slip reseal failed: ${id}`)))(
            row.id,
          );
          continue;
        }
        const envelope = seal(keyring, bytes.toString("base64"));
        await tx`update credit_slips set data = null, data_enc = ${envelope} where id = ${row.id}`;
        result.resealed++;
      }
      return { rows, result };
    });
    counts.resealed += batch.result.resealed;
    counts.skipped += batch.result.skipped;
    counts.failed += batch.result.failed;
    if (batch.rows.length === 0) return counts;
    cursor = batch.rows[batch.rows.length - 1]!.id;
  }
}
