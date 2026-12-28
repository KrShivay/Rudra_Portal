import { useId, useState, type ReactNode } from "react";
import { Menu, MenuItem, useMediaQuery, useTheme } from "@mui/material";
import KeyboardArrowDownOutlined from "@mui/icons-material/KeyboardArrowDownOutlined";
import { useLocation, useSearchParams } from "react-router-dom";
import { useGetPgConfigQuery, type GetPgConfigApiResponse } from "@rd/api-client";
import { isEarlierPaymentsView, useServiceOff, useSession } from "@rd/platform";
import { istToday } from "@rd/history";
import {
  Alert,
  Box,
  Button,
  SegmentedTabs,
  ServiceIcon,
  ServicePaymentHeader,
  Stack,
} from "@rd/ui";
import { AddFunds } from "./AddFunds";
import { CreditRequest } from "./CreditRequest";
import { InterFT } from "./InterFT";
import { IntraFT } from "./IntraFT";
import { TransferConfig } from "./TransferForm";
import { ImpsFlow } from "./imps/ImpsFlow";
import { Accounts } from "./Accounts";
import { Collect } from "./Collect";
import { PgLoad, usePgMessages } from "./PgForm";
import { PgReports } from "./PgReports";
import { QuickStats } from "./QuickStats";
import { SettleAccount } from "./SettleAccount";
import { ResumeCustomer, SettleNow } from "./SettleNow";
import { Today } from "./Today";
import { PgWallet } from "./Wallet";
import { validId } from "./pg";

const tabs = [
  { value: "dmp", message: "dmp" },
  { value: "vendor", message: "vendor" },
  { value: "collect", message: "settleNow" },
  { value: "later", message: "settleLater" },
  { value: "reports", message: "reports" },
  { value: "wallet", message: "wallet" },
  { value: "settle", message: "settleAccount" },
  { value: "accounts", message: "addAccount" },
  { value: "stats", message: "stats" },
  { value: "today", message: "today" },
  { value: "inter-ft", message: "inter" },
  { value: "intra-ft", message: "intra" },
  { value: "credit-request", message: "creditRequest" },
  { value: "add-funds", message: "topUp" },
] as const;

function EarlierPayments({ reports }: { reports: boolean }) {
  const [range, setRange] = useState(() => ({ from: istToday(), to: istToday() }));
  return reports ? <PgReports range={range} onRange={setRange} /> : <Today />;
}

export function PgAccess({ children }: { children: ReactNode }) {
  const msg = usePgMessages();
  const session = useSession();
  const off = useServiceOff();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  if (session.status === "loading") return <PgLoad />;
  if (
    !off &&
    session.status === "active" &&
    session.agent.entitlements.some((item) => item.enabled && item.serviceCode === "pg")
  )
    return children;
  return (
    <Stack spacing={2} data-testid="pg-access">
      <ServicePaymentHeader
        testId="pg-access-header"
        icon={<ServiceIcon name="card" />}
        navigation={null}
        title={msg.title}
        description={msg.description}
      />
      {isEarlierPaymentsView(pathname, params) ? (
        <EarlierPayments reports={params.get("tab") === "reports"} />
      ) : (
        <Alert data-testid="pg-unavailable" severity="info">
          {msg.unavailable}
        </Alert>
      )}
    </Stack>
  );
}

function WithConfig({ children }: { children: (config: GetPgConfigApiResponse) => ReactNode }) {
  const query = useGetPgConfigQuery();
  if (query.isError) return <PgLoad retry={() => void query.refetch()} />;
  return query.currentData ? children(query.currentData) : <PgLoad />;
}

const frequentTabValues = new Set<string>(["collect", "later", "dmp", "reports"]);
const primaryTabs = tabs.filter((item) => frequentTabValues.has(item.value));
const overflowTabs = tabs.filter((item) => !frequentTabValues.has(item.value));

