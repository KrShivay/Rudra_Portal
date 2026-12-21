import { useHistoryMessages } from "./i18n";
import { useState, type ReactNode } from "react";
import {
  Box,
  CircularProgress,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import { Button, EmptyState, KeyValueList, Panel, Stack, Typography } from "@rd/ui";
import { useIstToday } from "./dates";
import { CursorPaginationBar } from "./CursorPaginationBar";

export type PaymentReportColumn<T> = {
  key: string;
  label: string;
  align?: "right";
  render: (item: T) => ReactNode;
};

export type PaymentReportStatusOption<TStatus extends string> = {
  value: TStatus;
  label: string;
};

export type PaymentReportQueryResult<T> = {
  currentData?: { items: readonly T[]; nextCursor: string | null };
  isError: boolean;
  isFetching: boolean;
  refetch: () => unknown;
};

export type PaymentReportsProps<T extends { id: string }, TStatus extends string = string> = {
  testId?: string;
  title: string;
  tableLabel: string;
  statuses?: readonly PaymentReportStatusOption<TStatus>[];
  columns: readonly PaymentReportColumn<T>[];
  useQuery: (
    arg: { from: string; to: string; limit: number; cursor?: string },
    options: { refetchOnMountOrArgChange: boolean; refetchOnFocus: boolean },
  ) => PaymentReportQueryResult<T>;
  renderAction: (item: T, open: (item: T) => void) => ReactNode;
  renderDetail: (item: T, actions: { close: () => void; refetch: () => void }) => ReactNode;
  emptyTitle?: string;
  unavailableTitle?: string;
  loadingText?: string;
};

/** Shared Today payment list with cursor paging and detail dialog. */
export function PaymentReports<T extends { id: string }, TStatus extends string = string>({
  testId,
  title,
  tableLabel,
  columns,
  useQuery,
  renderAction,
  renderDetail,
  emptyTitle,
  unavailableTitle,
  loadingText,
}: PaymentReportsProps<T, TStatus>) {
  const msg = useHistoryMessages();
  const today = useIstToday();
  const mobile = useMediaQuery(useTheme().breakpoints.down("sm"));
  const [limit, setLimit] = useState(mobile ? 10 : 25);
  const [cursors, setCursors] = useState<string[]>([]);
  const [selected, setSelected] = useState<T>();
  const query = useQuery(
    {
      from: today,
      to: today,
      limit,
      cursor: cursors.at(-1),
    },
    { refetchOnMountOrArgChange: true, refetchOnFocus: true },
  );
  const next = query.currentData?.nextCursor;
  const rows = query.currentData?.items ?? [];
  const refresh = () => void query.refetch();
  const refreshing = Boolean(query.currentData && query.isFetching);
  const mobileSummary = columns.filter(({ key }) =>
    ["createdAt", "amount", "status"].includes(key),
  );
  const details = columns.filter((column) => !mobileSummary.includes(column));

  return (
    <Panel title={title} testId={testId}>
      <Stack spacing={2}>
        <Stack direction={{ xs: "column", sm: "row" }} gap={1}>
          <Button
            testId={testId && `${testId}-refresh`}
            onClick={refresh}
            disabled={query.isFetching}
            aria-busy={refreshing || undefined}
            startIcon={refreshing ? <CircularProgress size={14} color="inherit" /> : undefined}
          >
            {refreshing ? msg.refreshing : msg.refresh}
          </Button>
        </Stack>
        {query.isError && (
          <EmptyState
            testId={testId && `${testId}-error`}
            title={unavailableTitle ?? msg.paymentsUnavailable}
            description={msg.retryPayments}
            action={
              <Button testId={testId && `${testId}-retry`} onClick={refresh}>
                {msg.retry}
              </Button>
            }
          />
        )}
        {!query.currentData && query.isFetching && (
          <Typography role="status" data-testid={testId && `${testId}-loading`}>
            {loadingText ?? msg.loadingPayments}
          </Typography>
        )}
        {query.currentData?.items.length === 0 && (
          <EmptyState
            testId={testId && `${testId}-empty`}
            title={emptyTitle ?? msg.noPaymentsToday}
            description={msg.checkNewPayments}
            action={
              <Button
                testId={testId && `${testId}-refresh-empty`}
                onClick={refresh}
                disabled={query.isFetching}
              >
                {msg.checkPayments}
              </Button>
            }
          />
        )}
        {rows.length > 0 &&
          (mobile ? (
            <Stack
              component="ul"
              data-testid={testId && `${testId}-list`}
              aria-label={tableLabel}
              tabIndex={0}
              sx={{
                listStyle: "none",
                m: 0,
                p: 0,
                maxHeight: "min(28rem, 55dvh)",
                overflowY: "auto",
              }}
            >
              {rows.map((payment) => (
                <Box
                  component="li"
                  key={payment.id}
                  data-testid={testId && `${testId}-row-${payment.id}`}
                  sx={{ py: 0.75, "& + &": { borderTop: 1, borderColor: "divider" } }}
                >
                  <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
                    {mobileSummary.map((column) => (
                      <Typography key={column.key} component="span" variant="body2">
                        {column.render(payment)}
                      </Typography>
                    ))}
                  </Stack>
                  <Stack
                    direction="row"
                    alignItems="start"
                    justifyContent="space-between"
                    gap={0.5}
                  >
                    <Box component="details" sx={{ flex: 1, minWidth: 0 }}>
                      <Box
                        component="summary"
                        data-testid={testId && `${testId}-expand-${payment.id}`}
                        sx={{
                          alignContent: "center",
                          minHeight: 44,
                          cursor: "pointer",
                          color: "var(--rd-fx-brand-text)",
                        }}
                      >
                        {msg.details}
                      </Box>
                      <KeyValueList
                        rows={details.map((column) => ({
                          label: column.label,
                          value: column.render(payment),
                        }))}
                      />
                    </Box>
                    <Box sx={{ "& .MuiButton-root": { minHeight: 44 } }}>
                      {renderAction(payment, setSelected)}
                    </Box>
                  </Stack>
                </Box>
              ))}
            </Stack>
          ) : (
            <TableContainer>
              <Table size="small" aria-label={tableLabel} data-testid={testId && `${testId}-list`}>
                <TableHead>
                  <TableRow>
                    {columns.map((column) => (
                      <TableCell key={column.key} align={column.align}>
                        {column.label}
                      </TableCell>
                    ))}
                    <TableCell>{msg.action}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map((payment) => (
                    <TableRow
                      key={payment.id}
                      data-testid={testId && `${testId}-row-${payment.id}`}
                    >
                      {columns.map((column) => (
                        <TableCell
                          key={column.key}
                          align={column.align}
                          sx={{ maxWidth: "16rem", overflowWrap: "anywhere" }}
                        >
                          {column.render(payment)}
                        </TableCell>
                      ))}
                      <TableCell>{renderAction(payment, setSelected)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          ))}
        {(query.currentData || cursors.length > 0) && (
          <CursorPaginationBar
            testId={testId && `${testId}-pagination`}
            page={cursors.length + 1}
            limit={limit}
            rows={rows.length}
            total={query.currentData && !next ? cursors.length * limit + rows.length : undefined}
            hasNext={Boolean(next)}
            onNext={() => next && setCursors([...cursors, next])}
            onPrevious={() => setCursors(cursors.slice(0, -1))}
            onLimitChange={(size) => {
              setLimit(size);
              setCursors([]);
            }}
          />
        )}
        {selected &&
          renderDetail(selected, {
            close: () => setSelected(undefined),
            refetch: () => void query.refetch(),
          })}
      </Stack>
    </Panel>
  );
}
