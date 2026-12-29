import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Box,
  Card,
  Chip,
  Divider,
  Link as MuiLink,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import OpenInNewOutlined from "@mui/icons-material/OpenInNewOutlined";
import WarningAmberOutlined from "@mui/icons-material/WarningAmberOutlined";
import { Button } from "@rd/ui";
import { Link, useLocation, useParams, useSearchParams } from "react-router-dom";
import type { Client, SalesError } from "../api";
import type { SalesAttendanceDayApiResponse, SalesTrailDayApiResponse } from "../api/generated-api";
import { EmptyState, ErrorState, LoadingState } from "../components/States";
import type { Messages } from "../messages";
import {
  buildTrailTimeline,
  formatIstDate,
  formatIstTime,
  isValidDateString,
  todayIst,
} from "../time";

const TRAIL_PAGE_SIZE = 100;

function MemberScreen({ client, m }: { client: Client; m: Messages }) {
  const { employeeId } = useParams<{ employeeId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { state } = useLocation();
  const memberName = (state as { memberName?: string } | null)?.memberName;
  const maxDate = todayIst();
  const rawDate = searchParams.get("date");
  const validDate = isValidDateString(rawDate) && rawDate <= maxDate ? rawDate : maxDate;
  const [dateError, setDateError] = useState(false);

  const [attendance, setAttendance] = useState<SalesAttendanceDayApiResponse>();
  const [attLoading, setAttLoading] = useState(true);
  const [attError, setAttError] = useState<SalesError>();

  const [trailMeta, setTrailMeta] = useState<Omit<SalesTrailDayApiResponse, "points">>();
  const [points, setPoints] = useState<SalesTrailDayApiResponse["points"]>([]);
  const [trailLoading, setTrailLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [trailError, setTrailError] = useState<SalesError>();

  const [attTick, setAttTick] = useState(0);
  const [trailTick, setTrailTick] = useState(0);
  const attReqRef = useRef(0);
  const trailReqRef = useRef(0);

  useEffect(() => {
    if (!employeeId) return;
    const reqId = ++attReqRef.current;
    setAttLoading(true);
    setAttError(undefined);
    void client
      .attendanceDay({ employeeId, date: validDate })
      .then(
        (res) => {
          if (attReqRef.current !== reqId) return;
          setAttendance(res);
        },
        (err: SalesError) => {
          if (attReqRef.current !== reqId) return;
          setAttError(err);
        },
      )
      .finally(() => {
        if (attReqRef.current === reqId) setAttLoading(false);
      });
  }, [client, employeeId, validDate, attTick]);

  useEffect(() => {
    if (!employeeId) return;
    const reqId = ++trailReqRef.current;
    setTrailLoading(true);
    setTrailError(undefined);
    setPoints([]);
    setTrailMeta(undefined);
    setLoadingMore(false);
    void client
      .trailDay({ employeeId, date: validDate, limit: TRAIL_PAGE_SIZE, offset: 0 })
      .then(
        (res) => {
          if (trailReqRef.current !== reqId) return;
          setTrailMeta({
            employeeId: res.employeeId,
            eventDate: res.eventDate,
            trackingIntervalMinutes: res.trackingIntervalMinutes,
            trackingEndTime: res.trackingEndTime,
            total: res.total,
            limit: res.limit,
            offset: res.offset,
            periods: res.periods,
            gaps: res.gaps,
          });
          setPoints(res.points);
        },
        (err: SalesError) => {
          if (trailReqRef.current !== reqId) return;
          setTrailError(err);
        },
      )
      .finally(() => {
        if (trailReqRef.current === reqId) setTrailLoading(false);
      });
  }, [client, employeeId, validDate, trailTick]);

  const loadMore = () => {
    if (!employeeId || !trailMeta || loadingMore) return;
    const reqId = ++trailReqRef.current;
    setLoadingMore(true);
    void client
      .trailDay({
        employeeId,
        date: validDate,
        limit: TRAIL_PAGE_SIZE,
        offset: points.length,
      })
      .then(
        (res) => {
          if (trailReqRef.current !== reqId) return;
          setTrailMeta({
            employeeId: res.employeeId,
            eventDate: res.eventDate,
            trackingIntervalMinutes: res.trackingIntervalMinutes,
            trackingEndTime: res.trackingEndTime,
            total: res.total,
            limit: res.limit,
            offset: res.offset,
            periods: res.periods,
            gaps: res.gaps,
          });
          setPoints((prev) => {
            const seen = new Set(prev.map((p) => p.id));
            return [...prev, ...res.points.filter((p) => !seen.has(p.id))];
          });
        },
        (err: SalesError) => {
          if (trailReqRef.current !== reqId) return;
          setTrailError(err);
        },
      )
      .finally(() => {
        if (trailReqRef.current === reqId) setLoadingMore(false);
      });
  };

  const handleDateChange = (next: string) => {
    if (!isValidDateString(next)) return;
    if (next > maxDate) {
      setDateError(true);
      return;
    }
    setDateError(false);
    const params = new URLSearchParams(searchParams);
    params.set("date", next);
    setSearchParams(params, { replace: true, state });
  };

  const hasMore = Boolean(trailMeta && points.length < trailMeta.total);
  const timeline = useMemo(
    () => buildTrailTimeline(points, trailMeta?.gaps ?? [], hasMore),
    [points, trailMeta?.gaps, hasMore],
  );
  const isMissedPunchOut = Boolean(
    attendance?.message || (attendance?.open && attendance.eventDate < maxDate),
  );

  return (
    <Stack spacing={2} data-testid="sales-member-screen">
      <Box>
        <MuiLink
          component={Link}
          to="/team"
          data-testid="sales-member-back"
          underline="hover"
          sx={{ minHeight: 44, display: "inline-flex", alignItems: "center" }}
        >
          ← {m.member.backToTeam}
        </MuiLink>
      </Box>

      <Stack
        direction={{ xs: "column", sm: "row" }}
        justifyContent="space-between"
        alignItems={{ sm: "center" }}
        gap={2}
      >
        <Box>
          <Typography component="h1" variant="h1">
            {memberName ??
              (attendance && attendance.employeeId === employeeId
                ? `${attendance.employeeName} (${attendance.employeeCode})`
                : m.member.title)}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            {formatIstDate(validDate)}
          </Typography>
        </Box>
        <TextField
          data-testid="sales-member-date-field"
          type="date"
          label={m.member.dateLabel}
          value={validDate}
          onChange={(e) => handleDateChange(e.target.value)}
          error={dateError}
          helperText={dateError ? m.member.futureDateError : undefined}
          InputLabelProps={{ shrink: true }}
          inputProps={{
            max: maxDate,
            "data-testid": "sales-member-date",
            style: { minHeight: 28 },
          }}
        />
      </Stack>

      <Stack component="section" spacing={1.5} aria-labelledby="sales-attendance-heading">
        <Typography id="sales-attendance-heading" component="h2" variant="h2">
          {m.member.attendanceHeading}
        </Typography>

        {attLoading ? (
          <LoadingState testId="sales-attendance-loading" m={m} />
        ) : attError ? (
          <ErrorState
            testId="sales-attendance-error"
            retryTestId="sales-attendance-retry"
            error={attError}
            m={m}
            onRetry={() => setAttTick((t) => t + 1)}
          />
        ) : !attendance ? null : (
          <Card data-testid="sales-attendance-card" sx={{ p: 2 }}>
            <Stack spacing={1.5}>
              <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
                <Chip
                  size="small"
                  data-testid="sales-attendance-state"
                  label={attendance.open ? m.member.attendanceOpen : m.member.attendanceClosed}
                  color={attendance.open ? "success" : "default"}
                />
                <Typography variant="caption" color="text.secondary">
                  {m.member.trailMeta}: {attendance.trackingIntervalMinutes} {m.member.minutes} ·{" "}
                  {m.member.endsAt} {attendance.trackingEndTime}
                </Typography>
              </Stack>

              {isMissedPunchOut && (
                <Alert
                  severity="warning"
                  data-testid="sales-attendance-missed-punchout"
                  icon={<WarningAmberOutlined />}
                >
                  {attendance.message || m.member.missedPunchOut}
                </Alert>
              )}

              {attendance.punches.length === 0 ? (
                <Typography color="text.secondary" data-testid="sales-attendance-empty">
                  {m.member.noPunches}
                </Typography>
              ) : (
                <Stack divider={<Divider />} spacing={1} data-testid="sales-attendance-punches">
                  {attendance.punches.map((punch) => (
                    <Stack
                      key={punch.eventId}
                      direction={{ xs: "column", sm: "row" }}
                      justifyContent="space-between"
                      alignItems={{ sm: "center" }}
                      gap={0.5}
                      sx={{ py: 0.5 }}
                      data-testid={`sales-punch-${punch.eventId}`}
                    >
                      <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
                        <Chip
                          size="small"
                          label={m.member.punchType[punch.eventType]}
                          color={punch.eventType === "check_in" ? "primary" : "default"}
                        />
                        <Typography fontWeight={600}>{formatIstTime(punch.recordedAt)}</Typography>
                      </Stack>
                      <Typography variant="caption" color="text.secondary">
                        {m.member.geofenceStatus[punch.geofenceStatus]} ·{" "}
                        {m.member.punchStatus[punch.status]}
                      </Typography>
                    </Stack>
                  ))}
                </Stack>
              )}
            </Stack>
          </Card>
        )}
      </Stack>

      <Stack component="section" spacing={1.5} aria-labelledby="sales-trail-heading">
        <Typography id="sales-trail-heading" component="h2" variant="h2">
          {m.member.trailHeading}
        </Typography>

        {trailLoading ? (
          <LoadingState testId="sales-trail-loading" m={m} />
        ) : trailError && points.length === 0 ? (
          <ErrorState
            testId="sales-trail-error"
            retryTestId="sales-trail-retry"
            error={trailError}
            m={m}
            onRetry={() => setTrailTick((t) => t + 1)}
          />
        ) : timeline.length === 0 ? (
          <EmptyState testId="sales-trail-empty" text={m.member.noTrail} />
        ) : (
          <Stack spacing={1.5} data-testid="sales-trail-list">
            {trailError && (
              <ErrorState
                testId="sales-trail-error"
                retryTestId="sales-trail-retry"
                error={trailError}
                m={m}
                onRetry={loadMore}
              />
            )}
            {timeline.map((entry) =>
              entry.kind === "gap" ? (
                <Alert
                  key={entry.key}
                  severity="warning"
                  data-testid={`sales-trail-gap-${entry.gap.durationMinutes}`}
                  icon={<WarningAmberOutlined />}
                >
                  {m.member.gapPrefix} {entry.gap.durationMinutes} {m.member.minutes} (
                  {formatIstTime(entry.gap.startedAt)} – {formatIstTime(entry.gap.endedAt)})
                </Alert>
              ) : (
                <Card
                  key={entry.key}
                  data-testid={`sales-trail-point-${entry.point.id}`}
                  sx={{ p: 2 }}
                >
                  <Stack spacing={0.75}>
                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      alignItems="center"
                      flexWrap="wrap"
                      gap={1}
                    >
                      <Typography fontWeight={600}>{formatIstTime(entry.point.fixTime)}</Typography>
                      <Stack direction="row" gap={0.5} alignItems="center" flexWrap="wrap">
                        <Typography variant="caption" color="text.secondary">
                          {m.member.accuracy}: {Math.round(entry.point.accuracyM)} {m.member.meters}
                        </Typography>
                        {entry.point.isMock && (
                          <Chip
                            size="small"
                            color="error"
                            label={m.member.mockWarning}
                            data-testid={`sales-trail-mock-${entry.point.id}`}
                          />
                        )}
                      </Stack>
                    </Stack>
                    <Typography variant="body2">
                      {entry.point.address ?? m.member.addressNotFound}
                    </Typography>
                    <Box>
                      <MuiLink
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                          `${entry.point.lat},${entry.point.lon}`,
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-testid={`sales-trail-map-${entry.point.id}`}
                        sx={{
                          minHeight: 44,
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 0.5,
                        }}
                      >
                        {m.openInMaps}
                        <OpenInNewOutlined fontSize="small" />
                      </MuiLink>
                    </Box>
                  </Stack>
                </Card>
              ),
            )}

            {hasMore && (
              <Box sx={{ textAlign: "center" }}>
                <Button
                  testId="sales-trail-load-more"
                  disabled={loadingMore}
                  onClick={loadMore}
                  sx={{ minHeight: 44 }}
                >
                  {loadingMore ? m.member.loadingMore : m.member.loadMore}
                </Button>
              </Box>
            )}
          </Stack>
        )}
      </Stack>
    </Stack>
  );
}
export default MemberScreen;
