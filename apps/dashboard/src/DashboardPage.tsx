import { lazy, Suspense, useEffect, useId, useState, type ReactNode } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import { Avatar, DialogActions, DialogContent, DialogTitle, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import AddOutlined from "@mui/icons-material/AddOutlined";
import {
  useGetDashboardSummaryQuery,
  useGetHomeQuery,
  type GetDashboardSummaryApiResponse,
  type GetHomeApiResponse,
} from "@rd/api-client";
import { istRange } from "@rd/history";
import {
  isRegistrableService,
  orderServices,
  usePlatformMessages,
  toggleServiceFavourite,
  useMaskedWalletBalance,
  useReadNoticeIds,
  useServiceFavourites,
  useSession,
  useLanguage,
  useSettledServiceMix,
  type OrderedServices,
} from "@rd/platform";
import {
  Alert,
  Amount,
  Box,
  Button,
  Dialog,
  EmptyState,
  GridViewOutlined,
  KpiTile,
  Link,
  MaskedBalance,
  PageHeader,
  Panel,
  Paper,
  ServiceIcon,
  Skeleton,
  Sparkline,
  Stack,
  Typography,
  formatInr,
  HomeBand,
  ServiceShortcuts,
} from "@rd/ui";
import { Delta } from "./Delta";
import { dashboardMessages } from "./messages";
import { count, dayLabel, noticeKind, percent, totalVolume } from "./home-format";
import { formatDateTime } from "./ist";
import { KycBanner } from "./KycBanner";
import { serviceIcons } from "./service-icons";
import { serviceLabel, shortServiceLabel } from "./service-labels";
import { useKeyShortcuts } from "./useKeyShortcuts";

type Home = GetHomeApiResponse;
type Notice = Home["notices"][number];
type Summary = GetDashboardSummaryApiResponse;
type ServiceTile = Home["tiles"][number] & { register?: boolean };

const loadHomeDetails = () => import(/* webpackChunkName: "history" */ "./HomeDetails");
const RecentTransactions = lazy(() =>
  loadHomeDetails().then(({ RecentTransactions }) => ({ default: RecentTransactions })),
);
const Notices = lazy(() => loadHomeDetails().then(({ Notices }) => ({ default: Notices })));
const VolumeChart = lazy(() =>
  loadHomeDetails().then(({ VolumeChart }) => ({ default: VolumeChart })),
);
const ServiceMix = lazy(() =>
  loadHomeDetails().then(({ ServiceMix }) => ({ default: ServiceMix })),
);

const serviceHistory = /^\/(recharge|bbps|dmt|aeps|credit)\/history\/?$/;
const descriptions = {
  recharge: "Recharge mobile or DTH",
  bbps: "Pay utility and other bills",
  bc: "Send money to a bank account",
  settlement: "Move funds to your bank",
  aeps: "Withdraw cash using Aadhaar",
  upi: "Withdraw cash by UPI QR",
  pg: "Accept card payments",
  insurance: "Pay premiums and renew policies",
  cms: "Collect cash payments",
  network: "Transfer to network agents",
} satisfies Record<ServiceTile["code"], string>;

const desktop = "@media (min-width: 1024px)";
const splitColumns = "minmax(0, 7fr) minmax(250px, 3fr)";
const splitGrid = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr)",
  [desktop]: { gridTemplateColumns: splitColumns },
  alignItems: "start",
  gap: 2,
};
const timeZone = "Asia/Kolkata";
const dateLabel = new Intl.DateTimeFormat("en-IN", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone,
});
const istHour = new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone });
const bandLink = { color: "var(--rd-fx-band-link)", fontWeight: 600 };

