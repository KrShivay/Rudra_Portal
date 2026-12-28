/** Blank lines are kept, so the index of a row plus one is its row number in the file. */
export function parseCsv(
  input: string,
): { ok: true; rows: string[][] } | { ok: false; errorRow: number };
export function formatCsvCell(value: string): string;
export function formatCsvRow(cells: readonly string[]): string;
