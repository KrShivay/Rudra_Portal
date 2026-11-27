import { useState, type FormEvent } from "react";
import {
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
} from "@mui/material";
import { useListInsuranceRenewalsQuery, type ListInsuranceRenewalsApiArg } from "@rd/api-client";
import { Button, EmptyState, formatIst, Panel, Stack, StatusBadge, Typography } from "@rd/ui";
import { money } from "./payment";

const labels = {
  due: { label: "Due", tone: "pending" },
  overdue: { label: "Overdue", tone: "failed" },
  renewed: { label: "Renewed", tone: "success" },
} as const;
type Status = ListInsuranceRenewalsApiArg["body"]["status"];

export function Renewals() {
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status>();
  const [cursors, setCursors] = useState<string[]>([]);
  const query = useListInsuranceRenewalsQuery(
    {
      body: { search: search || undefined, status, cursor: cursors.at(-1), limit: 25 },
    },
    { refetchOnMountOrArgChange: true },
  );
  const data = query.currentData;
  const next = data?.nextCursor;

  function apply(event: FormEvent) {
    event.preventDefault();
    setSearch(draft.trim());
    setCursors([]);
  }

  return (
    <Panel title="Customer insurance renewals">
      <Stack spacing={2}>
        <Stack component="form" onSubmit={apply} direction={{ xs: "column", sm: "row" }} gap={1}>
          <TextField
            label="Search renewals"
            size="small"
            value={draft}
            autoComplete="off"
            inputProps={{ maxLength: 100 }}
            onChange={(event) => setDraft(event.target.value)}
          />
          <TextField
            select
            label="Status"
            size="small"
            value={status ?? ""}
            sx={{ minWidth: 160 }}
            onChange={(event) => {
              setStatus((event.target.value || undefined) as Status);
              setCursors([]);
            }}
          >
            <MenuItem value="">All statuses</MenuItem>
            {Object.entries(labels).map(([key, { label }]) => (
              <MenuItem value={key} key={key}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          <Button type="submit">Search</Button>
        </Stack>
        {query.isError ? (
          <EmptyState title="Renewals unavailable">
            <Button onClick={() => void query.refetch()}>Retry</Button>
          </EmptyState>
        ) : !data ? (
          <Typography role="status">Loading renewals…</Typography>
        ) : (
          <>
            <Typography variant="body2" color="text.secondary">
              Last updated {formatIst(data.updatedAt)}
            </Typography>
            {data.items.length === 0 ? (
              <EmptyState title="No matching renewals" />
            ) : (
              <TableContainer>
                <Table size="small" aria-label="Insurance renewal report">
                  <TableHead>
                    <TableRow>
                      <TableCell>Policy number</TableCell>
                      <TableCell>Policyholder</TableCell>
                      <TableCell>Product</TableCell>
                      <TableCell>Due date</TableCell>
                      <TableCell align="right">Premium</TableCell>
                      <TableCell>Status</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {data.items.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>{row.policyNumber}</TableCell>
                        <TableCell>{row.holderName}</TableCell>
                        <TableCell>{row.product}</TableCell>
                        <TableCell>{row.dueDate}</TableCell>
                        <TableCell align="right">{money(row.amount)}</TableCell>
                        <TableCell>
                          <StatusBadge
                            status={labels[row.status].tone}
                            label={labels[row.status].label}
                          />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
            {(cursors.length > 0 || next) && (
              <Stack direction="row" justifyContent="flex-end">
                <Button disabled={!cursors.length} onClick={() => setCursors(cursors.slice(0, -1))}>
                  Previous
                </Button>
                <Button disabled={!next} onClick={() => next && setCursors([...cursors, next])}>
                  Next
                </Button>
              </Stack>
            )}
          </>
        )}
      </Stack>
    </Panel>
  );
}