function Retry({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <Stack alignItems="center" gap={1}>
      <Typography variant="body2">{title}</Typography>
      {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
      <Button size="small" variant="outlined" color="inherit" onClick={onRetry}>
        Retry
      </Button>
    </Stack>
  );
}

function Balance({
  walletState,
  compact,
}: {
  walletState: ReturnType<typeof useMaskedWalletBalance>;
  compact?: boolean;
}) {
  return (
    <Box
      sx={{
        minWidth: 0,
        position: "relative",
        ...(compact && {
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 1,
          "& > section": {
            flex: "1 1 auto",
            p: 0,
            gap: 0,
            border: 0,
            backgroundImage: "none",
            "& > div": {
              fontSize: "clamp(1.375rem, 8vw, 2rem)",
              lineHeight: 1.2,
              overflow: "hidden",
              textOverflow: "ellipsis",
              "& > span": { display: "inline" },
            },
          },
        }),
      }}
    >
      <KpiTile
        label="Wallet balance"
        tone="band"
        value={
          walletState.isError ? (
            <Retry title="Balance unavailable" onRetry={walletState.refresh} />
          ) : walletState.isLoading ? (
            <Box role="status" aria-label="Loading balance">
              <Skeleton
                sx={{ width: "65%", height: 24, bgcolor: "var(--rd-fx-band-tile-border)" }}
              />
            </Box>
          ) : (
            <MaskedBalance
              testId="home-wallet"
              amount={walletState.available}
              revealed={walletState.revealed}
              onToggle={walletState.toggle}
              onRefresh={walletState.refresh}
              refreshing={walletState.refreshing}
              variant="hero"
            />
          )
        }
        delta={
          !walletState.isLoading && !walletState.isError && !compact ? (
            <Stack direction="row" gap={1} flexWrap="wrap">
              <span>
                Held{" "}
                {walletState.revealed && walletState.held !== undefined
                  ? formatInr(walletState.held / 100)
                  : "₹ ••••"}
              </span>
              <Link component={RouterLink} to="/credit" sx={bandLink}>
                Load wallet
              </Link>
            </Stack>
          ) : undefined
        }
      />
      <Button
        data-testid="home-add-money"
        component={RouterLink}
        to="/credit"
        size="small"
        startIcon={<AddOutlined />}
        aria-label={compact ? "Add money" : undefined}
        data-band-add
        sx={
          compact
            ? {
                minWidth: 0,
                minHeight: 44,
                flexShrink: 0,
                px: 1.5,
                borderRadius: "var(--rd-fx-radius-pill)",
                bgcolor: "var(--rd-p-navigation-active-text)",
                color: "var(--rd-fx-band)",
                "&:hover": { bgcolor: "var(--rd-fx-band-link)" },
              }
            : undefined
        }
      >
        {compact ? "Add" : "Add money"}
      </Button>
    </Box>
  );
}

const kpiLabels = ["Today's volume", "Transactions today"] as const;

function ActivityCards({ summary }: { summary: ReturnType<typeof useGetDashboardSummaryQuery> }) {
  if (summary.isError || !summary.data) {
    return kpiLabels.map((label) => (
      <KpiTile
        key={label}
        label={label}
        tone="band"
        value={
          summary.isError ? (
            <Retry title="Unavailable" onRetry={summary.refetch} />
          ) : (
            <Box role="status" aria-label={`Loading ${label.toLowerCase()}`}>
              <Skeleton sx={{ bgcolor: "var(--rd-fx-band-tile-border)" }} />
            </Box>
          )
        }
      />
    ));
  }

  const { today, yesterday, last7Days }: Summary = summary.data;
  const average = last7Days.length ? totalVolume(last7Days) / last7Days.length : 0;
  const volumeChange = today.volume - average;
  const countChange = today.count - yesterday.count;
  const hasActivity = last7Days.some((day) => day.count > 0);
  const dayLabels = last7Days.map(({ date }) =>
    dayLabel.format(new Date(`${date}T12:00:00+05:30`)),
  );
  return (
    <>
      <KpiTile
        tone="band"
        label={kpiLabels[0]}
        value={<Amount value={today.volume / 100} variant="hero" />}
        delta={
          <Delta
            change={volumeChange}
            value={
              average
                ? percent.format(Math.abs(volumeChange) / average)
                : formatInr(Math.abs(volumeChange) / 100)
            }
            baseline="vs 7-day average"
          />
        }
        sparkline={
          hasActivity && (
            <Sparkline
              label="Today's volume trend"
              data={last7Days.map(({ volume }) => volume / 100)}
              xLabels={dayLabels}
              formatValue={formatInr}
            />
          )
        }
      />
      <KpiTile
        tone="band"
        label={kpiLabels[1]}
        value={count.format(today.count)}
        delta={
          <Delta
            change={countChange}
            value={count.format(Math.abs(countChange))}
            baseline="vs yesterday"
          />
        }
        sparkline={
          hasActivity && (
            <Sparkline
              label="Transactions today trend"
              data={last7Days.map((day) => day.count)}
              xLabels={dayLabels}
            />
          )
        }
      />
    </>
  );
}

function Hero({
  walletState,
  summary,
  name,
  paused,
  openServices,
  compact,
}: {
  walletState: ReturnType<typeof useMaskedWalletBalance>;
  summary: ReturnType<typeof useGetDashboardSummaryQuery>;
  name?: string;
  paused: boolean;
  openServices: () => void;
  compact: boolean;
}) {
  const { language } = useLanguage();
  const copy = dashboardMessages[language];
  const now = new Date();
  const hour = Number(istHour.format(now));
  const greeting =
    hour < 12 ? copy.greetingMorning : hour < 17 ? copy.greetingAfternoon : copy.greetingEvening;
  if (compact)
    return (
      <CompactHero walletState={walletState} summary={summary} name={name} greeting={greeting} />
    );

  const displayName = name?.trim();
  const { from, to } = istRange("today");
  return (
    <HomeBand
      date={dateLabel.format(now)}
      greeting={`${greeting}${displayName ? `, ${displayName}` : ""}`}
      actions={
        <>
          <Button
            data-testid="home-today-statement"
            component={RouterLink}
            to={`/statement?from=${from}&to=${to}`}
            variant="outlined"
            color="inherit"
          >
            Today's statement
          </Button>
          <Button
            data-testid="home-new-transaction"
            onClick={openServices}
            disabled={paused}
            aria-keyshortcuts={paused ? undefined : "N"}
            startIcon={<AddOutlined />}
            endIcon={<kbd aria-hidden="true">N</kbd>}
          >
            New transaction
          </Button>
        </>
      }
    >
      <Balance walletState={walletState} />
      <ActivityCards summary={summary} />
    </HomeBand>
  );
}

function CompactHero({
  walletState,
  summary,
  name,
  greeting,
}: {
  walletState: ReturnType<typeof useMaskedWalletBalance>;
  summary: ReturnType<typeof useGetDashboardSummaryQuery>;
  name?: string;
  greeting: string;
}) {
  const initials = name
    ?.trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  const today = summary.data?.today;
  const stats = [
    { label: "Today", value: today && formatInr(today.volume / 100) },
    { label: "Transactions", value: today && count.format(today.count) },
  ];
  return (
    <Stack
      component="section"
      aria-label="Today at a glance"
      gap={1.5}
      sx={{
        p: 1.5,
        bgcolor: "var(--rd-fx-band)",
        color: "var(--rd-p-navigation-active-text)",
        border: "1px solid var(--rd-fx-band-border)",
        borderRadius: "0 0 28px 28px",
        "& :focus-visible, & .Mui-focusVisible": { outlineColor: "var(--rd-fx-band-link)" },
      }}
    >
      <Stack direction="row" gap={1.25} alignItems="center">
        {name && (
          <Avatar
            aria-hidden="true"
            sx={{
              width: 36,
              height: 36,
              bgcolor: "var(--rd-fx-band-tile-border)",
              color: "inherit",
              fontSize: "var(--rd-fx-type-small)",
              fontWeight: 600,
            }}
          >
            {initials}
          </Avatar>
        )}
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="caption" display="block" color="var(--rd-fx-band-muted)">
            {greeting}
          </Typography>
          {name && (
            <Typography variant="body2" fontWeight={600} noWrap title={name}>
              {name}
            </Typography>
          )}
        </Box>
      </Stack>
      <Balance walletState={walletState} compact />
      {summary.isError ? (
        <Retry title="Unavailable" onRetry={summary.refetch} />
      ) : (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
            gap: 0.75,
          }}
        >
          {stats.map(({ label, value }, index) => (
            <Box
              component="section"
              key={label}
              aria-label={kpiLabels[index]}
              sx={{
                minWidth: 0,
                px: 0.75,
                py: 0.5,
                bgcolor: "var(--rd-fx-band-tile)",
                border: "1px solid var(--rd-fx-band-tile-border)",
                borderRadius: "var(--rd-fx-radius-tile)",
              }}
            >
              <Typography component="h2" variant="caption" color="var(--rd-fx-band-muted)" noWrap>
                {label}
              </Typography>
              {value === undefined ? (
                <Box role="status" aria-label={`Loading ${kpiLabels[index].toLowerCase()}`}>
                  <Skeleton sx={{ bgcolor: "var(--rd-fx-band-tile-border)" }} />
                </Box>
              ) : (
                <Typography variant="body2" fontWeight={600} noWrap title={value}>
                  {value}
                </Typography>
              )}
            </Box>
          ))}
        </Box>
      )}
    </Stack>
  );
}

