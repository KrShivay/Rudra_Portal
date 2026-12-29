import { useState } from "react";
import {
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Switch,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Tabs,
  TextField,
} from "@mui/material";
import {
  Alert,
  Button,
  Dialog,
  Panel,
  Stack,
  StatusBadge,
  Typography,
  useLanguage,
  useToast,
} from "@rd/ui";
import {
  useCorrectAdminAttendanceEventMutation,
  useCreateAdminAttendanceGeofencePointMutation,
  useGetAdminAttendanceEventQuery,
  useGetAdminAttendanceGeofenceSettingsQuery,
  useGetAdminAttendanceTrackingSettingsQuery,
  useListAdminAttendanceEventsQuery,
  useListAdminAttendanceGeofencePointsQuery,
  useUpdateAdminAttendanceGeofencePointMutation,
  useUpdateAdminAttendanceGeofenceSettingsMutation,
  useUpdateAdminAttendanceTrackingSettingsMutation,
  type ListAdminAttendanceEventsApiArg,
} from "../api/generated-api";
import { QueryError, useSubmission } from "../forms";
import { can } from "../roles/access";
import { useProfile } from "../store";
import { attendanceMessages } from "./messages";

type EventStatus = "recorded" | "corrected" | "voided";

function attendanceSubject(row: {
  subject: string;
  employeeName: string | null;
  employeeCode: string | null;
}) {
  return row.employeeName && row.employeeCode
    ? `${row.employeeName} (${row.employeeCode})`
    : row.subject;
}

