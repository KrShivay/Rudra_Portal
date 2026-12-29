import { useEffect, useRef, useState } from "react";
import {
  Box,
  Breadcrumbs,
  Card,
  Chip,
  FormControl,
  InputLabel,
  Link as MuiLink,
  MenuItem,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { Button } from "@rd/ui";
import { Link, useNavigate } from "react-router-dom";
import type { Client, SalesError } from "../api";
import type { SalesMeApiResponse, SalesTeamListApiResponse } from "../api/generated-api";
import { EmptyState, ErrorState, LoadingState, NoPermissionState } from "../components/States";
import type { Messages } from "../messages";
import { formatIstTime } from "../time";

type TeamMember = SalesTeamListApiResponse["items"][number];
const PAGE_SIZE = 20;

interface Crumb {
  id?: string;
  label: string;
}

function TeamScreen({
  client,
  user,
  m,
}: {
  client: Client;
  user: SalesMeApiResponse;
  m: Messages;
}) {
  const navigate = useNavigate();
  const allowed = user.permissions.includes("sales.team.read");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"active" | "inactive" | "all">("active");
  const [offset, setOffset] = useState(0);
  const [crumbs, setCrumbs] = useState<Crumb[]>([{ label: m.team.rootCrumb }]);
  const [data, setData] = useState<SalesTeamListApiResponse>();
  const [loading, setLoading] = useState(allowed);
  const [error, setError] = useState<SalesError>();
  const [reloadTick, setReloadTick] = useState(0);
  const reqRef = useRef(0);

  const currentManagerId = crumbs[crumbs.length - 1]?.id;

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = searchInput.trim();
      const next = trimmed.length >= 2 ? trimmed : "";
      setSearch((prev) => {
        if (prev !== next) setOffset(0);
        return next;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!allowed) return;
    const reqId = ++reqRef.current;
    setLoading(true);
    setError(undefined);
    void client
      .teamList({
        search: search || undefined,
        managerId: currentManagerId,
        status,
        limit: PAGE_SIZE,
        offset,
      })
      .then(
        (res) => {
          if (reqRef.current !== reqId) return;
          setData(res);
        },
        (err: SalesError) => {
          if (reqRef.current !== reqId) return;
          setError(err);
        },
      )
      .finally(() => {
        if (reqRef.current === reqId) setLoading(false);
      });
  }, [allowed, client, search, currentManagerId, status, offset, reloadTick]);

  const drillDown = (member: TeamMember) => {
    setOffset(0);
    setCrumbs((prev) => [...prev, { id: member.employeeId, label: member.name }]);
  };

  const jumpToCrumb = (index: number) => {
    setOffset(0);
    setCrumbs((prev) => prev.slice(0, index + 1));
  };

  const total = data?.total ?? 0;
  const page = Math.floor(offset / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const attendanceLabel = (member: TeamMember) => {
    const base = m.team.attendanceState[member.attendanceToday.state];
    if (member.attendanceToday.state === "in" && member.attendanceToday.firstInAt) {
      return `${base} (${formatIstTime(member.attendanceToday.firstInAt)})`;
    }
    if (member.attendanceToday.state === "out" && member.attendanceToday.lastOutAt) {
      return `${base} (${formatIstTime(member.attendanceToday.lastOutAt)})`;
    }
    return base;
  };

  return (
    <Stack spacing={2} data-testid="sales-team-screen">
      <Typography component="h1" variant="h1">
        {m.team.title}
      </Typography>

      {!allowed ? (
        <NoPermissionState testId="sales-team-no-permission" m={m} />
      ) : (
        <>
          <Breadcrumbs aria-label={m.team.title} data-testid="sales-team-breadcrumbs">
            {crumbs.map((crumb, idx) =>
              idx === crumbs.length - 1 ? (
                <Typography key={`${crumb.id ?? "root"}-${idx}`} color="text.primary">
                  {idx === 0 ? m.team.rootCrumb : crumb.label}
                </Typography>
              ) : (
                <MuiLink
                  key={`${crumb.id ?? "root"}-${idx}`}
                  component="button"
                  type="button"
                  underline="hover"
                  data-testid={`sales-team-crumb-${idx}`}
                  onClick={() => jumpToCrumb(idx)}
                  sx={{ minHeight: 44, display: "inline-flex", alignItems: "center" }}
                >
                  {idx === 0 ? m.team.rootCrumb : crumb.label}
                </MuiLink>
              ),
            )}
          </Breadcrumbs>

          <Card sx={{ p: 2 }}>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              spacing={2}
              alignItems={{ sm: "flex-start" }}
            >
              <TextField
                data-testid="sales-team-search-field"
                label={m.team.searchLabel}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                helperText={searchInput.trim().length === 1 ? m.team.searchHint : undefined}
                autoComplete="off"
                fullWidth
                inputProps={{
                  "data-testid": "sales-team-search",
                  style: { minHeight: 28 },
                }}
              />
              <FormControl sx={{ minWidth: { xs: "100%", sm: 160 } }}>
                <InputLabel id="sales-team-status-label">{m.team.statusLabel}</InputLabel>
                <Select
                  data-testid="sales-team-status-field"
                  name="status"
                  labelId="sales-team-status-label"
                  label={m.team.statusLabel}
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value as "active" | "inactive" | "all");
                    setOffset(0);
                  }}
                  SelectDisplayProps={{
                    ...({ "data-testid": "sales-team-status" } as Record<string, string>),
                    style: { minHeight: 28, display: "flex", alignItems: "center" },
                  }}
                >
                  <MenuItem
                    value="active"
                    data-testid="sales-team-status-active"
                    sx={{ minHeight: 44 }}
                  >
                    {m.active}
                  </MenuItem>
                  <MenuItem
                    value="inactive"
                    data-testid="sales-team-status-inactive"
                    sx={{ minHeight: 44 }}
                  >
                    {m.inactive}
                  </MenuItem>
                  <MenuItem value="all" data-testid="sales-team-status-all" sx={{ minHeight: 44 }}>
                    {m.all}
                  </MenuItem>
                </Select>
              </FormControl>
            </Stack>
          </Card>

          {loading ? (
            <LoadingState testId="sales-team-loading" m={m} />
          ) : error ? (
            <ErrorState
              testId="sales-team-error"
              retryTestId="sales-team-retry"
              error={error}
              m={m}
              onRetry={() => setReloadTick((t) => t + 1)}
            />
          ) : !data || data.items.length === 0 ? (
            <EmptyState testId="sales-team-empty" text={m.team.empty} />
          ) : (
            <>
              <Box sx={{ display: { xs: "flex", md: "none" }, flexDirection: "column", gap: 1.5 }}>
                {data.items.map((member) => (
                  <Card
                    key={member.employeeId}
                    data-testid={`sales-team-card-${member.employeeId}`}
                    sx={{ p: 2 }}
                  >
                    <Stack spacing={1}>
                      <Stack
                        direction="row"
                        justifyContent="space-between"
                        alignItems="flex-start"
                        gap={1}
                        flexWrap="wrap"
                      >
                        <Box>
                          <Typography fontWeight={600}>
                            <MuiLink
                              component={Link}
                              to={`/team/${member.employeeId}`}
                              state={{ memberName: `${member.name} (${member.employeeCode})` }}
                              data-testid={`sales-team-member-link-${member.employeeId}`}
                              underline="hover"
                            >
                              {member.name}
                            </MuiLink>
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {member.employeeCode} · {member.levelLabel}
                          </Typography>
                        </Box>
                        <Stack direction="row" gap={0.5} flexWrap="wrap">
                          {member.relation === "tail" && (
                            <Chip
                              size="small"
                              label={m.viewOnly}
                              color="warning"
                              data-testid={`sales-team-tail-${member.employeeId}`}
                            />
                          )}
                          <Chip
                            size="small"
                            label={attendanceLabel(member)}
                            color={
                              member.attendanceToday.state === "in"
                                ? "success"
                                : member.attendanceToday.state === "out"
                                  ? "default"
                                  : "warning"
                            }
                          />
                        </Stack>
                      </Stack>
                      <Typography variant="body2" color="text.secondary">
                        {m.team.manager}: {member.managerName ?? m.team.noManager}
                      </Typography>
                      <Stack direction="row" gap={1} flexWrap="wrap">
                        <Button
                          testId={`sales-team-open-${member.employeeId}`}
                          size="small"
                          onClick={() =>
                            navigate(`/team/${member.employeeId}`, {
                              state: { memberName: `${member.name} (${member.employeeCode})` },
                            })
                          }
                          sx={{ minHeight: 44 }}
                        >
                          {m.team.openMember}
                        </Button>
                        {member.directReports > 0 && (
                          <Button
                            testId={`sales-team-reports-${member.employeeId}`}
                            size="small"
                            onClick={() => drillDown(member)}
                            sx={{ minHeight: 44 }}
                          >
                            {m.team.directReports} ({member.directReports})
                          </Button>
                        )}
                      </Stack>
                    </Stack>
                  </Card>
                ))}
              </Box>

              <TableContainer
                component={Card}
                sx={{ display: { xs: "none", md: "block" } }}
                data-testid="sales-team-table"
              >
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>{m.name}</TableCell>
                      <TableCell>{m.employee}</TableCell>
                      <TableCell>{m.level}</TableCell>
                      <TableCell>{m.team.manager}</TableCell>
                      <TableCell>{m.team.attendanceToday}</TableCell>
                      <TableCell>{m.team.directReports}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {data.items.map((member) => (
                      <TableRow
                        key={member.employeeId}
                        hover
                        data-testid={`sales-team-row-${member.employeeId}`}
                        onClick={() =>
                          navigate(`/team/${member.employeeId}`, {
                            state: { memberName: `${member.name} (${member.employeeCode})` },
                          })
                        }
                        sx={{ cursor: "pointer" }}
                      >
                        <TableCell>
                          <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
                            <MuiLink
                              component={Link}
                              to={`/team/${member.employeeId}`}
                              state={{ memberName: `${member.name} (${member.employeeCode})` }}
                              data-testid={`sales-team-row-link-${member.employeeId}`}
                              onClick={(e) => e.stopPropagation()}
                              underline="hover"
                            >
                              {member.name}
                            </MuiLink>
                            {member.relation === "tail" && (
                              <Chip
                                size="small"
                                label={m.viewOnly}
                                color="warning"
                                data-testid={`sales-team-row-tail-${member.employeeId}`}
                              />
                            )}
                          </Stack>
                        </TableCell>
                        <TableCell>{member.employeeCode}</TableCell>
                        <TableCell>{member.levelLabel}</TableCell>
                        <TableCell>{member.managerName ?? m.team.noManager}</TableCell>
                        <TableCell>{attendanceLabel(member)}</TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          {member.directReports > 0 ? (
                            <Button
                              testId={`sales-team-row-reports-${member.employeeId}`}
                              size="small"
                              onClick={() => drillDown(member)}
                              sx={{ minHeight: 44 }}
                            >
                              {member.directReports}
                            </Button>
                          ) : (
                            "0"
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>

              <Stack
                direction="row"
                alignItems="center"
                justifyContent="space-between"
                flexWrap="wrap"
                gap={1}
                data-testid="sales-team-pagination"
              >
                <Typography variant="body2" color="text.secondary">
                  {m.pageOf} {page} {m.of} {totalPages} ({total})
                </Typography>
                <Stack direction="row" gap={1}>
                  <Button
                    testId="sales-team-prev"
                    disabled={offset === 0}
                    onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                    sx={{ minHeight: 44 }}
                  >
                    {m.previous}
                  </Button>
                  <Button
                    testId="sales-team-next"
                    disabled={offset + PAGE_SIZE >= total}
                    onClick={() => setOffset(offset + PAGE_SIZE)}
                    sx={{ minHeight: 44 }}
                  >
                    {m.next}
                  </Button>
                </Stack>
              </Stack>
            </>
          )}
        </>
      )}
    </Stack>
  );
}
export default TeamScreen;