function SectionLoading({ title, height }: { title: string; height: number }) {
  return (
    <Box role="status" aria-label={`Loading ${title.toLowerCase()}`}>
      <Skeleton sx={{ height }} />
    </Box>
  );
}

function ChartPanel({
  title,
  summary,
  children,
}: {
  title: string;
  summary: ReturnType<typeof useGetDashboardSummaryQuery>;
  children: (data: Summary) => ReactNode;
}) {
  const loading = <SectionLoading title={title} height={174} />;
  return (
    <Panel title={title} dense>
      {summary.isError ? (
        <Retry title={`${title} unavailable`} onRetry={summary.refetch} />
      ) : summary.data ? (
        <Suspense fallback={loading}>{children(summary.data)}</Suspense>
      ) : (
        loading
      )}
    </Panel>
  );
}

function ActivityCharts({ summary }: { summary: ReturnType<typeof useGetDashboardSummaryQuery> }) {
  return (
    <Box sx={{ ...splitGrid, alignItems: "stretch" }}>
      <ChartPanel title="Volume, last 7 days" summary={summary}>
        {({ last7Days }) => <VolumeChart last7Days={last7Days} />}
      </ChartPanel>
      <ChartPanel title="Service mix, last 7 days" summary={summary}>
        {({ serviceMix }) => <ServiceMix serviceMix={serviceMix} />}
      </ChartPanel>
    </Box>
  );
}

