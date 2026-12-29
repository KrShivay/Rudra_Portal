import { expect, it } from "vitest";
import { reportFile } from "../src/modules/sales/report-files.js";

it("stops formulas, keeps numbers as numbers and shows IST", () => {
  const columns = [
    { label: "=Name", type: "text" },
    { label: "Paid", type: "money" },
    { label: "Count", type: "number" },
    { label: "Day", type: "date" },
    { label: "At", type: "datetime" },
  ] as const;
  const file = reportFile(columns, [
    ['=HYPERLINK("x")', "-5", "-3", "2026-12-29", "2026-12-28T20:00:00.000Z"],
    ["+91 98", "9007199254740993", "=1", null, null],
    ['a,"b"\r\nc', null, "2.50", null, null],
  ]);
  expect(file).toBe(
    "\uFEFF" +
      [
        '"\'=Name","Paid (₹)","Count","Day","At"',
        '"\'=HYPERLINK(""x"")",-0.05,-3,"2026-12-29","2026-12-29 01:30:00"',
        '"\'+91 98",90071992547409.93,"\'=1",,',
        '"a,""b""\r\nc",,2.50,,',
      ].join("\r\n"),
  );
});