export default function AttendancePage() {
  const profile = useProfile();
  const { language } = useLanguage();
  const copy = attendanceMessages[language];
  const toast = useToast();

  const canCorrect = can(profile, "admin.attendance.correct");
  const canSettings = can(profile, "admin.attendance.settings");

  const [tab, setTab] = useState<"events" | "geofence">("events");

  // Filter drafts and applied query
  const [fromDraft, setFromDraft] = useState("");
  const [toDraft, setToDraft] = useState("");
  const [subjectDraft, setSubjectDraft] = useState("");
  const [statusDraft, setStatusDraft] = useState<"" | EventStatus>("");
  const [flaggedDraft, setFlaggedDraft] = useState<"" | "true" | "false">("");
  const [appliedFilters, setAppliedFilters] = useState<ListAdminAttendanceEventsApiArg>({});

  const eventsQuery = useListAdminAttendanceEventsQuery(appliedFilters);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const detailQuery = useGetAdminAttendanceEventQuery(
    { id: selectedId ?? "" },
    { skip: !selectedId },
  );

  // Correction dialog state (keeps input on failure)
  const [correctOpen, setCorrectOpen] = useState(false);
  const [correctStatus, setCorrectStatus] = useState<EventStatus>("corrected");
  const [correctReason, setCorrectReason] = useState("");
  const [correctValidationError, setCorrectValidationError] = useState<string | null>(null);
  const [correctMutation] = useCorrectAdminAttendanceEventMutation();
  const correctSubmission = useSubmission();

  // Geofence settings state
  const settingsQuery = useGetAdminAttendanceGeofenceSettingsQuery(undefined, {
    skip: tab !== "geofence",
  });
  const pointsQuery = useListAdminAttendanceGeofencePointsQuery(undefined, {
    skip: tab !== "geofence",
  });
  const [settingsDraft, setSettingsDraft] = useState<{
    enabled?: boolean;
    outsideAction?: "flag" | "reject";
    defaultRadiusM?: number;
  }>({});
  const [settingsReason, setSettingsReason] = useState("");
  const [settingsConfirmOpen, setSettingsConfirmOpen] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [updateSettings] = useUpdateAdminAttendanceGeofenceSettingsMutation();
  const settingsSubmission = useSubmission();

  // Employee location trail settings state
  const trackingQuery = useGetAdminAttendanceTrackingSettingsQuery(undefined, {
    skip: tab !== "geofence",
  });
  const [trackingDraft, setTrackingDraft] = useState<{
    trackingIntervalMinutes?: number;
    trackingEndTime?: string;
  }>({});
  const [trackingReason, setTrackingReason] = useState("");
  const [trackingConfirmOpen, setTrackingConfirmOpen] = useState(false);
  const [trackingError, setTrackingError] = useState<string | null>(null);
  const [updateTracking] = useUpdateAdminAttendanceTrackingSettingsMutation();
  const trackingSubmission = useSubmission();

  // Geofence point editor state
  const [pointDialogOpen, setPointDialogOpen] = useState(false);
  const [editingPointId, setEditingPointId] = useState<string | null>(null);
  const [pointName, setPointName] = useState("");
  const [pointType, setPointType] = useState<"office" | "beat">("office");
  const [scopeType, setScopeType] = useState<"global" | "team" | "user">("global");
  const [scopeValue, setScopeValue] = useState("");
  const [pointLat, setPointLat] = useState("");
  const [pointLon, setPointLon] = useState("");
  const [pointRadiusM, setPointRadiusM] = useState("200");
  const [pointValidationError, setPointValidationError] = useState<string | null>(null);
  const [createPoint] = useCreateAdminAttendanceGeofencePointMutation();
  const [updatePoint] = useUpdateAdminAttendanceGeofencePointMutation();
  const pointSubmission = useSubmission();

  // Toggle active/inactive confirm
  const [togglePointTarget, setTogglePointTarget] = useState<{
    id: string;
    name: string;
    nextStatus: "active" | "inactive";
  } | null>(null);

  const currentSettings = settingsQuery.data
    ? {
        enabled: settingsDraft.enabled ?? settingsQuery.data.enabled,
        outsideAction: settingsDraft.outsideAction ?? settingsQuery.data.outsideAction,
        defaultRadiusM: settingsDraft.defaultRadiusM ?? settingsQuery.data.defaultRadiusM,
      }
    : null;

  const currentTracking = trackingQuery.data
    ? {
        trackingIntervalMinutes:
          trackingDraft.trackingIntervalMinutes ?? trackingQuery.data.trackingIntervalMinutes,
        trackingEndTime: trackingDraft.trackingEndTime ?? trackingQuery.data.trackingEndTime,
      }
    : null;

  function openNewPointDialog() {
    setEditingPointId(null);
    setPointName("");
    setPointType("office");
    setScopeType("global");
    setScopeValue("");
    setPointLat("");
    setPointLon("");
    setPointRadiusM(String(currentSettings?.defaultRadiusM ?? 200));
    setPointValidationError(null);
    setPointDialogOpen(true);
  }

  function openEditPointDialog(point: NonNullable<typeof pointsQuery.data>["items"][number]) {
    setEditingPointId(point.id);
    setPointName(point.name);
    setPointType(point.pointType);
    setScopeType(point.scopeType);
    setScopeValue(point.scopeValue ?? "");
    setPointLat(String(point.lat));
    setPointLon(String(point.lon));
    setPointRadiusM(String(point.radiusM));
    setPointValidationError(null);
    setPointDialogOpen(true);
  }

  return (
    <Stack spacing={2} data-testid="admin-attendance-page">
      <Typography component="h1" variant="h1">
        {copy.title}
      </Typography>

      <Tabs
        value={tab}
        onChange={(_e, next: "events" | "geofence") => setTab(next)}
        data-testid="attendance-tabs"
      >
        <Tab value="events" label={copy.tabs.events} data-testid="attendance-tab-events" />
        <Tab value="geofence" label={copy.tabs.geofence} data-testid="attendance-tab-geofence" />
      </Tabs>

      {tab === "events" && (
        <Stack spacing={2} data-testid="attendance-events-panel">
          <Panel title={copy.filters.title}>
            <Stack
              direction={{ xs: "column", md: "row" }}
              spacing={1.5}
              alignItems={{ md: "flex-end" }}
              data-testid="attendance-filters"
            >
              <TextField
                data-testid="attendance-filter-from-field"
                label={copy.filters.from}
                type="date"
                size="small"
                InputLabelProps={{ shrink: true }}
                value={fromDraft}
                onChange={(e) => setFromDraft(e.target.value)}
                inputProps={{ "data-testid": "attendance-filter-from" }}
              />
              <TextField
                data-testid="attendance-filter-to-field"
                label={copy.filters.to}
                type="date"
                size="small"
                InputLabelProps={{ shrink: true }}
                value={toDraft}
                onChange={(e) => setToDraft(e.target.value)}
                inputProps={{ "data-testid": "attendance-filter-to" }}
              />
              <TextField
                data-testid="attendance-filter-subject-field"
                label={copy.filters.subject}
                size="small"
                value={subjectDraft}
                onChange={(e) => setSubjectDraft(e.target.value)}
                inputProps={{ "data-testid": "attendance-filter-subject" }}
              />
              <TextField
                data-testid="attendance-filter-status-field"
                select
                label={copy.filters.status}
                size="small"
                sx={{ minWidth: 140 }}
                value={statusDraft}
                onChange={(e) => setStatusDraft(e.target.value as "" | EventStatus)}
                inputProps={{ "data-testid": "attendance-filter-status" }}
              >
                <MenuItem value="" data-testid="attendance-filter-status-all">
                  {copy.filters.all}
                </MenuItem>
                <MenuItem value="recorded" data-testid="attendance-filter-status-recorded">
                  {copy.statuses.recorded}
                </MenuItem>
                <MenuItem value="corrected" data-testid="attendance-filter-status-corrected">
                  {copy.statuses.corrected}
                </MenuItem>
                <MenuItem value="voided" data-testid="attendance-filter-status-voided">
                  {copy.statuses.voided}
                </MenuItem>
              </TextField>
              <TextField
                data-testid="attendance-filter-flagged-field"
                select
                label={copy.filters.flagged}
                size="small"
                sx={{ minWidth: 160 }}
                value={flaggedDraft}
                onChange={(e) => setFlaggedDraft(e.target.value as "" | "true" | "false")}
                inputProps={{ "data-testid": "attendance-filter-flagged" }}
              >
                <MenuItem value="" data-testid="attendance-filter-flagged-all">
                  {copy.filters.all}
                </MenuItem>
                <MenuItem value="true" data-testid="attendance-filter-flagged-true">
                  {copy.filters.flaggedOnly}
                </MenuItem>
                <MenuItem value="false" data-testid="attendance-filter-flagged-false">
                  {copy.filters.cleanOnly}
                </MenuItem>
              </TextField>
              <Button
                variant="contained"
                data-testid="attendance-filter-apply"
                onClick={() =>
                  setAppliedFilters({
                    ...(fromDraft ? { from: fromDraft } : {}),
                    ...(toDraft ? { to: toDraft } : {}),
                    ...(subjectDraft.trim() ? { subject: subjectDraft.trim() } : {}),
                    ...(statusDraft ? { status: statusDraft } : {}),
                    ...(flaggedDraft ? { flagged: flaggedDraft } : {}),
                  })
                }
              >
                {copy.filters.apply}
              </Button>
              <Button
                variant="outlined"
                data-testid="attendance-filter-reset"
                onClick={() => {
                  setFromDraft("");
                  setToDraft("");
                  setSubjectDraft("");
                  setStatusDraft("");
                  setFlaggedDraft("");
                  setAppliedFilters({});
                }}
              >
                {copy.filters.reset}
              </Button>
            </Stack>
          </Panel>

          {eventsQuery.isError ? (
            <QueryError
              error={eventsQuery.error}
              retry={eventsQuery.refetch}
              testId="attendance-list-error"
            />
          ) : eventsQuery.isLoading ? (
            <Typography role="status" data-testid="attendance-list-loading">
              {copy.loading}
            </Typography>
          ) : !eventsQuery.data?.items.length ? (
            <Alert severity="info" data-testid="attendance-list-empty">
              {copy.emptyEvents}
            </Alert>
          ) : (
            <Panel title={copy.tabs.events}>
              <Table size="small" data-testid="attendance-events-table">
                <TableHead>
                  <TableRow>
                    <TableCell>{copy.columns.date}</TableCell>
                    <TableCell>{copy.columns.subject}</TableCell>
                    <TableCell>{copy.columns.type}</TableCell>
                    <TableCell>{copy.columns.geofence}</TableCell>
                    <TableCell>{copy.columns.status}</TableCell>
                    <TableCell>{copy.columns.recordedAt}</TableCell>
                    <TableCell align="right">{copy.columns.actions}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {eventsQuery.data.items.map((row) => (
                    <TableRow key={row.id} data-testid={`attendance-row-${row.id}`}>
                      <TableCell>{row.eventDate}</TableCell>
                      <TableCell>
                        <Typography variant="body2">{attendanceSubject(row)}</Typography>
                        {row.team && (
                          <Typography variant="caption" color="text.secondary">
                            {row.team}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>{copy.eventTypes[row.eventType]}</TableCell>
                      <TableCell>
                        <StatusBadge
                          status={
                            row.geofenceStatus === "inside"
                              ? "success"
                              : row.geofenceStatus === "not_checked"
                                ? "neutral"
                                : "failed"
                          }
                          label={copy.geofenceStatuses[row.geofenceStatus]}
                        />
                      </TableCell>
                      <TableCell>
                        <StatusBadge
                          status={row.status === "voided" ? "failed" : "success"}
                          label={copy.statuses[row.status]}
                        />
                      </TableCell>
                      <TableCell>{new Date(row.createdAt).toLocaleString()}</TableCell>
                      <TableCell align="right">
                        <Button
                          size="small"
                          variant="outlined"
                          data-testid={`attendance-view-${row.id}`}
                          onClick={() => {
                            setSelectedId(row.id);
                            setCorrectOpen(false);
                          }}
                        >
                          {copy.viewDetail}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Panel>
          )}
        </Stack>
      )}

      {tab === "geofence" && (
        <Stack spacing={2} data-testid="attendance-geofence-panel">
          {settingsQuery.isError ? (
            <QueryError
              error={settingsQuery.error}
              retry={settingsQuery.refetch}
              testId="attendance-geofence-settings-error"
            />
          ) : !currentSettings ? (
            <Typography role="status" data-testid="attendance-geofence-loading">
              {copy.loading}
            </Typography>
          ) : (
            <Panel title={copy.geofence.settingsTitle}>
              <Stack
                spacing={2}
                sx={{ maxWidth: 520 }}
                data-testid="attendance-geofence-settings-form"
              >
                <FormControlLabel
                  control={
                    <Switch
                      data-testid="attendance-geofence-enabled-switch"
                      checked={currentSettings.enabled}
                      disabled={!canSettings || settingsSubmission.busy}
                      onChange={(e) =>
                        setSettingsDraft((prev) => ({ ...prev, enabled: e.target.checked }))
                      }
                      inputProps={{ "data-testid": "attendance-geofence-enabled" } as never}
                    />
                  }
                  label={copy.geofence.enabled}
                />
                <TextField
                  data-testid="attendance-geofence-outside-action-field"
                  select
                  label={copy.geofence.outsideAction}
                  value={currentSettings.outsideAction}
                  disabled={!canSettings || settingsSubmission.busy}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      outsideAction: e.target.value as "flag" | "reject",
                    }))
                  }
                  inputProps={{ "data-testid": "attendance-geofence-outside-action" }}
                >
                  <MenuItem value="flag" data-testid="attendance-geofence-action-flag">
                    {copy.geofence.actionFlag}
                  </MenuItem>
                  <MenuItem value="reject" data-testid="attendance-geofence-action-reject">
                    {copy.geofence.actionReject}
                  </MenuItem>
                </TextField>
                <TextField
                  data-testid="attendance-geofence-default-radius-field"
                  label={copy.geofence.defaultRadiusM}
                  type="number"
                  value={currentSettings.defaultRadiusM}
                  disabled={!canSettings || settingsSubmission.busy}
                  onChange={(e) =>
                    setSettingsDraft((prev) => ({
                      ...prev,
                      defaultRadiusM: Number(e.target.value),
                    }))
                  }
                  inputProps={{
                    "data-testid": "attendance-geofence-default-radius",
                    min: 10,
                    max: 50000,
                  }}
                />
                {canSettings && (
                  <>
                    <TextField
                      data-testid="attendance-geofence-settings-reason-field"
                      label={copy.reason}
                      value={settingsReason}
                      disabled={settingsSubmission.busy}
                      onChange={(e) => setSettingsReason(e.target.value)}
                      inputProps={{ "data-testid": "attendance-geofence-settings-reason" }}
                    />
                    {settingsError && (
                      <Alert severity="error" data-testid="attendance-geofence-settings-validation">
                        {settingsError}
                      </Alert>
                    )}
                    {settingsSubmission.error && (
                      <Alert
                        severity="error"
                        data-testid="attendance-geofence-settings-submit-error"
                      >
                        {settingsSubmission.error.text}
                      </Alert>
                    )}
                    <Button
                      variant="contained"
                      disabled={settingsSubmission.busy}
                      data-testid="attendance-geofence-settings-save"
                      onClick={() => {
                        if (
                          !Number.isInteger(currentSettings.defaultRadiusM) ||
                          currentSettings.defaultRadiusM < 10 ||
                          currentSettings.defaultRadiusM > 50000
                        ) {
                          setSettingsError(copy.geofence.radiusInvalid);
                          return;
                        }
                        if (settingsReason.trim().length < 3) {
                          setSettingsError(copy.reasonRequired);
                          return;
                        }
                        setSettingsError(null);
                        setSettingsConfirmOpen(true);
                      }}
                    >
                      {copy.geofence.saveSettings}
                    </Button>
                  </>
                )}
              </Stack>
            </Panel>
          )}

          <Panel title={copy.tracking.settingsTitle}>
            {trackingQuery.isError ? (
              <QueryError
                error={trackingQuery.error}
                retry={trackingQuery.refetch}
                testId="attendance-tracking-settings-error"
              />
            ) : !currentTracking ? (
              <Typography role="status" data-testid="attendance-tracking-loading">
                {copy.loading}
              </Typography>
            ) : (
              <Stack
                spacing={2}
                sx={{ maxWidth: 520 }}
                data-testid="attendance-tracking-settings-form"
              >
                <TextField
                  data-testid="attendance-tracking-interval-field"
                  label={copy.tracking.intervalMinutes}
                  type="number"
                  value={currentTracking.trackingIntervalMinutes}
                  disabled={!canSettings || trackingSubmission.busy}
                  onChange={(e) =>
                    setTrackingDraft((prev) => ({
                      ...prev,
                      trackingIntervalMinutes: Number(e.target.value),
                    }))
                  }
                  inputProps={{ "data-testid": "attendance-tracking-interval", min: 1, max: 60 }}
                />
                <TextField
                  data-testid="attendance-tracking-end-time-field"
                  label={copy.tracking.endTime}
                  helperText={copy.tracking.appliesFrom}
                  value={currentTracking.trackingEndTime}
                  disabled={!canSettings || trackingSubmission.busy}
                  onChange={(e) =>
                    setTrackingDraft((prev) => ({
                      ...prev,
                      trackingEndTime: e.target.value,
                    }))
                  }
                  inputProps={{
                    "data-testid": "attendance-tracking-end-time",
                    placeholder: "20:00",
                    maxLength: 5,
                  }}
                />
                {canSettings && (
                  <>
                    <TextField
                      data-testid="attendance-tracking-settings-reason-field"
                      label={copy.reason}
                      value={trackingReason}
                      disabled={trackingSubmission.busy}
                      onChange={(e) => setTrackingReason(e.target.value)}
                      inputProps={{ "data-testid": "attendance-tracking-settings-reason" }}
                    />
                    {trackingError && (
                      <Alert severity="error" data-testid="attendance-tracking-settings-validation">
                        {trackingError}
                      </Alert>
                    )}
                    {trackingSubmission.error && (
                      <Alert
                        severity="error"
                        data-testid="attendance-tracking-settings-submit-error"
                      >
                        {trackingSubmission.error.text}
                      </Alert>
                    )}
                    <Button
                      variant="contained"
                      disabled={trackingSubmission.busy}
                      data-testid="attendance-tracking-settings-save"
                      onClick={() => {
                        if (
                          !Number.isInteger(currentTracking.trackingIntervalMinutes) ||
                          currentTracking.trackingIntervalMinutes < 1 ||
                          currentTracking.trackingIntervalMinutes > 60
                        ) {
                          setTrackingError(copy.tracking.intervalInvalid);
                          return;
                        }
                        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(currentTracking.trackingEndTime)) {
                          setTrackingError(copy.tracking.endTimeInvalid);
                          return;
                        }
                        if (trackingReason.trim().length < 3) {
                          setTrackingError(copy.reasonRequired);
                          return;
                        }
                        setTrackingError(null);
                        setTrackingConfirmOpen(true);
                      }}
                    >
                      {copy.tracking.saveSettings}
                    </Button>
                  </>
                )}
              </Stack>
            )}
          </Panel>

          <Panel
            title={copy.geofence.pointsTitle}
            actions={
              canSettings ? (
                <Button
                  variant="contained"
                  size="small"
                  data-testid="attendance-geofence-add-point"
                  onClick={openNewPointDialog}
                >
                  {copy.geofence.addPoint}
                </Button>
              ) : undefined
            }
          >
            {pointsQuery.isError ? (
              <QueryError
                error={pointsQuery.error}
                retry={pointsQuery.refetch}
                testId="attendance-geofence-points-error"
              />
            ) : pointsQuery.isLoading ? (
              <Typography role="status">{copy.loading}</Typography>
            ) : !pointsQuery.data?.items.length ? (
              <Alert severity="info" data-testid="attendance-geofence-points-empty">
                {copy.geofence.emptyPoints}
              </Alert>
            ) : (
              <Table size="small" data-testid="attendance-geofence-points-table">
                <TableHead>
                  <TableRow>
                    <TableCell>{copy.geofence.pointName}</TableCell>
                    <TableCell>{copy.geofence.pointType}</TableCell>
                    <TableCell>{copy.geofence.scopeType}</TableCell>
                    <TableCell>{copy.geofence.radiusM}</TableCell>
                    <TableCell>{copy.geofence.pointStatus}</TableCell>
                    {canSettings && <TableCell align="right">{copy.columns.actions}</TableCell>}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {pointsQuery.data.items.map((pt) => (
                    <TableRow key={pt.id} data-testid={`attendance-point-row-${pt.id}`}>
                      <TableCell>{pt.name}</TableCell>
                      <TableCell>{copy.geofence.pointTypes[pt.pointType]}</TableCell>
                      <TableCell>
                        {copy.geofence.scopeTypes[pt.scopeType]}
                        {pt.scopeValue ? `: ${pt.scopeValue}` : ""}
                      </TableCell>
                      <TableCell>{pt.radiusM}</TableCell>
                      <TableCell>
                        <StatusBadge
                          status={pt.status === "active" ? "success" : "neutral"}
                          label={copy.geofence[pt.status]}
                        />
                      </TableCell>
                      {canSettings && (
                        <TableCell align="right">
                          <Stack direction="row" spacing={1} justifyContent="flex-end">
                            <Button
                              size="small"
                              variant="outlined"
                              data-testid={`attendance-point-edit-${pt.id}`}
                              onClick={() => openEditPointDialog(pt)}
                            >
                              {copy.geofence.edit}
                            </Button>
                            <Button
                              size="small"
                              variant="outlined"
                              color={pt.status === "active" ? "warning" : "primary"}
                              data-testid={`attendance-point-toggle-${pt.id}`}
                              onClick={() =>
                                setTogglePointTarget({
                                  id: pt.id,
                                  name: pt.name,
                                  nextStatus: pt.status === "active" ? "inactive" : "active",
                                })
                              }
                            >
                              {pt.status === "active"
                                ? copy.geofence.disable
                                : copy.geofence.enable}
                            </Button>
                          </Stack>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Panel>
        </Stack>
      )}

      {/* Event Detail Dialog */}
      <Dialog
        open={Boolean(selectedId)}
        onClose={() => setSelectedId(null)}
        maxWidth="sm"
        fullWidth
        data-testid="attendance-detail-dialog"
      >
        <DialogTitle>{copy.detailTitle}</DialogTitle>
        <DialogContent dividers>
          {detailQuery.isError ? (
            <QueryError
              error={detailQuery.error}
              retry={detailQuery.refetch}
              testId="attendance-detail-error"
            />
          ) : !detailQuery.data ? (
            <Typography role="status" data-testid="attendance-detail-loading">
              {copy.loading}
            </Typography>
          ) : (
            <Stack spacing={1} data-testid="attendance-detail-content">
              <Typography variant="body2">
                <strong>{copy.detailFields.id}:</strong> {detailQuery.data.id}
              </Typography>
              <Typography variant="body2">
                <strong>{copy.detailFields.client}:</strong>{" "}
                {detailQuery.data.clientName ?? copy.none} ({detailQuery.data.tenant ?? copy.none})
              </Typography>
              <Typography variant="body2">
                <strong>{copy.detailFields.subject}:</strong> {attendanceSubject(detailQuery.data)}
              </Typography>
              <Typography variant="body2">
                <strong>{copy.detailFields.team}:</strong> {detailQuery.data.team ?? copy.none}
              </Typography>
              <Typography variant="body2">
                <strong>{copy.detailFields.type}:</strong>{" "}
                {copy.eventTypes[detailQuery.data.eventType]}
              </Typography>
              <Typography variant="body2">
                <strong>{copy.detailFields.date}:</strong> {detailQuery.data.eventDate}
              </Typography>
              <Typography variant="body2">
                <strong>{copy.detailFields.liveness}:</strong>{" "}
                {detailQuery.data.livenessPassed ? copy.yes : copy.no}
              </Typography>
              <Typography variant="body2">
                <strong>{copy.detailFields.location}:</strong> {detailQuery.data.lat.toFixed(6)},{" "}
                {detailQuery.data.lon.toFixed(6)} (±
                {detailQuery.data.accuracy} m)
              </Typography>
              <Typography variant="body2">
                <strong>{copy.detailFields.mock}:</strong>{" "}
                {detailQuery.data.isMock ? copy.yes : copy.no}
              </Typography>
              <Typography variant="body2">
                <strong>{copy.detailFields.geofenceStatus}:</strong>{" "}
                {copy.geofenceStatuses[detailQuery.data.geofenceStatus]}
              </Typography>
              <Typography variant="body2">
                <strong>{copy.detailFields.geofencePoint}:</strong>{" "}
                {detailQuery.data.geofencePointName ?? copy.none}
                {detailQuery.data.geofenceDistanceM !== null
                  ? ` (${detailQuery.data.geofenceDistanceM} m)`
                  : ""}
              </Typography>
              <Typography variant="body2">
                <strong>{copy.detailFields.selfieFileId}:</strong>{" "}
                {detailQuery.data.selfieFileId ?? copy.none}
              </Typography>
              <Typography variant="body2">
                <strong>{copy.detailFields.status}:</strong>{" "}
                {copy.statuses[detailQuery.data.status]}
              </Typography>
              {detailQuery.data.correctedBy && (
                <Typography variant="body2">
                  <strong>{copy.detailFields.correctedBy}:</strong> {detailQuery.data.correctedBy} (
                  {detailQuery.data.correctionReason ?? copy.none})
                </Typography>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          {canCorrect && detailQuery.data && (
            <Button
              variant="contained"
              data-testid="attendance-detail-correct-open"
              onClick={() => {
                setCorrectStatus(detailQuery.data!.status === "voided" ? "recorded" : "voided");
                setCorrectReason("");
                setCorrectValidationError(null);
                setCorrectOpen(true);
              }}
            >
              {copy.correctButton}
            </Button>
          )}
          <Button data-testid="attendance-detail-close" onClick={() => setSelectedId(null)}>
            {copy.close}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Correction Confirmation Dialog (keeps input on failure) */}
      <Dialog
        open={correctOpen}
        onClose={() => !correctSubmission.busy && setCorrectOpen(false)}
        maxWidth="xs"
        fullWidth
        data-testid="attendance-correct-dialog"
      >
        <DialogTitle>{copy.correctTitle}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField
              data-testid="attendance-correct-status-field"
              select
              label={copy.newStatus}
              value={correctStatus}
              disabled={correctSubmission.busy}
              onChange={(e) => setCorrectStatus(e.target.value as EventStatus)}
              inputProps={{ "data-testid": "attendance-correct-status" }}
            >
              <MenuItem value="recorded" data-testid="attendance-correct-status-recorded">
                {copy.statuses.recorded}
              </MenuItem>
              <MenuItem value="corrected" data-testid="attendance-correct-status-corrected">
                {copy.statuses.corrected}
              </MenuItem>
              <MenuItem value="voided" data-testid="attendance-correct-status-voided">
                {copy.statuses.voided}
              </MenuItem>
            </TextField>
            <TextField
              data-testid="attendance-correct-reason-field"
              label={copy.reason}
              multiline
              minRows={2}
              value={correctReason}
              disabled={correctSubmission.busy}
              onChange={(e) => setCorrectReason(e.target.value)}
              inputProps={{ "data-testid": "attendance-correct-reason" }}
            />
            {correctValidationError && (
              <Alert severity="error" data-testid="attendance-correct-validation-error">
                {correctValidationError}
              </Alert>
            )}
            {correctSubmission.error && (
              <Alert severity="error" data-testid="attendance-correct-submit-error">
                {correctSubmission.error.text}
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            disabled={correctSubmission.busy}
            data-testid="attendance-correct-cancel"
            onClick={() => setCorrectOpen(false)}
          >
            {copy.cancel}
          </Button>
          <Button
            variant="contained"
            disabled={correctSubmission.busy}
            data-testid="attendance-correct-confirm"
            onClick={() => {
              if (!selectedId) return;
              const trimmed = correctReason.trim();
              if (trimmed.length < 3) {
                setCorrectValidationError(copy.reasonRequired);
                return;
              }
              setCorrectValidationError(null);
              void correctSubmission.run(async () => {
                await correctMutation({
                  id: selectedId,
                  body: { status: correctStatus, reason: trimmed },
                }).unwrap();
                setCorrectOpen(false);
                toast.notify({ severity: "success", message: copy.correctedToast });
                void detailQuery.refetch();
                void eventsQuery.refetch();
              });
            }}
          >
            {copy.confirmCorrect}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Geofence Settings Confirm Dialog */}
      <Dialog
        open={settingsConfirmOpen}
        onClose={() => !settingsSubmission.busy && setSettingsConfirmOpen(false)}
        maxWidth="xs"
        fullWidth
        data-testid="attendance-geofence-settings-confirm-dialog"
      >
        <DialogTitle>{copy.geofence.confirmSettingsTitle}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">{settingsReason.trim()}</Typography>
        </DialogContent>
        <DialogActions>
          <Button
            disabled={settingsSubmission.busy}
            data-testid="attendance-geofence-settings-confirm-cancel"
            onClick={() => setSettingsConfirmOpen(false)}
          >
            {copy.cancel}
          </Button>
          <Button
            variant="contained"
            disabled={settingsSubmission.busy}
            data-testid="attendance-geofence-settings-confirm-apply"
            onClick={() => {
              if (!currentSettings) return;
              setSettingsConfirmOpen(false);
              void settingsSubmission.run(async () => {
                await updateSettings({
                  body: { ...currentSettings, reason: settingsReason.trim() },
                }).unwrap();
                setSettingsDraft({});
                setSettingsReason("");
                toast.notify({ severity: "success", message: copy.geofence.settingsSaved });
                void settingsQuery.refetch();
              });
            }}
          >
            {copy.geofence.saveSettings}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Tracking Settings Confirm Dialog */}
      <Dialog
        open={trackingConfirmOpen}
        onClose={() => !trackingSubmission.busy && setTrackingConfirmOpen(false)}
        maxWidth="xs"
        fullWidth
        data-testid="attendance-tracking-settings-confirm-dialog"
      >
        <DialogTitle>{copy.tracking.confirmSettingsTitle}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">{trackingReason.trim()}</Typography>
        </DialogContent>
        <DialogActions>
          <Button
            disabled={trackingSubmission.busy}
            data-testid="attendance-tracking-settings-confirm-cancel"
            onClick={() => setTrackingConfirmOpen(false)}
          >
            {copy.cancel}
          </Button>
          <Button
            variant="contained"
            disabled={trackingSubmission.busy}
            data-testid="attendance-tracking-settings-confirm-apply"
            onClick={() => {
              if (!currentTracking) return;
              setTrackingConfirmOpen(false);
              void trackingSubmission.run(async () => {
                await updateTracking({
                  body: { ...currentTracking, reason: trackingReason.trim() },
                }).unwrap();
                setTrackingDraft({});
                setTrackingReason("");
                toast.notify({ severity: "success", message: copy.tracking.settingsSaved });
                void trackingQuery.refetch();
              });
            }}
          >
            {copy.tracking.saveSettings}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Geofence Point Create/Edit Dialog */}
      <Dialog
        open={pointDialogOpen}
        onClose={() => !pointSubmission.busy && setPointDialogOpen(false)}
        maxWidth="xs"
        fullWidth
        data-testid="attendance-point-dialog"
      >
        <DialogTitle>
          {editingPointId ? copy.geofence.editPoint : copy.geofence.addPoint}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={1.5} sx={{ pt: 1 }}>
            <TextField
              data-testid="attendance-point-name-field"
              label={copy.geofence.pointName}
              value={pointName}
              disabled={pointSubmission.busy}
              onChange={(e) => setPointName(e.target.value)}
              inputProps={{ "data-testid": "attendance-point-name" }}
            />
            <TextField
              data-testid="attendance-point-type-field"
              select
              label={copy.geofence.pointType}
              value={pointType}
              disabled={pointSubmission.busy}
              onChange={(e) => setPointType(e.target.value as "office" | "beat")}
              inputProps={{ "data-testid": "attendance-point-type" }}
            >
              <MenuItem value="office" data-testid="attendance-point-type-office">
                {copy.geofence.pointTypes.office}
              </MenuItem>
              <MenuItem value="beat" data-testid="attendance-point-type-beat">
                {copy.geofence.pointTypes.beat}
              </MenuItem>
            </TextField>
            <TextField
              data-testid="attendance-point-scope-type-field"
              select
              label={copy.geofence.scopeType}
              value={scopeType}
              disabled={pointSubmission.busy}
              onChange={(e) => setScopeType(e.target.value as "global" | "team" | "user")}
              inputProps={{ "data-testid": "attendance-point-scope-type" }}
            >
              <MenuItem value="global" data-testid="attendance-point-scope-global">
                {copy.geofence.scopeTypes.global}
              </MenuItem>
              <MenuItem value="team" data-testid="attendance-point-scope-team">
                {copy.geofence.scopeTypes.team}
              </MenuItem>
              <MenuItem value="user" data-testid="attendance-point-scope-user">
                {copy.geofence.scopeTypes.user}
              </MenuItem>
            </TextField>
            {scopeType !== "global" && (
              <TextField
                data-testid="attendance-point-scope-value-field"
                label={copy.geofence.scopeValue}
                value={scopeValue}
                disabled={pointSubmission.busy}
                onChange={(e) => setScopeValue(e.target.value)}
                inputProps={{ "data-testid": "attendance-point-scope-value" }}
              />
            )}
            <TextField
              data-testid="attendance-point-lat-field"
              label={copy.geofence.lat}
              type="number"
              value={pointLat}
              disabled={pointSubmission.busy}
              onChange={(e) => setPointLat(e.target.value)}
              inputProps={{ "data-testid": "attendance-point-lat", step: "any" }}
            />
            <TextField
              data-testid="attendance-point-lon-field"
              label={copy.geofence.lon}
              type="number"
              value={pointLon}
              disabled={pointSubmission.busy}
              onChange={(e) => setPointLon(e.target.value)}
              inputProps={{ "data-testid": "attendance-point-lon", step: "any" }}
            />
            <TextField
              data-testid="attendance-point-radius-field"
              label={copy.geofence.radiusM}
              type="number"
              value={pointRadiusM}
              disabled={pointSubmission.busy}
              onChange={(e) => setPointRadiusM(e.target.value)}
              inputProps={{ "data-testid": "attendance-point-radius" }}
            />
            {pointValidationError && (
              <Alert severity="error" data-testid="attendance-point-validation-error">
                {pointValidationError}
              </Alert>
            )}
            {pointSubmission.error && (
              <Alert severity="error" data-testid="attendance-point-submit-error">
                {pointSubmission.error.text}
              </Alert>
            )}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            disabled={pointSubmission.busy}
            data-testid="attendance-point-cancel"
            onClick={() => setPointDialogOpen(false)}
          >
            {copy.cancel}
          </Button>
          <Button
            variant="contained"
            disabled={pointSubmission.busy}
            data-testid="attendance-point-save"
            onClick={() => {
              const trimmedName = pointName.trim();
              const latNum = Number(pointLat);
              const lonNum = Number(pointLon);
              const radNum = Number(pointRadiusM);
              if (trimmedName.length < 2) {
                setPointValidationError(copy.geofence.nameRequired);
                return;
              }
              if (scopeType !== "global" && !scopeValue.trim()) {
                setPointValidationError(copy.geofence.scopeValueRequired);
                return;
              }
              if (
                !Number.isFinite(latNum) ||
                latNum < -90 ||
                latNum > 90 ||
                !Number.isFinite(lonNum) ||
                lonNum < -180 ||
                lonNum > 180
              ) {
                setPointValidationError(copy.geofence.coordsInvalid);
                return;
              }
              if (!Number.isInteger(radNum) || radNum < 10 || radNum > 50000) {
                setPointValidationError(copy.geofence.radiusInvalid);
                return;
              }
              setPointValidationError(null);
              void pointSubmission.run(async () => {
                if (editingPointId) {
                  await updatePoint({
                    id: editingPointId,
                    body: {
                      name: trimmedName,
                      pointType,
                      scopeType,
                      scopeValue: scopeType === "global" ? null : scopeValue.trim(),
                      lat: latNum,
                      lon: lonNum,
                      radiusM: radNum,
                    },
                  }).unwrap();
                } else {
                  await createPoint({
                    body: {
                      name: trimmedName,
                      pointType,
                      scopeType,
                      scopeValue: scopeType === "global" ? null : scopeValue.trim(),
                      lat: latNum,
                      lon: lonNum,
                      radiusM: radNum,
                    },
                  }).unwrap();
                }
                setPointDialogOpen(false);
                toast.notify({ severity: "success", message: copy.geofence.pointSaved });
                void pointsQuery.refetch();
              });
            }}
          >
            {copy.geofence.savePoint}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Geofence Point Toggle Status Confirm Dialog */}
      <Dialog
        open={Boolean(togglePointTarget)}
        onClose={() => !pointSubmission.busy && setTogglePointTarget(null)}
        maxWidth="xs"
        fullWidth
        data-testid="attendance-point-toggle-dialog"
      >
        <DialogTitle>{copy.geofence.confirmPointTitle}</DialogTitle>
        <DialogContent>
          <Typography variant="body2">
            {togglePointTarget?.name} →{" "}
            {togglePointTarget?.nextStatus === "active"
              ? copy.geofence.active
              : copy.geofence.inactive}
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button
            disabled={pointSubmission.busy}
            data-testid="attendance-point-toggle-cancel"
            onClick={() => setTogglePointTarget(null)}
          >
            {copy.cancel}
          </Button>
          <Button
            variant="contained"
            disabled={pointSubmission.busy}
            data-testid="attendance-point-toggle-confirm"
            onClick={() => {
              if (!togglePointTarget) return;
              const target = togglePointTarget;
              setTogglePointTarget(null);
              void pointSubmission.run(async () => {
                await updatePoint({
                  id: target.id,
                  body: { status: target.nextStatus },
                }).unwrap();
                toast.notify({ severity: "success", message: copy.geofence.pointSaved });
                void pointsQuery.refetch();
              });
            }}
          >
            {togglePointTarget?.nextStatus === "active"
              ? copy.geofence.enable
              : copy.geofence.disable}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
