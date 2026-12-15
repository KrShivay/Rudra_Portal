import type { ReactNode } from "react";
import { Box } from "@rd/ui";

export function PgTable({
  label,
  rows,
  renderActions,
}: {
  label: string;
  rows: string[][];
  renderActions?: (index: number) => ReactNode;
}) {
  const [headers = [], ...data] = rows;
  return (
    <Box sx={{ overflowX: "auto" }} tabIndex={0} role="region" aria-label={label}>
      <Box
        component="table"
        aria-label={label}
        sx={{
          width: "100%",
          borderCollapse: "collapse",
          textAlign: "start",
          "& th, & td": {
            textAlign: "start",
            px: 2,
            py: 1,
            borderBottom: 1,
            borderColor: "divider",
          },
          "& th": { bgcolor: "var(--rd-fx-surface-raised)" },
          "& td": { overflowWrap: "anywhere" },
        }}
      >
        <thead>
          <tr>
            {headers.map((header, index) => (
              <th key={index} scope="col">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row, index) => (
            <tr key={index}>
              {headers.map((_, column) => (
                <td key={column}>
                  {row[column]}
                  {column === headers.length - 1 && renderActions?.(index + 1)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </Box>
    </Box>
  );
}
