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
  useMediaQuery,
  useTheme,
} from "@mui/material";
import {
  useListNetworkTransfersQuery,
  type GetNetworkTransferApiResponse as Transfer,
} from "@rd/api-client";
import { istToday } from "@rd/history";
import {
  Box,
  Button,
  EmptyState,
  fieldWidth,
  formatDateTime,
  Panel,
  Paper,
  Stack,
  tabularNumerals,
  Typography,
} from "@rd/ui";
import { money, TransferResult } from "./TransferResult";

export function TransferHistory({
  kind,
  receivedOnly,
}: {
  kind: Transfer["kind"];
  receivedOnly: boolean;
}) {
  const mobile = useMediaQuery(useTheme().breakpoints.down("sm"));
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
          <Button onClick={() => void query.refetch()}>
            {query.isFetching ? "Refreshing…" : "Refresh"}
          </Button>
          {!receivedOnly && (
            <TextField
              select
              label="Direction"
              size="small"
              value={direction ?? ""}
              sx={{ minWidth: 140, maxWidth: fieldWidth.ifsc }}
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
          <EmptyState
            title="Transfer history unavailable"
            description="Could not load today's network transfers."
            actionLabel="Retry"
            onAction={() => void query.refetch()}
          />
        )}
        {!query.currentData && query.isFetching && (
          <Typography role="status">Loading transfers…</Typography>
        )}
        {query.currentData?.items.length === 0 && (
          <EmptyState
            title="No transfers today"
            description={
              direction
                ? "Try clearing the direction filter to see all transfers."
                : "Today's network transfers will appear here."
            }
            actionLabel={direction ? "All transfers" : undefined}
            onAction={
              direction
                ? () => {
                    setDirection(undefined);
                    setCursors([]);
                  }
                : undefined
            }
          />
        )}
        {!!query.currentData?.items.length &&
          (mobile ? (
            <Stack component="ul" spacing={1.5} sx={{ listStyle: "none", m: 0, p: 0 }}>
              {query.currentData.items.map((transfer) => (
                <Paper
                  component="li"
                  key={transfer.id}
                  variant="outlined"
                  sx={{ p: 1.5, minWidth: 0 }}
                >
                  <Stack spacing={1}>
                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      gap={1}
                    >
                      <Typography variant="subtitle2" sx={tabularNumerals}>
                        {transfer.direction === "received" ? "+" : "−"}
                        {money(transfer.total)}
                      </Typography>
                    </Stack>
                    <Box>
                      <Typography variant="body2">
                        {transfer.counterparty.name ?? transfer.counterparty.id}
                        {transfer.counterparty.mobile ? ` · ${transfer.counterparty.mobile}` : ""}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block">
                        {formatDateTime(transfer.createdAt)}
                      </Typography>
                    </Box>
                    <Stack direction="row" justifyContent="flex-end">
                      <Button size="small" onClick={() => setSelected(transfer)}>
                        {transfer.status === "success" ? "Invoice" : "Details"}
                      </Button>
                    </Stack>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          ) : (
            <TableContainer>
              <Table size="small" aria-label="Network transfers">
                <TableHead>
                  <TableRow>
                    <TableCell>Date</TableCell>
                    <TableCell>Agent</TableCell>
                    <TableCell align="right">Wallet amount</TableCell>
                    <TableCell>Action</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {query.currentData.items.map((transfer) => (
                    <TableRow key={transfer.id}>
                      <TableCell>{formatDateTime(transfer.createdAt)}</TableCell>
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
                        <Button onClick={() => setSelected(transfer)}>
                          {transfer.status === "success" ? "Invoice" : "Details"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ))}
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
