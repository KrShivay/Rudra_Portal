import { useLocation, useSearchParams } from "react-router-dom";
import { lazy, Suspense, useState } from "react";
import { useListDeviceCatalogueQuery } from "@rd/api-client";
import { isEarlierPaymentsView, useLanguage, useSession } from "@rd/platform";
import {
  Box,
  Button,
  Chip,
  EmptyState,
  ErrorState,
  PageHeader,
  Paper,
  Skeleton,
  Stack,
  Typography,
  formatInr,
  tabularNumerals,
  useToast,
} from "@rd/ui";
import { DevicesBooking, type DeviceModel } from "./DevicesBooking";
import { DevicesOrders } from "./DevicesOrders";
import { deviceStatusMessages } from "./device-status-messages";

const Subscription = lazy(() => import("./DevicesSubscription"));
const Dispatch = lazy(() => import("./DevicesDispatch"));

const kinds = { rd: "RD device", matm: "mATM" } as const;
const money = (paise: number) => formatInr(paise / 100);

function ModelCard({ model, onBook }: { model: DeviceModel; onBook: () => void }) {
  const { subscription } = model;
  return (
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Stack spacing={1} sx={{ height: "100%" }}>
        <Stack direction="row" justifyContent="space-between" alignItems="start" gap={1}>
          <Typography component="h3" variant="h6">
            {model.name}
          </Typography>
          <Chip size="small" label={kinds[model.kind]} />
        </Stack>
        <Box
          component="dl"
          sx={{ m: 0, display: "grid", gridTemplateColumns: "1fr auto", gap: 0.5 }}
        >
          <dt>Device price</dt>
          <Typography component="dd" sx={{ m: 0, ...tabularNumerals }}>
            {money(model.price)}
          </Typography>
          {model.deposit > 0 && (
            <>
              <dt>Refundable deposit</dt>
              <Typography component="dd" sx={{ m: 0, ...tabularNumerals }}>
                {money(model.deposit)}
              </Typography>
            </>
          )}
          {subscription && (
            <>
              <dt>
                {subscription.name} ({subscription.durationMonths} months)
              </dt>
              <Typography component="dd" sx={{ m: 0, ...tabularNumerals }}>
                {money(subscription.price)}
              </Typography>
            </>
          )}
          <dt>GST</dt>
          <Typography component="dd" sx={{ m: 0, ...tabularNumerals }}>
            {money(model.gst)}
          </Typography>
          <Typography component="dt" fontWeight={700}>
            Total per unit
          </Typography>
          <Typography component="dd" fontWeight={700} sx={{ m: 0, ...tabularNumerals }}>
            {money(model.total)}
          </Typography>
        </Box>
        <Box sx={{ flexGrow: 1 }} />
        <Button
          data-testid="devices-book"
          variant="contained"
          disabled={!model.available}
          aria-label={`Book ${model.name}`}
          onClick={onBook}
        >
          {model.available ? "Book" : "Unavailable"}
        </Button>
      </Stack>
    </Paper>
  );
}

export function Component() {
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const earlierOnly = isEarlierPaymentsView(pathname, params);
  const catalogue = useListDeviceCatalogueQuery(undefined, {
    refetchOnMountOrArgChange: true,
    skip: earlierOnly,
  });
  const [model, setModel] = useState<DeviceModel>();
  const { notify } = useToast();
  const session = useSession();
  const distributor = session.status === "active" && session.agent.role === "distributor";
  const { language } = useLanguage();
  const msg = deviceStatusMessages[language];
  const [tab, setTab] = useState<"booking" | "orders" | "subscription" | "dispatch">("booking");
  const [openedDispatch, setOpenedDispatch] = useState(false);

  if (earlierOnly)
    return (
      <Stack spacing={3} data-testid="devices-earlier">
        <PageHeader title="Device booking" />
        <DevicesOrders />
      </Stack>
    );

  return (
    <Stack spacing={3}>
      <PageHeader
        title="Device booking"
        description="Book RD fingerprint scanners and mATM devices for AePS and track their delivery."
      />
      <Stack direction="row" flexWrap="wrap" gap={1}>
        {(["booking", "orders", "subscription", ...(distributor ? ["dispatch"] : [])] as const).map(
          (item) => {
            const name = item as typeof tab;
            return (
              <Button
                key={name}
                data-testid={`devices-${name}-tab`}
                aria-pressed={tab === name}
                variant={tab === name ? "contained" : "outlined"}
                onClick={() => {
                  setTab(name);
                  if (name === "dispatch") setOpenedDispatch(true);
                }}
              >
                {msg[name]}
              </Button>
            );
          },
        )}
      </Stack>
      {tab === "booking" && (
        <Stack spacing={1.5} component="section" aria-labelledby="device-models">
          <Typography id="device-models" component="h2" variant="h3">
            Devices
          </Typography>
          {catalogue.isError ? (
            <ErrorState title="Devices unavailable" onRetry={catalogue.refetch} />
          ) : !catalogue.currentData ? (
            <Box role="status" aria-label="Loading devices">
              <Skeleton sx={{ height: 200 }} />
            </Box>
          ) : catalogue.currentData.items.length ? (
            <Box
              sx={{
                display: "grid",
                gap: 2,
                gridTemplateColumns: { xs: "1fr", md: "repeat(auto-fill, minmax(280px, 1fr))" },
              }}
            >
              {catalogue.currentData.items.map((item) => (
                <ModelCard key={item.id} model={item} onBook={() => setModel(item)} />
              ))}
            </Box>
          ) : (
            // eslint-disable-next-line rd/require-test-id -- Preserved from dashboard DevicesPage.
            <EmptyState title="No devices on sale">Check back later.</EmptyState>
          )}
        </Stack>
      )}
      {(tab === "booking" || tab === "orders") && (
        <Stack spacing={1.5} component="section" aria-labelledby="device-orders">
          <Typography id="device-orders" component="h2" variant="h3">
            My bookings
          </Typography>
          <DevicesOrders />
        </Stack>
      )}
      {tab === "subscription" && (
        <Suspense fallback={<Skeleton data-testid="devices-subscription-loading" />}>
          <Subscription />
        </Suspense>
      )}
      {openedDispatch && distributor && (
        <Box hidden={tab !== "dispatch"}>
          <Suspense fallback={<Skeleton data-testid="devices-dispatch-loading" />}>
            <Dispatch active={tab === "dispatch"} />
          </Suspense>
        </Box>
      )}
      {model && (
        <DevicesBooking
          model={model}
          onClose={() => setModel(undefined)}
          onBooked={(booking) => {
            setModel(undefined);
            notify({
              severity: booking.status === "failed" ? "error" : "success",
              message:
                booking.message ??
                (booking.status === "failed"
                  ? `Booking failed${booking.payment.reason ? `: ${booking.payment.reason.code}` : ""}`
                  : booking.status === "pending"
                    ? "Booking is processing. Its status will update here."
                    : `Booked ${booking.quantity} × ${booking.model.name}`),
            });
          }}
        />
      )}
    </Stack>
  );
}