function tileIncidentNote(tile: ServiceTile) {
  if (!tile.incident || tile.incident.status === "operational") return null;
  return (
    tile.incident.message ?? (tile.incident.status === "down" ? "Service down" : "Service degraded")
  );
}

function Services({
  ordered,
  favourites,
  onToggleFavourite,
  paused,
  onService,
  openServices,
}: {
  ordered: OrderedServices<ServiceTile>;
  favourites: readonly string[];
  onToggleFavourite?: (code: string) => void;
  paused: boolean;
  onService: (tile: ServiceTile) => void;
  openServices: () => void;
}) {
  const { language } = useLanguage();
  const idPrefix = useId();
  const { serviceRegisterHint } = usePlatformMessages();
  if (!ordered.ordered.length)
    return (
      // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
      <EmptyState title="No services to display" />
    );
  const favouriteSet = new Set(favourites);
  const toShortcut = (tile: ServiceTile) => {
    const index = ordered.ordered.indexOf(tile);
    const disabled = !tile.available || paused;
    const incident = tileIncidentNote(tile);
    return {
      id: tile.code,
      label: serviceLabel(tile.code, tile.titleKey, language),
      hint: disabled
        ? tile.available
          ? "Temporarily unavailable. Wait until the pause ends."
          : dashboardMessages[language].notEnabled
        : tile.register
          ? serviceRegisterHint
          : (incident ?? descriptions[tile.code]),
      tag: !tile.available,
      icon: serviceIcons[tile.code],
      disabled,
      shortcut: !disabled && index < 9 ? String(index + 1) : undefined,
      favourite: favouriteSet.has(tile.code),
      onToggleFavourite: onToggleFavourite ? () => onToggleFavourite(tile.code) : undefined,
      onClick: () => onService(tile),
    };
  };
  const hasGroups = ordered.favourites.length > 0 || ordered.mostUsed.length > 0;
  const sections = hasGroups
    ? [
        ...(ordered.favourites.length
          ? [{ label: "Favourites", items: ordered.favourites.map(toShortcut) }]
          : []),
        ...(ordered.mostUsed.length
          ? [{ label: "Most used", items: ordered.mostUsed.map(toShortcut) }]
          : []),
        ...(ordered.other.length
          ? [{ label: "More services", items: ordered.other.map(toShortcut) }]
          : []),
      ]
    : [{ items: ordered.ordered.map(toShortcut) }];
  return (
    <ServiceShortcuts
      testId="home-service"
      idPrefix={idPrefix}
      onAll={openServices}
      sections={sections}
    />
  );
}

