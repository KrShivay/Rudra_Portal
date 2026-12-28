import { useState, type FormEvent } from "react";
import { Divider, Skeleton, TableCell, TableRow, TextField } from "@mui/material";
import VisibilityOffOutlined from "@mui/icons-material/VisibilityOffOutlined";
import VisibilityOutlined from "@mui/icons-material/VisibilityOutlined";
import {
  statusLabel,
  formatDateTime,
  Box,
  Button,
  Chip,
  CopyableId,
  DataTable,
  KeyValueList,
  PageHeader,
  Panel,
  Paper,
  Stack,
  StatusBadge,
  StatusFilters,
  Typography,
  monoSx,
  Alert,
  usePackMessages,
} from "@rd/ui";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { skipToken } from "@reduxjs/toolkit/query";
import { appDeviceRevocationMessages } from "../../../bff/src/platform/messages/app-device";
import {
  api,
  useGetAdminAgentsV1Query,
  useGetAdminAgentsV1ByIdQuery,
  useGetAdminAgentsV1ByIdAppDeviceQuery,
  useGetAdminAgentsV1ByIdMoneySubmissionsQuery,
  type GetAdminAuthV1MeApiResponse,
} from "./api/generated-api";
import {
  ActionDialog,
  field,
  QueryError,
  TemporaryPasswordDelivery,
  TemporaryPasswordExpiry,
  type TemporaryPasswordDeliveryResult,
} from "./forms";
import { AgentKycRecord } from "./kyc-record";
import { describeError, messages as m } from "./messages";
import { showOutcome } from "./outcome";
import { useAdminDispatch } from "./store";
import { useLocalTable } from "./table-helpers";
import { can } from "./roles/access";

type AgentProfile = Pick<GetAdminAuthV1MeApiResponse, "role" | "permissions">;
const canManageAgents = (profile: AgentProfile) => can(profile, "admin.agents.manage");
const canReset = (profile: AgentProfile) => can(profile, "admin.agents.credentials.reset");
const canEditProofs = (profile: AgentProfile) => can(profile, "admin.agents.proofs.edit");
const canManageIntegrityExemption = (profile: AgentProfile) =>
  can(profile, "admin.agents.integrity-exemption.manage");
const services = (data: FormData) =>
  field(data, "services")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
export const agentSearchHtmlPattern = "(?:[0-9]{8}|[0-9]{10}|[A-Za-z]{5}[0-9]{4}[A-Za-z])";
const agentSearchPattern = new RegExp(`^${agentSearchHtmlPattern}$`);
const normalizeSearch = (raw: string) => {
  const trimmed = raw.trim();
  return /^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/.test(trimmed) ? trimmed.toUpperCase() : trimmed;
};

function agentStatus(status: string, blockedLabel: string) {
  if (status === "suspended") return <StatusBadge status="failed" label={blockedLabel} />;
  return (
    <StatusBadge
      status={status === "active" ? "success" : status === "approved" ? "info" : "neutral"}
      label={status === "approved" ? "Approved" : statusLabel(status)}
    />
  );
}

