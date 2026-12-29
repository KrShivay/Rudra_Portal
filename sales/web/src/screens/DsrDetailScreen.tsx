import { useCallback, useEffect, useState } from "react";
import { Box, Card, Link as MuiLink, Stack, Typography } from "@mui/material";
import { KeyValueList } from "@rd/ui";
import { Link, useParams, useSearchParams } from "react-router-dom";
import type { Client, SalesError } from "../api";
import type {
  SalesDsrActivitiesApiResponse,
  SalesDsrDetailApiResponse,
  SalesMeApiResponse,
} from "../api/generated-api";
import { CursorList } from "../components/CursorList";
import {
  attendanceText,
  isValidRange,
  paymentText,
  RangeForm,
  rangeFrom,
  TotalsTable,
  type Totals,
} from "../components/DsrParts";
import { ErrorState, LoadingState, NoPermissionState } from "../components/States";
import type { Messages } from "../messages";
import { formatIstDate, formatIstTime } from "../time";

type Props = { client: Client; user: SalesMeApiResponse; m: Messages };
type Activity = SalesDsrActivitiesApiResponse["items"][number] & { key: string };

export default function DsrDetailScreen(props: Props) {
  const { employeeId } = useParams<{ employeeId: string }>();
  return (
    <Stack spacing={2} data-testid="sales-dsr-detail" sx={{ overflowWrap: "anywhere" }}>
      {!employeeId || !props.user.permissions.includes("sales.dsr.read") ? (
        <NoPermissionState testId="sales-dsr-no-permission" m={props.m} />
      ) : (
        <Report key={employeeId} {...props} employeeId={employeeId} />
      )}
    </Stack>
  );
}

function Report({ client, m, employeeId }: Props & { employeeId: string }) {
  const [params, setParams] = useSearchParams();
  const { fromDate, toDate } = rangeFrom(params);
  const oneDay = fromDate === toDate;
  const chosen = params.get("date");
  const inRange = isValidRange(chosen, chosen) && chosen! >= fromDate && chosen! <= toDate;
  const day = oneDay ? fromDate : inRange ? chosen : null;
  const [report, setReport] = useState<SalesDsrDetailApiResponse>();
  const [error, setError] = useState<SalesError>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let live = true;
    setReport(undefined);
    setError(undefined);
    void client.dsrDetail({ employeeId, fromDate, toDate }).then(
      (next) => live && setReport(next),
      (failure: SalesError) => live && setError(failure),
    );
    return () => {
      live = false;
    };
  }, [client, employeeId, fromDate, toDate, retry]);

  const range = { fromDate, toDate };
  return (
    <>
      <Box>
        <MuiLink
          component={Link}
          to={`/activity?${new URLSearchParams(range)}`}
          data-testid="sales-dsr-back"
          underline="hover"
          sx={{ minHeight: 44, display: "inline-flex", alignItems: "center" }}
        >
          ← {m.dsr.back}
        </MuiLink>
      </Box>
      <Typography component="h1" variant="h1">
        {report ? `${report.name} (${report.employeeCode})` : m.dsr.title}
      </Typography>
      <RangeForm
        key={fromDate + toDate}
        range={range}
        m={m}
        onApply={(next) => setParams(new URLSearchParams(next))}
      />
      {error ? (
        <ErrorState
          testId="sales-dsr-detail-error"
          retryTestId="sales-dsr-detail-retry"
          error={error}
          m={m}
          onRetry={() => setRetry((n) => n + 1)}
        />
      ) : !report ? (
        <LoadingState testId="sales-dsr-detail-loading" m={m} />
      ) : (
        <>
          <TotalsCard totals={report.totals} oneDay={oneDay} m={m} />
          {!oneDay && (
            <Stack component="section" spacing={1.5}>
              <Typography component="h2" variant="h2">
                {m.dsr.byDay}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {m.dsr.byDayNote}
              </Typography>
              <TotalsTable
                testId="sales-dsr-days"
                label={m.dsr.byDay}
                firstLabel={m.dsr.day}
                oneDay
                m={m}
                rows={[...report.days].reverse().map(({ date, totals }) => ({
                  id: date,
                  totals,
                  selected: date === day,
                  first: (
                    <MuiLink
                      component={Link}
                      to={`?${new URLSearchParams({ ...range, date })}`}
                      aria-current={date === day ? "date" : undefined}
                      data-testid={`sales-dsr-day-${date}`}
                      sx={{ display: "inline-flex", minHeight: 44, alignItems: "center" }}
                    >
                      {formatIstDate(date)}
                    </MuiLink>
                  ),
                }))}
              />
            </Stack>
          )}
          {day && <Activities key={day} client={client} employeeId={employeeId} date={day} m={m} />}
        </>
      )}
    </>
  );
}