const compactServiceIcon = {
  display: "grid",
  placeItems: "center",
  width: 48,
  height: 48,
  borderRadius: "16px",
  bgcolor: "var(--rd-fx-brand-soft)",
  color: "var(--rd-fx-brand-text)",
  ".Mui-disabled &": { bgcolor: "var(--rd-fx-track)", color: "inherit" },
};
const compactServiceButton = {
  minWidth: 0,
  flexDirection: "column",
  gap: 0.5,
  padding: 0,
  paddingInline: 0,
  color: "var(--rd-fx-foreground)",
  "&.Mui-disabled": { color: "var(--rd-fx-muted)" },
};

function CompactServices({
  tiles,
  paused,
  onService,
  openServices,
}: {
  tiles: ServiceTile[];
  paused: boolean;
  onService: (tile: ServiceTile) => void;
  openServices: () => void;
}) {
  const { language } = useLanguage();
  const descriptionId = useId();
  const { serviceRegisterHint } = usePlatformMessages();
  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
        gap: 1,
        alignItems: "start",
      }}
    >
      {tiles.map((tile, index) => {
        const label = serviceLabel(tile.code, tile.titleKey, language);
        const incident = tile.register ? serviceRegisterHint : tileIncidentNote(tile);
        return (
          <Button
            key={tile.code}
            testId={`home-service-${tile.code}`}
            disabled={paused || !tile.available}
            aria-describedby={
              paused || !tile.available || incident ? `${descriptionId}-${tile.code}` : undefined
            }
            aria-keyshortcuts={paused || !tile.available ? undefined : String(index + 1)}
            onClick={() => onService(tile)}
            sx={compactServiceButton}
          >
            <Box component="span" sx={compactServiceIcon}>
              <ServiceIcon name={serviceIcons[tile.code]} />
            </Box>
            <Typography
              component="span"
              variant="caption"
              fontWeight={500}
              noWrap
              title={label}
              sx={{ maxWidth: "100%" }}
            >
              {shortServiceLabel(tile.code, label)}
            </Typography>
            {paused || !tile.available ? (
              <Typography id={`${descriptionId}-${tile.code}`} component="span" variant="caption">
                {!tile.available
                  ? dashboardMessages[language].notEnabled
                  : "Paused. Wait until the pause ends."}
              </Typography>
            ) : (
              incident && (
                <Typography
                  id={`${descriptionId}-${tile.code}`}
                  component="span"
                  variant="caption"
                  color={tile.incident?.status === "down" ? "error.main" : "warning.main"}
                  sx={{ overflowWrap: "anywhere" }}
                >
                  {incident}
                </Typography>
              )
            )}
          </Button>
        );
      })}
      {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
      <Button
        onClick={openServices}
        aria-label="All services"
        aria-haspopup="dialog"
        sx={compactServiceButton}
      >
        <Box
          component="span"
          sx={{
            ...compactServiceIcon,
            bgcolor: "var(--rd-fx-surface)",
            color: "var(--rd-fx-muted)",
            border: "1px solid var(--rd-fx-border)",
          }}
        >
          <GridViewOutlined fontSize="small" />
        </Box>
        <Typography component="span" variant="caption" fontWeight={500}>
          All
        </Typography>
      </Button>
    </Box>
  );
}