export function Agents({ profile }: { profile: AgentProfile }) {
  const [params, setParams] = useSearchParams();
  const pack = usePackMessages("admin.messages", m);
  const mobile = params.get("mobile") ?? "";
  const [input, setInput] = useState(mobile);
  const [syncedMobile, setSyncedMobile] = useState(mobile);
  const [invalidSearch, setInvalidSearch] = useState(false);
  if (mobile !== syncedMobile) {
    setSyncedMobile(mobile);
    setInput(mobile);
    setInvalidSearch(false);
  }
  const query = useGetAdminAgentsV1Query(agentSearchPattern.test(mobile) ? { mobile } : skipToken);
  const [create, setCreate] = useState(false);
  const [deliveryState, setDeliveryState] = useState<{
    agentId: string;
    delivery: TemporaryPasswordDeliveryResult;
  }>();
  const [retrying, setRetrying] = useState(false);
  const dispatch = useAdminDispatch();

  const statusOptions = [...new Set(query.currentData?.map(({ status }) => status))].map(
    (status) => ({
      value: status,
      label:
        status === "approved"
          ? "Approved"
          : status === "suspended"
            ? pack.blockedStatus
            : statusLabel(status),
    }),
  );

  const table = useLocalTable({
    rows: query.currentData,
    getStatus: (agent) => agent.status,
    testId: "admin-agents-table",
  });

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = normalizeSearch(field(new FormData(event.currentTarget), "mobile"));
    const valid = agentSearchPattern.test(normalized);
    setInvalidSearch(!valid);
    if (!valid) return;
    table.clearFilters();
    setParams({ mobile: normalized });
  }

  async function createAgent(data: FormData) {
    const result = await dispatch(
      api.endpoints.postAdminAgentsV1.initiate(
        {
          body: {
            mobile: field(data, "mobile"),
            name: field(data, "name").trim(),
            entitlements: services(data),
          },
        },
        { track: false },
      ),
    ).unwrap();
    setCreate(false);
    setDeliveryState({ agentId: result.agent.id, delivery: result.delivery });
    if (!query.isUninitialized) void query.refetch();
  }

  async function retryAgentReset() {
    if (!deliveryState) return;
    setRetrying(true);
    try {
      const result = await dispatch(
        api.endpoints.postAdminAgentsV1ByIdPasswordReset.initiate(
          { id: deliveryState.agentId },
          { track: false },
        ),
      ).unwrap();
      setDeliveryState({ agentId: deliveryState.agentId, delivery: result.delivery });
    } finally {
      setRetrying(false);
    }
  }

  const emptyMessage =
    table.matches.length === 0
      ? query.currentData?.length
        ? "No results match these filters."
        : query.currentData
          ? m.noAgents
          : query.isUninitialized
            ? "Find an agent"
            : undefined
      : undefined;

  return (
    <Stack spacing={2} data-testid="admin-agents-screen">
      <PageHeader
        title={m.agents}
        actions={
          canManageAgents(profile) && (
            <Button
              variant="contained"
              testId="admin-agents-create"
              onClick={() => setCreate(true)}
            >
              {m.createAgent}
            </Button>
          )
        }
      />
      <DataTable
        title={m.agents}
        testId="admin-agents-table"
        columns={[m.name, m.mobile, m.agentId, m.status]}
        showCompactToggle
        loading={query.isFetching && !query.currentData}
        error={query.isError ? describeError(query.error).text : undefined}
        onRetry={() => void query.refetch()}
        retryLabel={m.retry}
        empty={emptyMessage}
        emptyDescription={
          query.currentData?.length
            ? "Change or clear the status filter to see more results."
            : "Search by agent code, mobile number or PAN."
        }
        emptyAction={
          table.status ? (
            <Button
              size="small"
              variant="outlined"
              testId="admin-agents-clear-filters"
              onClick={table.clearFilters}
            >
              Clear filters
            </Button>
          ) : undefined
        }
        filters={{
          label: "Filter agents",
          testId: "agents-filters",
          hasActiveFilters: Boolean(table.status),
          onClear: table.clearFilters,
          form: { onSubmit: search, label: m.search, noValidate: true },
          children: (
            <>
              <TextField
                data-testid="admin-agents-search-field"
                id="agent-mobile-search"
                name="mobile"
                label={m.agentLookup}
                value={input}
                onChange={(event) => {
                  setInput(event.target.value);
                  setInvalidSearch(false);
                }}
                onBlur={() =>
                  setInvalidSearch(!!input.trim() && !agentSearchPattern.test(input.trim()))
                }
                required
                size="small"
                type="search"
                error={invalidSearch}
                helperText={invalidSearch ? m.searchError : m.searchHint}
                inputProps={{
                  pattern: agentSearchHtmlPattern,
                  maxLength: 10,
                  "data-testid": "admin-agents-search-input",
                }}
                sx={{ minWidth: { sm: 260 } }}
              />

              {statusOptions.length > 1 && (
                <StatusFilters
                  options={statusOptions}
                  value={table.status}
                  onChange={table.setStatus}
                />
              )}
            </>
          ),
        }}
        pagination={table.pagination}
      >
        {table.pagedRows.map((agent) => (
          <TableRow key={agent.id} hover>
            <TableCell component="th" scope="row">
              <Button
                component={Link}
                testId={`admin-agent-open-${agent.id}`}
                to={`/agents/${agent.id}?${params.toString()}`}
                sx={{ textAlign: "start" }}
              >
                {agent.name}
              </Button>
            </TableCell>
            <TableCell>{agent.mobileMasked}</TableCell>
            <TableCell>
              <CopyableId value={agent.id} label="agent ID" />
            </TableCell>
            <TableCell>{agentStatus(agent.status, pack.blockedStatus)}</TableCell>
          </TableRow>
        ))}
      </DataTable>
      {create && (
        <ActionDialog
          twoColumns
          testId="admin-agent-create-dialog"
          title={m.createAgent}
          close={() => setCreate(false)}
          submit={createAgent}
        >
          {(fields, help) => (
            <>
              <TextField
                data-testid="admin-agent-create-name-field"
                name="name"
                label={m.name}
                required
                autoFocus
                inputProps={{ maxLength: 120, "data-testid": "admin-agent-create-name" }}
                {...help("name")}
              />
              <TextField
                data-testid="admin-agent-create-mobile-field"
                name="mobile"
                label={m.mobile}
                type="tel"
                required
                inputProps={{
                  pattern: "[6-9][0-9]{9}",
                  maxLength: 10,
                  inputMode: "numeric",
                  "data-testid": "admin-agent-create-mobile",
                }}
                {...help("mobile")}
              />
              <Entitlements invalid={fields.includes("entitlements")} />
            </>
          )}
        </ActionDialog>
      )}
      {deliveryState && (
        <TemporaryPasswordDelivery
          delivery={deliveryState.delivery}
          close={() => setDeliveryState(undefined)}
          onRetryReset={() => void retryAgentReset()}
          retrying={retrying}
        />
      )}
    </Stack>
  );
}

