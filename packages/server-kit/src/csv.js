/**
 * Strict RFC-4180-style CSV parser (adapted from admin/web/src/branch-csv.ts).
 * Strips an optional UTF-8 BOM, supports CRLF/LF/CR line endings and quoted fields,
 * and rejects malformed quoting with the 1-based row number.
 */
export function parseCsv(input) {
  const source = input.replace(/^\uFEFF/, "");
  const field = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|\r|\n|$)/y;
  /** @type {string[][]} */
  const rows = [];
  /** @type {string[]} */
  let row = [];

  while (field.lastIndex < source.length) {
    const match = field.exec(source);
    if (!match) {
      return { ok: false, errorRow: rows.length + 1 };
    }
    row.push((match[1]?.replace(/""/g, '"') ?? match[2]).trim());
    if (match[3] !== ",") {
      // Blank lines stay, so a row's index is its place in the file.
      rows.push(row);
      row = [];
    }
  }
  if (row.length) {
    rows.push([...row, ""]);
  }

  return { ok: true, rows };
}

const FORMULA_PREFIX = /^[=+\-@\t\r]/;

export function formatCsvCell(value) {
  const safe = FORMULA_PREFIX.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function formatCsvRow(cells) {
  return cells.map(formatCsvCell).join(",");
}