function Updates({ banners }: { banners: GetHomeApiResponse["banners"] }) {
  return banners.length ? (
    <Box
      component="section"
      aria-label="Updates"
      sx={{
        display: "grid",
        gridTemplateColumns: { sm: "repeat(auto-fit, minmax(260px, 1fr))" },
        gap: 2,
      }}
    >
      {banners.map((banner) => {
        const review =
          banner.linkRoute === "#recent-transactions" || banner.linkRoute === "/statement";
        const historyLink = banner.linkRoute?.match(serviceHistory);
        const to = review ? "/statement" : historyLink && `/${historyLink[1]}?tab=today`;
        return (
          <Paper
            variant="outlined"
            key={banner.id}
            sx={{
              display: "flex",
              alignItems: { xs: "start", sm: "center" },
              justifyContent: "space-between",
              flexDirection: { xs: "column", sm: "row" },
              gap: 1,
              px: 2,
              py: 1,
              borderInlineStart: (theme) => `3px solid ${theme.palette.secondary.main}`,
            }}
          >
            <Box>
              <Typography component="h2" variant="body2" fontWeight={700}>
                {banner.title}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {banner.body}
              </Typography>
            </Box>
            {banner.linkRoute && !banner.linkRoute.startsWith("//") && (
              <Link
                {...(to ? { component: RouterLink, to } : { href: banner.linkRoute })}
                variant="body2"
                fontWeight={700}
                sx={{
                  display: "inline-flex",
                  alignItems: "center",
                  minHeight: 44,
                  flexShrink: 0,
                }}
              >
                {review ? "Review transactions" : "Read more"}
              </Link>
            )}
          </Paper>
        );
      })}
    </Box>
  ) : null;
}

function NoticeAlert({ notice }: { notice: Notice }) {
  const { severity, label } = noticeKind[notice.severity];
  return (
    <Alert role="presentation" severity={severity} variant="outlined" sx={{ py: 0.25 }}>
      <Typography component="h2" variant="body2" fontWeight={700}>
        {label}. {notice.title}
      </Typography>
      <Typography variant="body2" color="text.secondary">
        {notice.body}
      </Typography>
    </Alert>
  );
}

