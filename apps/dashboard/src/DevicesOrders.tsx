import { useState } from "react";
import {
  Drawer,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
} from "@mui/material";
import {
  useGetDeviceBookingQuery,
  useListDeviceBookingsQuery,
  type GetDeviceBookingApiResponse,
} from "@rd/api-client";
import {
  Box,
  Button,
  EmptyState,
  ErrorState,
  KeyValueList,
  PaginationBar,
  Paper,
  Skeleton,
  Stack,
  StatusBadge,
  Typography,
  formatDateTime,
  formatInr,
  tabularNumerals,
} from "@rd/ui";

const shortTracking = (value: string) => (value.length > 20 ? `${value.slice(0, 12)}…` : value);

type Status = GetDeviceBookingApiResponse["status"];
const statusLabels: Record<Status, string> = {
  pending: "Pending",
  failed: "Failed",
  booked: "Booked",
  dispatched: "Dispatched",
  delivered: "Delivered",
  cancelled: "Cancelled",
  refunded: "Refunded",
};
const badge = {
  pending: "pending",
  failed: "failed",
  booked: "info",
  dispatched: "info",
  delivered: "success",
  cancelled: "neutral",
  refunded: "reversed",
} as const satisfies Record<
  Status,
  "pending" | "failed" | "info" | "success" | "neutral" | "reversed"
>;

const BookingStatus = ({ status }: { status: Status }) => (
  <StatusBadge status={badge[status]} label={statusLabels[status]} />
);

function BookingDrawer({ id, close }: { id: string; close: () => void }) {
  const query = useGetDeviceBookingQuery({ id }, { refetchOnMountOrArgChange: true });
  const item = query.currentData;
  return (
    <Drawer
      anchor="right"
      open
      onClose={close}
      PaperProps={{
        role: "dialog",
        "aria-modal": true,
        "aria-labelledby": "booking-title",
        sx: { width: { xs: "100%", sm: 480 }, maxWidth: "100%" },
      }}
    >
      <Stack spacing={2} sx={{ p: { xs: 2, sm: 3 } }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Typography id="booking-title" component="h2" variant="h6">
            Booking details
          </Typography>
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <Button size="small" onClick={close} autoFocus>
            Close
          </Button>
        </Stack>
        {query.isError ? (
          <ErrorState title="Booking details unavailable" onRetry={query.refetch} />
        ) : item ? (
          <>
            <BookingStatus status={item.status} />
            {item.payment.reason && (
              <Typography color="error">Payment {item.payment.reason.code}</Typography>
            )}
            <KeyValueList
              rows={[
                { label: "Device", value: `${item.quantity} × ${item.model.name}` },
                { label: "Total paid", value: formatInr(item.total / 100) },
                { label: "Booking ID", value: item.id, copyText: item.id },
                { label: "Courier", value: item.courier ?? "—" },
                {
                  label: "Tracking number",
                  value: item.trackingNumber ?? "—",
                  copyText: item.trackingNumber ?? undefined,
                },
                {
                  label: "Delivery address",
                  value: [
                    item.address.recipient,
                    item.address.line1,
                    item.address.line2,
                    `${item.address.city}, ${item.address.state} ${item.address.postalCode}`,
                  ]
                    .filter(Boolean)
                    .join(", "),
                },
              ]}
            />
            <Box component="ol" aria-label="Booking history" sx={{ m: 0, pl: 2.5 }}>
              {item.events.map(({ status, at }) => (
                <li key={`${status}/${at}`}>
                  <Typography component="span" fontWeight={700}>
                    {statusLabels[status]}
                  </Typography>
                  <Typography component="span" color="text.secondary">
                    {" "}
                    · <time dateTime={at}>{formatDateTime(at)}</time>
                  </Typography>
                </li>
              ))}
            </Box>
          </>
        ) : (
          <Box role="status" aria-label="Loading booking details">
            <Skeleton sx={{ height: 150 }} />
          </Box>
        )}
      </Stack>
    </Drawer>
  );
}

export function DevicesOrders() {
  const [cursors, setCursors] = useState<string[]>([]);
  const [selected, setSelected] = useState<string>();
  const query = useListDeviceBookingsQuery(
    { cursor: cursors.at(-1) },
    { refetchOnMountOrArgChange: true, pollingInterval: 30_000 },
  );
  if (query.isError) return <ErrorState title="Bookings unavailable" onRetry={query.refetch} />;
  const page = query.currentData;
  if (!page)
    return (
      <Box role="status" aria-label="Loading bookings">
        <Skeleton sx={{ height: 180 }} />
      </Box>
    );
  return (
    <Paper variant="outlined" sx={{ p: { xs: 0.5, sm: 1.5 } }}>
      {page.items.length ? (
        <TableContainer>
          <Table size="small" aria-label="Device bookings">
            <TableHead>
              <TableRow>
                <TableCell>Device</TableCell>
                <TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>
                  Booked (IST)
                </TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right">Total</TableCell>
                <TableCell align="right">Action</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {page.items.map((item) => (
                <TableRow key={item.id} hover sx={{ height: 44 }}>
                  <TableCell component="th" scope="row">
                    {item.quantity} × {item.model.name}
                    {item.trackingNumber && (
                      <Typography
                        variant="caption"
                        display="block"
                        color="text.secondary"
                        title={item.trackingNumber}
                      >
                        {item.courier} · {shortTracking(item.trackingNumber)}
                      </Typography>
                    )}
                  </TableCell>
                  <TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>
                    <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time>
                  </TableCell>
                  <TableCell>
                    <BookingStatus status={item.status} />
                  </TableCell>
                  <TableCell align="right" sx={tabularNumerals}>
                    {formatInr(item.total / 100)}
                  </TableCell>
                  <TableCell align="right">
                    <Button
                      data-testid="device-orders-track"
                      size="small"
                      aria-haspopup="dialog"
                      aria-label={`Track booking ${item.id}`}
                      onClick={() => setSelected(item.id)}
                    >
                      Track
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      ) : (
        // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
        <EmptyState title="No device bookings yet">
          Book a device above and track its delivery here.
        </EmptyState>
      )}
      {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
      <PaginationBar
        page={cursors.length}
        rowsPerPage={10}
        rangeLabel={`Page ${cursors.length + 1}`}
        hasNext={Boolean(page.nextCursor)}
        onPageChange={(next) => {
          if (next < cursors.length) setCursors((previous) => previous.slice(0, next));
          else if (next > cursors.length && page.nextCursor)
            setCursors((previous) => [...previous, page.nextCursor!]);
        }}
        label="Device bookings pagination"
      />
      {selected && <BookingDrawer id={selected} close={() => setSelected(undefined)} />}
    </Paper>
  );
}