function Entitlements({ initial = [], invalid }: { initial?: string[]; invalid: boolean }) {
  return (
    <TextField
      data-testid="admin-agent-services"
      name="services"
      sx={{ gridColumn: "1 / -1" }}
      label={m.entitlements}
      multiline
      minRows={3}
      defaultValue={initial.join("\n")}
      error={invalid}
      helperText={invalid ? m.invalidField : m.entitlementsHint}
    />
  );
}

const actionLabels = {
  pin: m.resetPin,
  tpin: m.resetTpin,
  password: m.resetPassword,
  cooldown: m.clearCooldown,
  proofs: m.editProofs,
  entitlements: m.editEntitlements,
  activate: m.activate,
  revokeAppDevice: "Revoke app device",
  grantExemption: "Exempt from Play Integrity",
  revokeExemption: "Revoke Play Integrity exemption",
};

export function AgentDetail({ profile }: { profile: AgentProfile }) {
  const pack = usePackMessages("admin.messages", m);
  const labels = { ...actionLabels, block: pack.blockAgent, restore: pack.restoreAgent };
  const { id } = useParams();
  const [params] = useSearchParams();
  const query = useGetAdminAgentsV1ByIdQuery(id ? { id } : skipToken);
  const agent = query.currentData;
  const deviceQuery = useGetAdminAgentsV1ByIdAppDeviceQuery(agent ? { id: agent.id } : skipToken, {
    refetchOnMountOrArgChange: true,
  });
  const device = deviceQuery.currentData;
  const submissionsQuery = useGetAdminAgentsV1ByIdMoneySubmissionsQuery(
    agent ? { id: agent.id } : skipToken,
  );
  const submissions = submissionsQuery.currentData ?? [];
  const dispatch = useAdminDispatch();
  const [action, setAction] = useState<keyof typeof labels>();
  const [delivery, setDelivery] = useState<TemporaryPasswordDeliveryResult>();
  const [retrying, setRetrying] = useState(false);
  const [showKyc, setShowKyc] = useState(false);
  const yesNo = (value: boolean) => (value ? m.yes : m.no);
  const date = (value: string | null) => (value ? formatDateTime(value) : m.none);

  async function save(data: FormData) {
    if (!agent) return;
    const id = agent.id;
    const options = { track: false };
    switch (action) {
      case "block":
      case "restore": {
        const body = { reason: field(data, "reason").trim() };
        const endpoint =
          action === "block" ? api.endpoints.suspendAdminAgent : api.endpoints.restoreAdminAgent;
        await dispatch(endpoint.initiate({ id, body }, options)).unwrap();
        showOutcome({
          severity: "success",
          title: action === "block" ? pack.agentBlocked : pack.agentRestored,
          message: action === "block" ? pack.agentBlockedDone : pack.agentRestoredDone,
        });
        break;
      }
      case "pin":
        await dispatch(
          api.endpoints.postAdminAgentsV1ByIdFactorsPinReset.initiate({ id }, options),
        ).unwrap();
        showOutcome({
          severity: "success",
          title: "PIN reset",
          message: "The agent's PIN has been reset.",
        });
        break;
      case "tpin":
        await dispatch(
          api.endpoints.postAdminAgentsV1ByIdFactorsTpinReset.initiate({ id }, options),
        ).unwrap();
        showOutcome({
          severity: "success",
          title: "TPIN reset",
          message: "The agent's TPIN has been reset.",
        });
        break;
      case "password": {
        const result = await dispatch(
          api.endpoints.postAdminAgentsV1ByIdPasswordReset.initiate({ id }, options),
        ).unwrap();
        setDelivery(result.delivery);
        break;
      }
      case "cooldown":
        await dispatch(
          api.endpoints.postAdminAgentsV1ByIdMoneyCooldownClear.initiate({ id }, options),
        ).unwrap();
        showOutcome({
          severity: "success",
          title: "Cooldown cleared",
          message: "The agent's money cooldown has been cleared.",
        });
        break;
      case "proofs": {
        const pan = field(data, "pan").trim().toUpperCase();
        const dob = field(data, "dob");
        if (!pan && !dob) throw { data: { code: "PROOF_REQUIRED" } };
        await dispatch(
          api.endpoints.putAdminAgentsV1ByIdProofs.initiate(
            {
              id,
              body: { pan: pan || undefined, dob: dob || undefined },
            },
            options,
          ),
        ).unwrap();
        showOutcome({
          severity: "success",
          title: "Proofs updated",
          message: "The agent's verification proofs have been updated.",
        });
        break;
      }
      case "entitlements":
        await dispatch(
          api.endpoints.putAdminAgentsV1ByIdEntitlements.initiate(
            {
              id,
              body: { services: services(data) },
            },
            options,
          ),
        ).unwrap();
        showOutcome({
          severity: "success",
          title: "Entitlements updated",
          message: "The agent's service entitlements have been updated.",
        });
        break;
      case "activate":
        await dispatch(
          api.endpoints.postAdminAgentsV1ByIdActivate.initiate({ id }, options),
        ).unwrap();
        showOutcome({
          severity: "success",
          title: "Agent activated",
          message: "The agent account has been activated.",
        });
        break;
      case "revokeAppDevice": {
        const result = await dispatch(
          api.endpoints.postAdminAgentsV1ByIdAppDeviceRevoke.initiate({ id }, options),
        ).unwrap();
        const language = /^hi(?:-|$)/i.test(navigator.language) ? "hi" : "en";
        const message = result.revoked
          ? appDeviceRevocationMessages.APP_DEVICE_REVOKED
          : appDeviceRevocationMessages.APP_DEVICE_NOT_BOUND;
        showOutcome({
          severity: "success",
          title: result.revoked ? "App device revoked" : "App device",
          message: message[language],
        });
        void deviceQuery.refetch();
        break;
      }
      case "grantExemption": {
        const reason = field(data, "reason").trim();
        const expiresRaw = field(data, "expiresAt").trim();
        await dispatch(
          api.endpoints.postAdminAgentsV1ByIdIntegrityExemption.initiate(
            {
              id,
              body: {
                reason,
                expiresAt: expiresRaw ? new Date(expiresRaw).toISOString() : undefined,
              },
            },
            options,
          ),
        ).unwrap();
        showOutcome({
          severity: "success",
          title: "Exemption granted",
          message: "Play Integrity exemption is active for this agent.",
        });
        break;
      }
      case "revokeExemption": {
        const reason = field(data, "reason").trim();
        await dispatch(
          api.endpoints.postAdminAgentsV1ByIdIntegrityExemptionRevoke.initiate(
            { id, body: { reason } },
            options,
          ),
        ).unwrap();
        showOutcome({
          severity: "success",
          title: "Exemption revoked",
          message: "Play Integrity exemption has been revoked.",
        });
        break;
      }
    }
    setAction(undefined);
    void query.refetch();
  }

  const visible = [
    ...(canReset(profile) ? (["cooldown"] as const) : []),
    ...(canEditProofs(profile) ? (["proofs"] as const) : []),
    ...(canManageAgents(profile) ? (["entitlements"] as const) : []),
    ...(canManageAgents(profile) && agent?.status === "approved" ? (["activate"] as const) : []),
    ...(can(profile, "admin.agents.status.manage") && agent?.status === "active"
      ? (["block"] as const)
      : []),
    ...(can(profile, "admin.agents.status.manage") && agent?.status === "suspended"
      ? (["restore"] as const)
      : []),
  ];
  const hasRail = visible.length > 0 || canReset(profile) || canManageIntegrityExemption(profile);

  return (
    <Stack spacing={2} data-testid="admin-agent-detail-screen">
      <PageHeader
        title={agent?.name ?? m.agentDetails}
        status={agent && agentStatus(agent.status, pack.blockedStatus)}
        subtitle={agent ? `${agent.agentCode} · ${agent.mobile}` : undefined}
        breadcrumbs={
          <Button
            component={Link}
            testId="admin-agent-back"
            to={`/agents?${params.toString()}`}
            sx={{ alignSelf: "start" }}
          >
            {m.backToAgents}
          </Button>
        }
      />
      {query.isError && (
        <QueryError testId="admin-agent-detail-error" error={query.error} retry={query.refetch} />
      )}
      {query.isFetching && !agent && (
        <Stack
          role="status"
          aria-label={m.loading}
          spacing={2}
          data-testid="admin-agent-detail-loading"
        >
          <Skeleton variant="rounded" animation={false} height={112} />
          <Skeleton variant="rounded" animation={false} height={330} />
        </Stack>
      )}
      {agent && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "minmax(0, 1fr)",
              ...(hasRail && { lg: "minmax(0, 1fr) 340px" }),
            },
            gap: 2,
            alignItems: "start",
          }}
        >
          <Stack spacing={2} sx={{ minWidth: 0 }} data-testid="admin-agent-detail-content">
            {agent.status === "suspended" && (
              <Alert severity="error" data-testid="admin-agent-blocked">
                {pack.agentBlockedNotice}
              </Alert>
            )}
            <Paper variant="outlined" sx={{ p: 2 }}>
              <KeyValueList
                layout="grid"
                columns={2}
                rows={[
                  {
                    label: m.agentId,
                    value: (
                      <Box component="code" sx={monoSx}>
                        {agent.id}
                      </Box>
                    ),
                    copyText: agent.id,
                  },
                  { label: m.agentCode, value: agent.agentCode },
                  { label: m.mobile, value: agent.mobile },
                  { label: m.status, value: agentStatus(agent.status, pack.blockedStatus) },
                  {
                    label: "Play Integrity",
                    value: agent.integrityExemption ? (
                      <Chip
                        data-testid="admin-agent-integrity-exemption-badge"
                        size="small"
                        color="warning"
                        label={`Exempt (${agent.integrityExemption.reason})`}
                      />
                    ) : (
                      "Standard"
                    ),
                  },
                ]}
              />
            </Paper>

            <Panel title={m.agentAccess}>
              <Stack spacing={2}>
                <KeyValueList
                  layout="grid"
                  columns={2}
                  rows={[
                    { label: m.passwordLocked, value: yesNo(agent.password.locked) },
                    { label: m.lockedUntil, value: date(agent.password.lockedUntil) },
                    { label: m.mustChange, value: yesNo(agent.password.mustChange) },
                    {
                      label: m.temporaryPasswordExpiry,
                      value: agent.password.temporaryExpiresAt ? (
                        <TemporaryPasswordExpiry expiresAt={agent.password.temporaryExpiresAt} />
                      ) : (
                        m.none
                      ),
                    },
                    { label: m.pinSet, value: yesNo(agent.pin.set) },
                    { label: m.pinLocked, value: yesNo(agent.pin.locked) },
                    { label: m.tpinSet, value: yesNo(agent.tpin.set) },
                    { label: m.tpinLocked, value: yesNo(agent.tpin.locked) },
                    { label: m.tpinChanged, value: date(agent.tpin.changedAt) },
                    { label: m.cooldown, value: date(agent.moneyBlockedUntil) },
                    { label: m.panPresent, value: yesNo(agent.proofs.pan) },
                    { label: m.dobPresent, value: yesNo(agent.proofs.dob) },
                  ]}
                />
                <Divider />
                <Stack spacing={1}>
                  <Typography variant="body2" color="text.secondary" fontWeight={600}>
                    {m.entitlements}
                  </Typography>
                  {agent.entitlements.length > 0 ? (
                    <Stack direction="row" flexWrap="wrap" gap={0.75}>
                      {agent.entitlements.map((service) => (
                        <Chip key={service} size="small" label={service} variant="outlined" />
                      ))}
                    </Stack>
                  ) : (
                    <Typography variant="body2" color="text.secondary">
                      {m.none}
                    </Typography>
                  )}
                </Stack>
              </Stack>
            </Panel>

            <Panel
              title="App device"
              actions={
                device && canReset(profile) ? (
                  <Button
                    data-testid="admin-agent-revoke-device"
                    size="small"
                    variant="outlined"
                    disabled={deviceQuery.isFetching}
                    onClick={() => setAction("revokeAppDevice")}
                  >
                    {actionLabels.revokeAppDevice}
                  </Button>
                ) : undefined
              }
            >
              {deviceQuery.isError ? (
                <QueryError error={deviceQuery.error} retry={deviceQuery.refetch} />
              ) : device ? (
                <KeyValueList
                  layout="grid"
                  columns={2}
                  rows={[
                    { label: "Device ID", value: device.id },
                    { label: "Model", value: device.model },
                    { label: "App version", value: device.appVersion },
                    { label: "Bound at", value: date(device.boundAt) },
                    { label: "Last seen", value: date(device.lastSeenAt) },
                    { label: "Biometric", value: device.biometricEnabled ? "On" : "Off" },
                  ]}
                />
              ) : (
                <Typography variant="body2" color="text.secondary">
                  {device === null
                    ? appDeviceRevocationMessages.APP_DEVICE_NOT_BOUND.en
                    : m.loading}
                </Typography>
              )}
            </Panel>

            <Panel title="Device and location checks" data-testid="admin-agent-money-checks">
              {submissionsQuery.isError ? (
                <QueryError error={submissionsQuery.error} retry={submissionsQuery.refetch} />
              ) : submissions.length === 0 ? (
                <Typography variant="body2" color="text.secondary">
                  No recent money submissions.
                </Typography>
              ) : (
                <Stack spacing={1.5}>
                  {submissions.slice(0, 5).map((sub) => {
                    const integrity = sub.integrity as Record<string, unknown> | null;
                    const loc = sub.locationCheck as Record<string, unknown> | null;
                    const deviceLabels = Array.isArray(integrity?.deviceLabels)
                      ? (integrity.deviceLabels as string[]).join(", ")
                      : "—";
                    const locReasons = Array.isArray(loc?.reasons)
                      ? (loc.reasons as string[]).join(", ")
                      : "";
                    return (
                      <Paper
                        key={sub.id}
                        variant="outlined"
                        sx={{ p: 1.5 }}
                        data-testid={`admin-txn-checks-${sub.id}`}
                      >
                        <KeyValueList
                          layout="grid"
                          columns={2}
                          rows={[
                            { label: "Operation", value: sub.operationOrService },
                            { label: "At", value: formatDateTime(sub.createdAt) },
                            {
                              label: "Integrity",
                              value: integrity
                                ? `${String(integrity.result ?? "—")}${integrity.reason ? ` (${String(integrity.reason)})` : ""}`
                                : "—",
                            },
                            { label: "Device labels", value: deviceLabels || "—" },
                            {
                              label: "Licensing",
                              value: integrity?.licensing ? String(integrity.licensing) : "—",
                            },
                            {
                              label: "App version",
                              value: integrity?.versionCode ? String(integrity.versionCode) : "—",
                            },
                            {
                              label: "Location",
                              value: loc
                                ? `${String(loc.result ?? "—")}${locReasons ? ` (${locReasons})` : ""}`
                                : "—",
                            },
                          ]}
                        />
                      </Paper>
                    );
                  })}
                </Stack>
              )}
            </Panel>

            {canEditProofs(profile) && (
              <Stack spacing={1}>
                <Button
                  variant="outlined"
                  testId="admin-agent-kyc-toggle"
                  aria-expanded={showKyc}
                  startIcon={
                    showKyc ? (
                      <VisibilityOffOutlined fontSize="small" />
                    ) : (
                      <VisibilityOutlined fontSize="small" />
                    )
                  }
                  onClick={() => setShowKyc(!showKyc)}
                  sx={{ alignSelf: "start" }}
                >
                  {showKyc ? "Hide KYC record" : "KYC record"}
                </Button>
                {showKyc && <AgentKycRecord agentId={agent.id} />}
              </Stack>
            )}
          </Stack>

          {hasRail && (
            <Stack
              spacing={2}
              sx={{
                position: { lg: "sticky" },
                top: { lg: 72 },
                minWidth: 0,
              }}
            >
              {visible.length > 0 && (
                <Panel title="Quick actions">
                  <Stack spacing={1}>
                    {visible.map((key) => (
                      <Button
                        key={key}
                        testId={`admin-agent-action-${key}`}
                        variant={key === "activate" ? "contained" : "outlined"}
                        color={key === "block" ? "error" : "primary"}
                        fullWidth
                        onClick={() => setAction(key)}
                      >
                        {labels[key]}
                      </Button>
                    ))}
                  </Stack>
                </Panel>
              )}

              {canManageIntegrityExemption(profile) && (
                <Panel title="Play Integrity bypass">
                  <Stack spacing={1.5}>
                    {agent.integrityExemption ? (
                      <>
                        <KeyValueList
                          layout="list"
                          rows={[
                            { label: "Reason", value: agent.integrityExemption.reason },
                            { label: "Granted by", value: agent.integrityExemption.grantedByEmail },
                            {
                              label: "Expires at",
                              value: date(agent.integrityExemption.expiresAt),
                            },
                          ]}
                        />
                        <Button
                          testId="admin-agent-revoke-exemption"
                          color="warning"
                          variant="outlined"
                          fullWidth
                          onClick={() => setAction("revokeExemption")}
                        >
                          {actionLabels.revokeExemption}
                        </Button>
                      </>
                    ) : (
                      <Button
                        testId="admin-agent-grant-exemption"
                        variant="outlined"
                        fullWidth
                        onClick={() => setAction("grantExemption")}
                      >
                        {actionLabels.grantExemption}
                      </Button>
                    )}
                  </Stack>
                </Panel>
              )}

              {canReset(profile) && (
                <Panel title="Reset credentials">
                  <Stack spacing={1.5}>
                    <Typography variant="caption" color="text.secondary">
                      Credential resets immediately invalidate the agent's current secret and
                      require confirmation.
                    </Typography>
                    <Stack spacing={1}>
                      {(["pin", "tpin", "password"] as const).map((key) => (
                        <Button
                          key={key}
                          testId={`admin-agent-reset-${key}`}
                          color="error"
                          variant="outlined"
                          fullWidth
                          onClick={() => setAction(key)}
                        >
                          {actionLabels[key]}
                        </Button>
                      ))}
                    </Stack>
                  </Stack>
                </Panel>
              )}
            </Stack>
          )}
        </Box>
      )}
      {action && agent && (
        <ActionDialog
          twoColumns={action === "proofs"}
          testId={`admin-agent-dialog-${action}`}
          destructive={["pin", "tpin", "password", "block"].includes(action)}
          title={m.confirmQuestion(labels[action])}
          close={() => setAction(undefined)}
          submit={save}
          label={action === "proofs" || action === "entitlements" ? m.save : m.confirm}
        >
          {(fields, help) =>
            action === "block" || action === "restore" ? (
              <>
                <Typography data-testid={`admin-agent-${action}-explain`}>
                  {action === "block" ? pack.blockAgentBody : pack.restoreAgentBody}
                </Typography>
                <TextField
                  data-testid={`admin-agent-${action}-reason-field`}
                  name="reason"
                  label={pack.reason}
                  required
                  autoFocus
                  multiline
                  autoComplete="off"
                  inputProps={{
                    minLength: 3,
                    maxLength: 500,
                    "data-testid": `admin-agent-${action}-reason`,
                  }}
                  {...help("reason")}
                />
              </>
            ) : action === "proofs" ? (
              <>
                <Typography sx={{ gridColumn: "1 / -1" }}>{m.proofHint}</Typography>
                <TextField
                  data-testid="admin-agent-proofs-pan-field"
                  name="pan"
                  label={m.pan}
                  autoComplete="off"
                  inputProps={{ maxLength: 64, "data-testid": "admin-agent-proofs-pan" }}
                  {...help("pan")}
                />
                <TextField
                  data-testid="admin-agent-proofs-dob-field"
                  name="dob"
                  label={m.dob}
                  type="date"
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ "data-testid": "admin-agent-proofs-dob" }}
                  {...help("dob")}
                />
              </>
            ) : action === "entitlements" ? (
              <Entitlements initial={agent.entitlements} invalid={fields.includes("services")} />
            ) : action === "revokeAppDevice" ? (
              <Typography>The agent will be signed out of the app immediately.</Typography>
            ) : action === "grantExemption" ? (
              <Stack spacing={2}>
                <TextField
                  data-testid="admin-agent-exemption-reason-field"
                  name="reason"
                  label="Reason"
                  required
                  autoComplete="off"
                  inputProps={{
                    minLength: 3,
                    maxLength: 500,
                    "data-testid": "admin-agent-exemption-reason",
                  }}
                />
                <TextField
                  data-testid="admin-agent-exemption-expires-field"
                  name="expiresAt"
                  label="Expires at (optional)"
                  type="datetime-local"
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ "data-testid": "admin-agent-exemption-expires" }}
                />
              </Stack>
            ) : action === "revokeExemption" ? (
              <TextField
                data-testid="admin-agent-exemption-revoke-reason-field"
                name="reason"
                label="Reason"
                required
                autoComplete="off"
                inputProps={{
                  minLength: 3,
                  maxLength: 500,
                  "data-testid": "admin-agent-exemption-revoke-reason",
                }}
              />
            ) : (
              <Typography>{agent.name}</Typography>
            )
          }
        </ActionDialog>
      )}
      {delivery && agent && (
        <TemporaryPasswordDelivery
          delivery={delivery}
          close={() => setDelivery(undefined)}
          onRetryReset={() => {
            setRetrying(true);
            void dispatch(
              api.endpoints.postAdminAgentsV1ByIdPasswordReset.initiate(
                { id: agent.id },
                { track: false },
              ),
            )
              .unwrap()
              .then((res) => {
                setDelivery(res.delivery);
                void query.refetch();
              })
              .finally(() => setRetrying(false));
          }}
          retrying={retrying}
        />
      )}
    </Stack>
  );
}
