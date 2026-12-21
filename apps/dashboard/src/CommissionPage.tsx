import { Table, TableBody, TableCell, TableContainer, TableHead, TableRow } from "@mui/material";
import {
  useGetCommissionEarningsQuery,
  useGetCommissionPlanQuery,
  type GetCommissionEarningsApiArg,
  type GetCommissionPlanApiResponse,
} from "@rd/api-client";
import { useSession } from "@rd/platform";
import {
  Box,
  EmptyState,
  ErrorState,
  PageHeader,
  Panel,
  Skeleton,
  Stack,
  StatCard,
  Typography,
  formatInr,
  tabularNumerals,
} from "@rd/ui";
import { useDashboardReportFilters } from "./RefundsPageFilters";
import { services } from "./service-labels";

const periods = ["today", "thisMonth", "custom"] as const;
type Slab = GetCommissionPlanApiResponse["items"][number]["slabs"][number];
const money = (paise: number) => formatInr(paise / 100);

function rateText(rate: Slab["rate"]) {
  if (rate.type === "flat") return money(rate.amount);
  const percent = `${rate.basisPoints / 100}%`;
  const rateWithBase = rate.baseAmount ? `${money(rate.baseAmount)} + ${percent}` : percent;
  return rate.maxAmount === undefined
    ? rateWithBase
    : `${rateWithBase} (up to ${money(rate.maxAmount)})`;
}

function Earnings({ range }: { range: GetCommissionEarningsApiArg }) {
  const query = useGetCommissionEarningsQuery(range, { refetchOnMountOrArgChange: true });
  if (query.isError)
    return <ErrorState title="Commission earnings unavailable" onRetry={query.refetch} />;
  const earnings = query.currentData;
  if (!earnings) return <StatCard label="Total earned" loading />;
  return (
    <Stack spacing={1.5}>
      <StatCard label="Total earned" amount={earnings.earned / 100} />
      {earnings.items.length ? (
        <Panel title="Earnings by service" dense>
          <TableContainer>
            <Table
              size="small"
              aria-label="Earnings by service"
              data-testid="commission-earnings-list"
            >
              <TableHead>
                <TableRow>
                  <TableCell>Service</TableCell>
                  <TableCell align="right">Transactions</TableCell>
                  <TableCell align="right">Earned</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {earnings.items.map((item) => (
                  <TableRow
                    key={item.service}
                    hover
                    data-testid={`commission-earnings-row-${item.service}`}
                  >
                    <TableCell component="th" scope="row">
                      {services[item.service]}
                    </TableCell>
                    <TableCell align="right" sx={tabularNumerals}>
                      {item.transactionCount}
                    </TableCell>
                    <TableCell align="right" sx={tabularNumerals}>
                      {money(item.earned)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        </Panel>
      ) : (
        // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
        <EmptyState title="No commission earned in this date range" />
      )}
    </Stack>
  );
}

function CommissionPlan() {
  const query = useGetCommissionPlanQuery(undefined, { refetchOnMountOrArgChange: true });
  const plan = query.currentData;
  return (
    <Panel title="Commission and charges plan" dense>
      {query.isError ? (
        <ErrorState title="Commission plan unavailable" onRetry={query.refetch} />
      ) : !plan ? (
        <Box role="status" aria-label="Loading commission plan">
          <Skeleton sx={{ height: 220 }} />
        </Box>
      ) : plan.items.length ? (
        <Stack spacing={2}>
          {plan.items.map(({ service, label, slabs }) => (
            <Box key={`${service}/${label}`}>
              <Typography component="h3" variant="subtitle2" sx={{ mb: 0.5 }}>
                {label}
              </Typography>
              <TableContainer>
                <Table
                  size="small"
                  aria-label={`${label} slabs`}
                  data-testid={`commission-slabs-${service}`}
                >
                  <TableHead>
                    <TableRow>
                      <TableCell>Transaction amount</TableCell>
                      <TableCell align="right">Rate</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {slabs.map((slab) => (
                      <TableRow key={`${slab.minAmount}/${slab.maxAmount}/${slab.kind}`} hover>
                        <TableCell component="th" scope="row" sx={tabularNumerals}>
                          {slab.maxAmount === null
                            ? `${money(slab.minAmount)} and above`
                            : `${money(slab.minAmount)} – ${money(slab.maxAmount)}`}
                          {slab.gstNote && (
                            <Typography display="block" variant="caption" color="text.secondary">
                              {slab.gstNote}
                            </Typography>
                          )}
                          {slab.tdsNote && (
                            <Typography display="block" variant="caption" color="text.secondary">
                              {slab.tdsNote}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="right" sx={tabularNumerals}>
                          {rateText(slab.rate)}
                          <Typography display="block" variant="caption" color="text.secondary">
                            {slab.kind === "commission" ? "Commission" : "Charge"}
                            {" · "}
                            {slab.rate.type === "flat" ? "Flat" : "Percent"}
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            </Box>
          ))}
        </Stack>
      ) : (
        // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
        <EmptyState title="No commission or charge slabs available" />
      )}
    </Panel>
  );
}

export function Component() {
  const session = useSession();
  const { range, dates, panel } = useDashboardReportFilters("commission", periods);
  return (
    <Stack spacing={2} sx={{ minWidth: 0 }}>
      <PageHeader title="My commission" />
      {session.status === "active" && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "minmax(0, 2fr) minmax(0, 3fr)" },
            gap: 2,
            alignItems: "start",
          }}
        >
          <Stack spacing={1.5}>
            <Panel title="Commission earned" dense>
              {dates}
            </Panel>
            <Box {...panel}>{range && <Earnings range={range} />}</Box>
          </Stack>
          <CommissionPlan />
        </Box>
      )}
    </Stack>
  );
}
