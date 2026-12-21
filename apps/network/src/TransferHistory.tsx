import { useState, type HTMLAttributes } from "react";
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
import { useLanguage } from "@rd/platform";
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
import { networkMessages } from "./messages";
import { money, TransferResult } from "./TransferResult";

export function TransferHistory({
  kind,
  receivedOnly,
}: {
  kind: Transfer["kind"];
  receivedOnly: boolean;
}) {
  const { language } = useLanguage();
  const msg = networkMessages[language];
  const reversal = kind === "reversal";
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
    <Panel
      title={
        reversal ? msg.reversalHistory : receivedOnly ? "Received credits" : "Transfer history"
      }
    >
      <Stack spacing={2} data-testid="network-history">
        <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
          <Button
            data-testid="network-history-reports"
            component={Link}
            to="/reports?service=network"
          >
            {reversal ? msg.allReports : "All reports"}
          </Button>
          <Button data-testid="network-history-refresh" onClick={() => void query.refetch()}>
            {query.isFetching
              ? reversal
                ? msg.refreshing
                : "Refreshing…"
              : reversal
                ? msg.refresh
                : "Refresh"}
          </Button>
          {!receivedOnly && (
            <TextField
              SelectProps={{
                SelectDisplayProps: {
                  "data-testid": "network-history-direction-select",
                } as HTMLAttributes<HTMLDivElement>,
              }}
              select
              label={reversal ? msg.direction : "Direction"}
              data-testid="network-history-direction"
              size="small"
              value={direction ?? ""}
              sx={{ minWidth: 140, maxWidth: fieldWidth.ifsc }}
              onChange={(event) => {
                setDirection((event.target.value || undefined) as typeof direction);
                setCursors([]);
              }}
            >
              <MenuItem value="" data-testid="network-history-direction-all">
                {reversal ? msg.allDirections : "All transfers"}
              </MenuItem>
              <MenuItem value="sent" data-testid="network-history-direction-sent">
                {reversal ? msg.sent : "Sent"}
              </MenuItem>
              <MenuItem value="received" data-testid="network-history-direction-received">
                {reversal ? msg.received : "Received"}
              </MenuItem>
            </TextField>
          )}
        </Stack>
        {query.isError && (
          <EmptyState
            title={reversal ? msg.reversalHistoryError : "Transfer history unavailable"}
            description={reversal ? undefined : "Could not load today's network transfers."}
            actionLabel={reversal ? msg.refresh : "Retry"}
            testId="network-history-error"
            onAction={() => void query.refetch()}
          />
        )}
        {!query.currentData && query.isFetching && (
          <Typography role="status" data-testid="network-history-loading">
            {reversal ? msg.loadingReversals : "Loading transfers…"}
          </Typography>
        )}
        {query.currentData?.items.length === 0 && (
          <EmptyState
            title={reversal ? msg.noReversals : "No transfers today"}
            testId="network-history-empty"
            description={
              reversal
                ? undefined
                : direction
                  ? "Try clearing the direction filter to see all transfers."
                  : "Today's network transfers will appear here."
            }
            actionLabel={direction ? (reversal ? msg.allDirections : "All transfers") : undefined}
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
            <Stack
              component="ul"
              data-testid="network-history-list"
              spacing={1.5}
              sx={{ listStyle: "none", m: 0, p: 0 }}
            >
              {query.currentData.items.map((transfer) => (
                <Paper
                  component="li"
                  key={transfer.id}
                  data-testid={`network-history-row-${transfer.id}`}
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
                      <Button
                        size="small"
                        data-testid={`network-history-details-${transfer.id}`}
                        onClick={() => setSelected(transfer)}
                      >
                        {transfer.status === "success"
                          ? reversal
                            ? msg.invoice
                            : "Invoice"
                          : reversal
                            ? msg.details
                            : "Details"}
                      </Button>
                    </Stack>
                  </Stack>
                </Paper>
              ))}
            </Stack>
          ) : (
            <TableContainer>
              <Table
                data-testid="network-history-list"
                size="small"
                aria-label={reversal ? msg.reversalHistory : "Network transfers"}
              >
                <TableHead>
                  <TableRow>
                    <TableCell>{reversal ? msg.date : "Date"}</TableCell>
                    <TableCell>{reversal ? msg.member : "Agent"}</TableCell>
                    <TableCell align="right">
                      {reversal ? msg.walletAmount : "Wallet amount"}
                    </TableCell>
                    <TableCell>{reversal ? msg.action : "Action"}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {query.currentData.items.map((transfer) => (
                    <TableRow key={transfer.id} data-testid={`network-history-row-${transfer.id}`}>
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
                        <Button
                          data-testid={`network-history-details-${transfer.id}`}
                          onClick={() => setSelected(transfer)}
                        >
                          {transfer.status === "success"
                            ? reversal
                              ? msg.invoice
                              : "Invoice"
                            : reversal
                              ? msg.details
                              : "Details"}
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
            <Button
              data-testid="network-history-previous"
              disabled={!cursors.length}
              onClick={() => setCursors(cursors.slice(0, -1))}
            >
              {reversal ? msg.previous : "Previous"}
            </Button>
            <Button
              data-testid="network-history-next"
              disabled={!next}
              onClick={() => next && setCursors([...cursors, next])}
            >
              {reversal ? msg.next : "Next"}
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