function PgPage() {
  const msg = usePgMessages();
  const theme = useTheme();
  const compactNav = useMediaQuery(theme.breakpoints.down("md"));
  const [params, setParams] = useSearchParams();
  const [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null);
  const id = useId();
  const menuId = useId();
  const [reportRange, setReportRange] = useState(() => ({ from: istToday(), to: istToday() }));
  const tab = tabs.find((item) => item.value === params.get("tab"))?.value ?? "collect";
  const resume = params.get("customerId") ?? "";
  const activeOverflow = overflowTabs.find((item) => item.value === tab);
  const selectTab = (value: (typeof tabs)[number]["value"]) =>
    setParams(value === "collect" ? {} : { tab: value });
  return (
    <Stack spacing={2} data-testid="pg-screen">
      <ServicePaymentHeader
        testId="pg-header"
        icon={<ServiceIcon name="card" />}
        title={msg.title}
        description={msg.description}
        navigation={
          compactNav ? (
            <Stack
              component="nav"
              aria-label={msg.title}
              data-testid="pg-navigation"
              direction="row"
              flexWrap="wrap"
              gap={0.75}
              alignItems="center"
              sx={{ width: "100%" }}
            >
              {primaryTabs.map((item) => {
                const selected = tab === item.value;
                return (
                  <Button
                    key={item.value}
                    id={id + item.value}
                    data-testid={`pg-navigation-tab-${item.value}`}
                    variant="outlined"
                    size="small"
                    aria-current={selected ? "page" : undefined}
                    onClick={() => selectTab(item.value)}
                    sx={{
                      whiteSpace: "nowrap",
                      flexShrink: 0,
                      borderColor: selected ? "var(--rd-fx-brand-text)" : "var(--rd-fx-border)",
                      bgcolor: selected ? "var(--rd-fx-brand-soft)" : "var(--rd-fx-surface)",
                      color: selected ? "var(--rd-fx-brand-text)" : "var(--rd-fx-foreground)",
                      fontWeight: selected ? 600 : 500,
                      minHeight: 40,
                      px: 1.5,
                    }}
                  >
                    {msg[item.message]}
                  </Button>
                );
              })}
              <Button
                id={activeOverflow ? id + activeOverflow.value : undefined}
                data-testid="pg-navigation-more"
                variant="outlined"
                size="small"
                aria-haspopup="menu"
                aria-expanded={Boolean(moreAnchor)}
                aria-controls={moreAnchor ? menuId : undefined}
                aria-current={activeOverflow ? "page" : undefined}
                aria-label={
                  activeOverflow ? `${msg.more}: ${msg[activeOverflow.message]}` : msg.more
                }
                endIcon={<KeyboardArrowDownOutlined fontSize="small" />}
                onClick={(event) => setMoreAnchor(event.currentTarget)}
                sx={{
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                  borderColor: activeOverflow ? "var(--rd-fx-brand-text)" : "var(--rd-fx-border)",
                  bgcolor: activeOverflow ? "var(--rd-fx-brand-soft)" : "var(--rd-fx-surface)",
                  color: activeOverflow ? "var(--rd-fx-brand-text)" : "var(--rd-fx-foreground)",
                  fontWeight: activeOverflow ? 600 : 500,
                  minHeight: 40,
                  px: 1.5,
                }}
              >
                {activeOverflow ? `${msg.more}: ${msg[activeOverflow.message]}` : msg.more}
              </Button>
              <Menu
                id={menuId}
                data-testid="pg-navigation-menu"
                anchorEl={moreAnchor}
                open={Boolean(moreAnchor)}
                onClose={() => setMoreAnchor(null)}
                MenuListProps={{
                  "aria-label": msg.moreDestinations,
                }}
              >
                {overflowTabs.map((item) => (
                  <MenuItem
                    key={item.value}
                    selected={tab === item.value}
                    data-testid={`pg-navigation-tab-${item.value}`}
                    onClick={() => {
                      selectTab(item.value);
                      setMoreAnchor(null);
                    }}
                    sx={{ minHeight: 44 }}
                  >
                    {msg[item.message]}
                  </MenuItem>
                ))}
              </Menu>
            </Stack>
          ) : (
            <SegmentedTabs
              testId="pg-navigation"
              revealOptions
              label={msg.title}
              value={tab}
              onChange={selectTab}
              tabs={tabs.map((item) => ({
                value: item.value,
                label: msg[item.message],
                id: id + item.value,
                panelId: id,
              }))}
            />
          )
        }
      />
      <Box
        data-testid="pg-tab-panel"
        id={id}
        role="tabpanel"
        aria-labelledby={id + tab}
        sx={{ minWidth: 0 }}
      >
        {(tab === "dmp" || tab === "vendor") && (
          <TransferConfig>
            {(config) => (
              <ImpsFlow
                key={tab}
                config={config.imps}
                service={tab === "dmp" ? "SENDER_TRANSFER" : "VENDOR_TRANSFER"}
              />
            )}
          </TransferConfig>
        )}
        {tab === "intra-ft" && (
          <TransferConfig>{(config) => <IntraFT config={config.intra} />}</TransferConfig>
        )}
        {tab === "inter-ft" && (
          <TransferConfig>{(config) => <InterFT config={config.inter} />}</TransferConfig>
        )}
        {tab === "add-funds" && (
          <TransferConfig>{(config) => <AddFunds config={config.topUp} />}</TransferConfig>
        )}
        {tab === "credit-request" && <CreditRequest />}
        {tab === "collect" && (
          <WithConfig>
            {(config) =>
              validId(resume) ? (
                <ResumeCustomer key={resume} customerId={resume} config={config} />
              ) : (
                <SettleNow config={config} />
              )
            }
          </WithConfig>
        )}
        {tab === "later" && <WithConfig>{(config) => <Collect config={config} />}</WithConfig>}
        {tab === "wallet" && <PgWallet />}
        {tab === "settle" && (
          <WithConfig>{(config) => <SettleAccount config={config} />}</WithConfig>
        )}
        {tab === "accounts" && <Accounts />}
        {tab === "stats" && <QuickStats />}
        {tab === "today" && <Today />}
        {tab === "reports" && <PgReports range={reportRange} onRange={setReportRange} />}
      </Box>
    </Stack>
  );
}

export function Component() {
  return (
    <PgAccess>
      <PgPage />
    </PgAccess>
  );
}
