import { expect, it } from "vitest";
import { createDatabase } from "../src/platform/db.js";
import { createProofRepository } from "../src/modules/auth/proofs.js";
import { testConfig } from "./helpers.js";

it("matches the back-office API identity-proof vectors", async () => {
  // HMAC computation is independent of the database.
  const config = testConfig();
  const database = createDatabase(config);
  const proofs = createProofRepository(database.db, config);
  expect(proofs.proofHmac("pan", " abcde1234f ", "1")).toBe(
    "c844e6139e75d8e5681187f6f0dad23c4cbca13acf9f1e97209a0787af3b1bdc",
  );
  expect(proofs.proofHmac("dob", "1990-01-01", "1")).toBe(
    "d5559ae39331991363f61ee006bd206d4175fef1cbdcbf3942f86da20af75c61",
  );
  await database.close();
});
