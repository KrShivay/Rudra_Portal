import { expect, it } from "vitest";
import { formatCsvRow, parseCsv } from "../src/csv.js";

it("reads a BOM, quotes, mixed line endings and keeps blank lines in place", () => {
  expect(parseCsv('\uFEFFa,b\r\n\n"x, ""y""\nz", 2 \n3,')).toEqual({
    ok: true,
    rows: [["a", "b"], [""], ['x, "y"\nz', "2"], ["3", ""]],
  });
});

it("reports the row with broken quotes", () => {
  expect(parseCsv('a\n"open')).toEqual({ ok: false, errorRow: 2 });
});

it("quotes only the cells that need it", () => {
  expect(formatCsvRow(["a", "b,c", 'd"e'])).toBe('a,"b,c","d""e"');
});

it("neutralizes leading spreadsheet formula characters", () => {
  expect(formatCsvRow(["=SUM(A1)", "+1+2", "-10", "@cmd", "\ttab", "\rcr", "safe"])).toBe(
    "'\=SUM(A1),'+1+2,'-10,'@cmd,'\ttab,\"'\rcr\",safe".replace("\\=", "="),
  );
});