export function Component() {
  const { language } = useLanguage();
  const home = useGetHomeQuery();
  const walletState = useMaskedWalletBalance();
  const summary = useGetDashboardSummaryQuery();
  const session = useSession();
  const navigate = useNavigate();
  const compact = useMediaQuery(useTheme().breakpoints.down("md"), { noSsr: true });
  const agent = session.status === "active" ? session.agent : undefined;
  const read = useReadNoticeIds(agent?.id);
  const favourites = useServiceFavourites(agent?.id);
  const until = session.status === "active" ? session.moneyBlockedUntil : null;
  const paused = useMoneyPause(until);
  const [selectedService, setSelectedService] = useState<string>();
  const serviceMix = useSettledServiceMix(summary, agent?.id ?? "");
  const tiles = home.data?.tiles.flatMap((tile) =>
    tile.available
      ? [tile]
      : isRegistrableService(tile.code)
        ? [{ ...tile, available: true, register: true }]
        : [],
  );
  const ordered = orderServices(tiles ?? [], (tile) => tile.code, {
    favourites,
    serviceMix,
  });
  const compactTiles = ordered.ordered.slice(0, 7);
  const updates = home.data && <Updates banners={home.data.banners} />;
  const hasBanners = Boolean(home.data?.banners.length);
  const criticalNotices =
    home.data?.notices.filter(({ severity }) => severity === "critical") ?? [];

  function openService(tile: ServiceTile) {
    if (tile.remote !== "dashboard") void navigate(tile.route);
    else setSelectedService(serviceLabel(tile.code, tile.titleKey, language));
  }

  function openServices() {
    const trigger = document.querySelector<HTMLButtonElement>("[data-home-services-trigger]");
    if (trigger) trigger.click();
    else {
      const first = ordered.ordered.find(({ available }) => available);
      if (first && !paused) openService(first);
    }
  }

  useKeyShortcuts(!paused, (key) => {
    if (key.toLowerCase() === "n") openServices();
    else {
      const tile = (compact ? compactTiles : ordered.ordered)[Number(key) - 1];
      if (tile?.available) openService(tile);
      else return false;
    }
  });

  function section(
    title: string,
    error: string,
    height: number,
    render: (data: Home) => ReactNode,
  ) {
    if (home.isError) return <Retry title={error} onRetry={home.refetch} />;
    const loading = <SectionLoading title={title} height={height} />;
    return home.data ? <Suspense fallback={loading}>{render(home.data)}</Suspense> : loading;
  }

  return (
    <Stack data-testid="home-screen" sx={{ gap: { xs: 2, sm: 2.5 } }}>
      <PageHeader title="Home" testId="home-header" />
      <KycBanner />
      {until && paused && (
        <Alert severity="warning" variant="outlined" sx={{ py: 0.25 }}>
          Money transactions paused until {formatDateTime(until)}.
        </Alert>
      )}
      {criticalNotices.length > 0 && (
        <Stack component="section" aria-label="Critical notices" spacing={1}>
          {criticalNotices.map((notice) => (
            <NoticeAlert key={notice.id} notice={notice} />
          ))}
        </Stack>
      )}
      <Hero
        walletState={walletState}
        summary={summary}
        name={agent?.name}
        paused={paused}
        openServices={openServices}
        compact={compact}
      />
      {compact ? (
        <Box component="section" aria-label="Start a transaction">
          <Typography component="h2" variant="h6" sx={{ mb: 1 }}>
            Services
          </Typography>
          {section("services", "Dashboard unavailable", 56, () => (
            <CompactServices
              tiles={compactTiles}
              paused={paused}
              onService={openService}
              openServices={openServices}
            />
          ))}
        </Box>
      ) : (
        <Panel
          title="Start a transaction"
          actions={
            <Button
              data-testid="home-all-services"
              size="small"
              onClick={openServices}
              sx={{ alignSelf: "center" }}
            >
              All services
            </Button>
          }
        >
          {section("services", "Dashboard unavailable", 56, () => (
            <Services
              ordered={ordered}
              favourites={favourites}
              onToggleFavourite={
                agent ? (code) => toggleServiceFavourite(agent.id, code) : undefined
              }
              paused={paused}
              onService={openService}
              openServices={openServices}
            />
          ))}
        </Panel>
      )}
      {home.data?.tiles.some(({ available }) => !available) && (
        <Link
          component={RouterLink}
          to="/support"
          variant="body2"
          data-testid="home-service-access-support"
        >
          {dashboardMessages[language].serviceAccessSupport}
        </Link>
      )}
      <Dialog
        open={Boolean(selectedService)}
        onClose={() => setSelectedService(undefined)}
        aria-labelledby="service-title"
      >
        <DialogTitle id="service-title">{selectedService}</DialogTitle>
        <DialogContent>
          <Typography>This service screen is coming soon.</Typography>
        </DialogContent>
        <DialogActions>
          <Button
            data-testid="home-service-details-close"
            onClick={() => setSelectedService(undefined)}
          >
            Close
          </Button>
        </DialogActions>
      </Dialog>
      {(!compact || hasBanners) && updates}
      <Box sx={splitGrid}>
        <Box id="recent-transactions" tabIndex={-1} sx={{ minWidth: 0 }}>
          <Panel
            title="Recent transactions"
            dense
            actions={
              // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
              <Button
                component={RouterLink}
                to="/reports"
                size="small"
                sx={{ alignSelf: "center" }}
              >
                Open in Reports
              </Button>
            }
          >
            {section(
              "recent transactions",
              "Recent transactions unavailable",
              220,
              ({ recentTransactions }) => (
                <RecentTransactions items={recentTransactions} compact={compact} />
              ),
            )}
          </Panel>
        </Box>
        <Panel title="Notices" testId="home-notices" dense>
          {section("notices", "Notices unavailable", 128, ({ notices }) => (
            <Notices
              notices={
                compact ? notices.filter(({ severity }) => severity !== "critical") : notices
              }
              read={read}
            />
          ))}
        </Panel>
      </Box>
      <ActivityCharts summary={summary} />
    </Stack>
  );
}

function useMoneyPause(until: string | null) {
  const [expired, setExpired] = useState<string>();
  const remaining = until ? Date.parse(until) - Date.now() : 0;
  const paused = remaining > 0 && expired !== until;
  useEffect(() => {
    if (!paused || !until) return;
    const timer = setTimeout(() => setExpired(until), remaining);
    return () => clearTimeout(timer);
  }, [until, paused, remaining]);
  return paused;
}
