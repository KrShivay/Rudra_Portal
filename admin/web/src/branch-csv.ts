import type { PostAdminCreditV1AccountsApiArg } from "./api/generated-api";

const header = ["name", "city", "state", "address", "pinCode"];
const maxFileSize = 512 * 1024;
type Branch = NonNullable<PostAdminCreditV1AccountsApiArg["body"]["cashBranches"]>[number];

export async function readBranchCsv(file: File): Promise<Branch[]> {
  if (file.size > maxFileSize) throw new Error("Choose a CSV file no larger than 512 KB.");
  const source = (await file.text()).replace(/^\uFEFF/, "");
  // A sticky match rejects malformed quoting instead of skipping to the next field.
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|\r|\n|$)/y;
  const rows: string[][] = [];
  let row: string[] = [];
  while (field.lastIndex < source.length) {
    const match = field.exec(source);
    if (!match) throw new Error(`Check the CSV quoting on row ${rows.length + 1}.`);
    row.push((match[1]?.replace(/""/g, '"') ?? match[2]!).trim());
    if (match[3] !== ",") {
      if (row.length > 1 || row[0]) rows.push(row);
      row = [];
    }
  }
  if (row.length) rows.push([...row, ""]);
  const [columns, ...branches] = rows;
  if (columns?.length !== header.length || !header.every((name, i) => name === columns[i]))
    throw new Error(`Use this CSV header: ${header.join(",")}.`);
  if (!branches.length || branches.length > 1000)
    throw new Error("Include between 1 and 1,000 branches.");

  return branches.map((values, index) => {
    const [name, city, state, address, pinCode] = values;
    if (
      values.length !== header.length ||
      !name ||
      name.length > 100 ||
      !city ||
      city.length > 100 ||
      !state ||
      state.length > 100 ||
      !address ||
      address.length > 250 ||
      !/^\d{6}$/.test(pinCode ?? "")
    )
      throw new Error(`Check the branch fields and six-digit PIN code on CSV row ${index + 2}.`);
    return { name, city, state, address, pinCode: pinCode! };
  });
}
