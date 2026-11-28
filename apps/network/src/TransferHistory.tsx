import { useState } from "react";
import { Link } from "react-router-dom";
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
import {
  useListNetworkTransfersQuery,
  type GetNetworkTransferApiResponse as Transfer,
} from "@rd/api-client";
import { istToday } from "@rd/history";
import { Button, EmptyState, formatIst, Panel, Stack, StatusBadge, Typography } from "@rd/ui";
import { money, TransferResult } from "./TransferResult";

export function TransferHistory({
  kind,
  receivedOnly,
}: {
  kind: Transfer["kind"];
  receivedOnly: boolean;
}) {
  const today = istToday();
  const [direction, setDirection] = useState<Transfer["direction"]>();
  const [cursors, setCursors] = useState<string[]>([]);
  const [selected, setSelected] = useState<Transfer>();
  const query = useListNetworkTransfersQuery(
    {
      from: today,
      to: today,
      kind,
      direction: receivedOnly ? "received" : direction,
      cursor: cursors.at(-1),
    },
    { refetchOnMountOrArgChange: true, refetchOnFocus: true },
  );
  const next = query.currentData?.nextCursor;

  return (
    <Panel title={receivedOnly ? "Received credits" : "Transfer history"}>
      <Stack spacing={2}>
        <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
          <Button component={Link} to="/reports?service=network">
            All reports
          </Button>
          <Button onClick={() => void query.refetch()}>Refresh</Button>
          {!receivedOnly && (
            <TextField
              select
              label="Direction"
              size="small"
              value={direction ?? ""}
              sx={{ minWidth: 140 }}
              onChange={(event) => {
                setDirection((event.target.value || undefined) as typeof direction);
                setCursors([]);
              }}
            >
              <MenuItem value="">All transfers</MenuItem>
              <MenuItem value="sent">Sent</MenuItem>
              <MenuItem value="received">Received</MenuItem>
            </TextField>
          )}
        </Stack>
        {query.isError && (
          <EmptyState title="Transfer history unavailable">
            <Button onClick={() => void query.refetch()}>Retry</Button>
          </EmptyState>
        )}
        {!query.currentData && query.isFetching && (
          <Typography role="status">Loading transfers…</Typography>
        )}
        {query.currentData?.items.length === 0 && <EmptyState title="No transfers today" />}
        {!!query.currentData?.items.length && (
          <TableContainer>
            <Table size="small" aria-label="Network transfers">
              <TableHead>
                <TableRow>
                  <TableCell>Date</TableCell>
                  <TableCell>Agent</TableCell>
                  <TableCell align="right">Wallet amount</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {query.currentData.items.map((transfer) => (
                  <TableRow key={transfer.id}>
                    <TableCell>{formatIst(transfer.createdAt)}</TableCell>
                    <TableCell>
                      {transfer.counterparty.name ?? transfer.counterparty.id}
                      {transfer.counterparty.mobile && (
                        <Typography variant="caption" display="block">
                          {transfer.counterparty.mobile}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell align="right">
                      {transfer.direction === "received" ? "+" : "−"}
                      {money(transfer.total)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={transfer.status} />
                    </TableCell>
                    <TableCell>
                      <Button onClick={() => setSelected(transfer)}>
                        {transfer.status === "success" ? "Invoice" : "Details"}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
        {(next || cursors.length > 0) && (
          <Stack direction="row" justifyContent="flex-end">
            <Button disabled={!cursors.length} onClick={() => setCursors(cursors.slice(0, -1))}>
              Previous
            </Button>
            <Button disabled={!next} onClick={() => next && setCursors([...cursors, next])}>
              Next
            </Button>
          </Stack>
        )}
        {selected && (
          <TransferResult
            initial={selected}
            invoice={selected.status === "success"}
            onClose={() => {
              setSelected(undefined);
              void query.refetch();
            }}
          />
        )}
      </Stack>
    </Panel>
  );
}
