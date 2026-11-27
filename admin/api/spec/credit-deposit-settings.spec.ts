import { expect, it } from "vitest";
import { createCreditRepository } from "../src/modules/credit/repository.js";
import { accountFilters, accountInput, accountPatch } from "../src/modules/credit/schemas.js";
import { createDatabase } from "../src/platform/db.js";
import { createSealer } from "../src/platform/sealed.js";
import { testConfig } from "./helpers.js";

it("validates bank account list filters and defaults to 20 rows", () => {
  expect(accountFilters.parse({})).toEqual({ pageSize: 20 });
  expect(
    accountFilters.parse({ search: " fict0000042 ", active: "false", pageSize: "50" }),
  ).toEqual({
    search: "fict0000042",
    active: "false",
    pageSize: 50,
  });
  for (const filters of [
    { search: " " },
    { search: "test\0bank" },
    { active: "inactive" },
    { pageSize: "0" },
    { pageSize: "101" },
    { pageSize: "1.5" },
    { cursor: "not/base64url" },
  ]) {
    expect(accountFilters.safeParse(filters).success).toBe(false);
  }
});

it("rejects a malformed bank account cursor before querying Postgres", async () => {
  const config = testConfig();
  const database = createDatabase(config);
  try {
    const repository = createCreditRepository(database.db, createSealer(config));
    await expect(
      repository.listAccounts(accountFilters.parse({ cursor: "malformed" })),
    ).rejects.toMatchObject({ status: 422, code: "VALIDATION_ERROR", invalidFields: ["cursor"] });
  } finally {
    await database.close();
  }
});

const branch = {
  name: " Central ",
  city: "Pune",
  state: "Maharashtra",
  address: "10 Test Road, Central Area",
  pinCode: "411001",
};

it("accepts previous account inputs and validates bounded branch replacements", () => {
  expect(
    accountInput.safeParse({
      bankName: "Fictional Bank",
      accountLast4: "0042",
      accountRef: "fictional_bank",
      ifsc: "FICT0000042",
      modes: ["cash"],
    }).success,
  ).toBe(true);
  expect(accountPatch.parse({ cashBranches: [branch] }).cashBranches).toEqual([
    { ...branch, name: "Central" },
  ]);
  expect(accountPatch.safeParse({ cashBranches: [{ ...branch, pinCode: "123" }] }).success).toBe(
    false,
  );
  expect(accountPatch.safeParse({ cashBranches: Array(1001).fill(branch) }).success).toBe(false);
  expect(accountPatch.parse({ cashBranches: [], depositDetails: null })).toEqual({
    cashBranches: [],
    depositDetails: null,
  });
  expect(accountPatch.safeParse({ modes: ["cheque"] }).success).toBe(false);
});