function TotalsCard({ totals, oneDay, m }: { totals: Totals; oneDay: boolean; m: Messages }) {
  const t = m.dsr;
  const counts = [
    "leadsCreated",
    "leadsMovedToOnboarding",
    "kycSubmitted",
    "approved",
    "rejected",
    "leadVisits",
    "agentVisits",
    "overdueVisits",
    "overdueCalls",
  ] as const;
  return (
    <Card sx={{ p: 2 }} data-testid="sales-dsr-totals">
      <KeyValueList
        rows={[
          {
            label: oneDay ? t.attendance : t.daysPresent,
            value: attendanceText(totals, oneDay, m),
          },
          ...counts.map((key) => ({ label: t[key], value: String(totals[key]) })),
          { label: t.payments, value: paymentText(totals) },
        ]}
      />
      <Typography variant="caption" color="text.secondary">
        {t.paymentNote}
      </Typography>
    </Card>
  );
}

function Activities({
  client,
  employeeId,
  date,
  m,
}: {
  client: Client;
  employeeId: string;
  date: string;
  m: Messages;
}) {
  const load = useCallback(
    async (cursor?: string) => {
      const page = await client.dsrActivities({ employeeId, date, cursor });
      // An activity has no ID of its own; its place in the page is stable.
      return {
        ...page,
        items: page.items.map((item, i): Activity => ({ ...item, key: `${cursor ?? ""}:${i}` })),
      };
    },
    [client, employeeId, date],
  );
  return (
    <Stack component="section" spacing={1.5} data-testid="sales-dsr-activities">
      <Typography component="h2" variant="h2">
        {m.dsr.activities} · {formatIstDate(date)}
      </Typography>
      <CursorList
        prefix="sales-dsr-activities"
        load={load}
        rowId={activityKey}
        empty={m.dsr.noActivities}
        m={m}
      >
        {(items) => items.map((item) => <ActivityCard key={item.key} item={item} m={m} />)}
      </CursorList>
    </Stack>
  );
}
const activityKey = (item: Activity) => item.key;

function subjectPath(item: Activity) {
  if (item.kind.startsWith("lead_")) return `/leads/${item.subjectId}`;
  return item.kind === "agent_visit" ? `/joiners/${item.subjectId}` : `/overdue/${item.subjectId}`;
}

function ActivityCard({ item, m }: { item: Activity; m: Messages }) {
  const facts = [
    item.outcomeLabel,
    item.distanceM === null ? null : `${Math.round(item.distanceM)} ${m.joiners.distance}`,
  ].filter(Boolean);
  return (
    <Card sx={{ p: 2 }} data-testid="sales-dsr-activity">
      <Typography fontWeight={600}>
        {formatIstTime(item.time)} · {item.label}
      </Typography>
      {item.subjectHidden ? (
        <Typography color="text.secondary">{m.dsr.subjectHidden}</Typography>
      ) : (
        item.subjectId && (
          <MuiLink
            component={Link}
            to={subjectPath(item)}
            data-testid={`sales-dsr-subject-${item.subjectId}`}
            sx={{ display: "inline-flex", minHeight: 44, alignItems: "center" }}
          >
            {item.subjectName}
          </MuiLink>
        )
      )}
      {facts.length > 0 && (
        <Typography variant="body2" color="text.secondary">
          {facts.join(" · ")}
        </Typography>
      )}
    </Card>
  );
}
