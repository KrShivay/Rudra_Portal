import { useState, type FormEvent } from "react";
import { Skeleton, TableCell, TableRow, TextField } from "@mui/material";
import {
  Box,
  Button,
  KeyValueList,
  PageHeader,
  Panel,
  Paper,
  Stack,
  StatusBadge,
  Typography,
} from "@rd/ui";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { skipToken } from "@reduxjs/toolkit/query";
import {
  api,
  useGetV1AgentsQuery,
  useGetV1AgentsByIdQuery,
  type GetV1MeApiResponse,
} from "./api/generated-api";
import { CopyableId, LocalAdminTable } from "./AdminTable";
import {
  ActionDialog,
  field,
  QueryError,
  TemporaryPassword,
  TemporaryPasswordExpiry,
} from "./forms";
import { AgentKycRecord } from "./kyc-record";
import { messages as m } from "./messages";
import { useAdminDispatch } from "./store";

type AgentRole = Exclude<GetV1MeApiResponse["role"], "admin">;
const canReset = (role: AgentRole) => role === "manager" || role === "support";
const canEditProofs = (role: AgentRole) => role === "manager" || role === "officer";
const services = (data: FormData) =>
  field(data, "services")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
const mobilePattern = "[0-9]{10}";

export const peopleFieldProps = {
  InputLabelProps: { shrink: true },
  InputProps: { notched: false },
  sx: {
    "& .MuiInputLabel-root": {
      position: "static",
      transform: "none",
      maxWidth: "100%",
      mb: 0.75,
      fontSize: "var(--rd-fx-type-small)",
      fontWeight: 600,
      lineHeight: 1.5,
    },
  },
};

export const peopleIdFont = '"JetBrains Mono Variable", monospace';

function agentStatus(status: string) {
  return (
    <StatusBadge
      status={status === "active" ? "success" : status === "approved" ? "info" : "neutral"}
      label={status}
    />
  );
}

export function Agents({ role }: { role: AgentRole }) {
  const [params, setParams] = useSearchParams();
  const mobile = params.get("mobile") ?? "";
  const query = useGetV1AgentsQuery(/^\d{10}$/.test(mobile) ? { mobile } : skipToken);
  const [create, setCreate] = useState(false);
  const [password, setPassword] = useState<string>();
  const dispatch = useAdminDispatch();

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setParams({ mobile: field(new FormData(event.currentTarget), "mobile") });
  }

  async function createAgent(data: FormData) {
    const result = await dispatch(
      api.endpoints.postV1Agents.initiate(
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
    setPassword(result.temporaryPassword);
    if (!query.isUninitialized) void query.refetch();
  }

  return (
    <Stack spacing={2}>
      <PageHeader
        title={m.agents}
        actions={
          role === "manager" && (
            <Button variant="contained" onClick={() => setCreate(true)}>
              {m.createAgent}
            </Button>
          )
        }
      />
      <LocalAdminTable
        key={mobile}
        title={m.agents}
        columns={[m.name, m.mobile, m.agentId, m.status]}
        rows={query.currentData}
        query={query}
        loading={query.isFetching && !query.currentData}
        empty={query.currentData && m.noAgents}
        statuses={[...new Set(query.currentData?.map(({ status }) => status))].map((status) => ({
          value: status,
          label: status,
        }))}
        getStatus={(agent) => agent.status}
        search={
          <Stack
            component="form"
            autoComplete="off"
            onSubmit={search}
            direction={{ xs: "column", sm: "row" }}
            alignItems={{ sm: "start" }}
            gap={1}
          >
            <TextField
              {...peopleFieldProps}
              id="agent-mobile-search"
              key={mobile}
              name="mobile"
              label={m.mobile}
              defaultValue={mobile}
              required
              size="small"
              type="tel"
              helperText={m.searchHint}
              inputProps={{ pattern: mobilePattern, maxLength: 10, inputMode: "numeric" }}
            />
            <Button
              type="submit"
              variant="contained"
              sx={{
                alignSelf: "start",
                minHeight: 44,
                mt: { sm: "calc(var(--rd-fx-type-small) * 1.5 + 6px)" },
              }}
            >
              {m.search}
            </Button>
          </Stack>
        }
        renderRow={(agent) => (
          <TableRow key={agent.id} hover>
            <TableCell component="th" scope="row">
              <Button
                component={Link}
                to={`/agents/${agent.id}?${params.toString()}`}
                sx={{ textAlign: "start" }}
              >
                {agent.name}
              </Button>
            </TableCell>
            <TableCell>{agent.mobileMasked}</TableCell>
            <TableCell sx={{ "& .MuiTypography-root": { fontFamily: peopleIdFont } }}>
              <CopyableId value={agent.id} label="agent ID" />
            </TableCell>
            <TableCell>{agentStatus(agent.status)}</TableCell>
          </TableRow>
        )}
      />
      {create && (
        <ActionDialog
          twoColumns
          title={m.createAgent}
          close={() => setCreate(false)}
          submit={createAgent}
        >
          {(fields) => (
            <>
              <TextField
                {...peopleFieldProps}
                name="name"
                label={m.name}
                required
                autoFocus
                inputProps={{ maxLength: 120 }}
                error={fields.includes("name")}
              />
              <TextField
                {...peopleFieldProps}
                name="mobile"
                label={m.mobile}
                type="tel"
                required
                inputProps={{ pattern: "[6-9][0-9]{9}", maxLength: 10, inputMode: "numeric" }}
                error={fields.includes("mobile")}
              />
              <Entitlements invalid={fields.includes("entitlements")} />
            </>
          )}
        </ActionDialog>
      )}
      {password && <TemporaryPassword password={password} close={() => setPassword(undefined)} />}
    </Stack>
  );
}

function Entitlements({ initial = [], invalid }: { initial?: string[]; invalid: boolean }) {
  return (
    <TextField
      {...peopleFieldProps}
      name="services"
      sx={{ ...peopleFieldProps.sx, gridColumn: "1 / -1" }}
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
};

export function AgentDetail({ role }: { role: AgentRole }) {
  const { id } = useParams();
  const [params] = useSearchParams();
  const query = useGetV1AgentsByIdQuery(id ? { id } : skipToken);
  const agent = query.currentData;
  const dispatch = useAdminDispatch();
  const [action, setAction] = useState<keyof typeof actionLabels>();
  const [password, setPassword] = useState<string>();
  const [showKyc, setShowKyc] = useState(false);
  const yesNo = (value: boolean) => (value ? m.yes : m.no);
  const date = (value: string | null) => (value ? new Date(value).toLocaleString() : m.none);

  async function save(data: FormData) {
    if (!agent) return;
    const id = agent.id;
    const options = { track: false };
    switch (action) {
      case "pin":
        await dispatch(
          api.endpoints.postV1AgentsByIdFactorsPinReset.initiate({ id }, options),
        ).unwrap();
        break;
      case "tpin":
        await dispatch(
          api.endpoints.postV1AgentsByIdFactorsTpinReset.initiate({ id }, options),
        ).unwrap();
        break;
      case "password": {
        const result = await dispatch(
          api.endpoints.postV1AgentsByIdPasswordReset.initiate({ id }, options),
        ).unwrap();
        setPassword(result.temporaryPassword);
        break;
      }
      case "cooldown":
        await dispatch(
          api.endpoints.postV1AgentsByIdMoneyCooldownClear.initiate({ id }, options),
        ).unwrap();
        break;
      case "proofs": {
        const pan = field(data, "pan").trim().toUpperCase();
        const dob = field(data, "dob");
        if (!pan && !dob) throw { data: { code: "PROOF_REQUIRED" } };
        await dispatch(
          api.endpoints.putV1AgentsByIdProofs.initiate(
            {
              id,
              body: { pan: pan || undefined, dob: dob || undefined },
            },
            options,
          ),
        ).unwrap();
        break;
      }
      case "entitlements":
        await dispatch(
          api.endpoints.putV1AgentsByIdEntitlements.initiate(
            {
              id,
              body: { services: services(data) },
            },
            options,
          ),
        ).unwrap();
        break;
      case "activate":
        await dispatch(api.endpoints.postV1AgentsByIdActivate.initiate({ id }, options)).unwrap();
        break;
    }
    setAction(undefined);
    void query.refetch();
  }

  const visible = [
    ...(canReset(role) ? (["pin", "tpin", "password", "cooldown"] as const) : []),
    ...(canEditProofs(role) ? (["proofs"] as const) : []),
    ...(role === "manager" ? (["entitlements"] as const) : []),
    ...(role === "manager" && agent?.status === "approved" ? (["activate"] as const) : []),
  ];

  return (
    <Stack spacing={2}>
      <PageHeader
        title={agent?.name ?? m.agentDetails}
        breadcrumbs={
          <Button component={Link} to={`/agents?${params.toString()}`} sx={{ alignSelf: "start" }}>
            {m.backToAgents}
          </Button>
        }
      />
      {query.isError && <QueryError error={query.error} retry={query.refetch} />}
      {query.isFetching && !agent && (
        <Stack role="status" aria-label={m.loading} spacing={2}>
          <Skeleton variant="rounded" animation={false} height={112} />
          <Skeleton variant="rounded" animation={false} height={330} />
        </Stack>
      )}
      {agent && (
        <>
          <Paper variant="outlined" sx={{ p: 2 }}>
            <KeyValueList
              rows={[
                {
                  label: m.agentId,
                  value: (
                    <Box component="code" sx={{ fontFamily: peopleIdFont }}>
                      {agent.id}
                    </Box>
                  ),
                  copyText: agent.id,
                },
                { label: m.mobile, value: agent.mobile },
                { label: m.status, value: agentStatus(agent.status) },
              ]}
            />
          </Paper>
          <Panel title={m.agentAccess}>
            <Box component="dl" sx={{ m: 0 }}>
              {(
                [
                  [m.passwordLocked, yesNo(agent.password.locked)],
                  [m.lockedUntil, date(agent.password.lockedUntil)],
                  [m.mustChange, yesNo(agent.password.mustChange)],
                  [
                    m.temporaryPasswordExpiry,
                    agent.password.temporaryExpiresAt ? (
                      <TemporaryPasswordExpiry expiresAt={agent.password.temporaryExpiresAt} />
                    ) : (
                      m.none
                    ),
                  ],
                  [m.pinSet, yesNo(agent.pin.set)],
                  [m.pinLocked, yesNo(agent.pin.locked)],
                  [m.tpinSet, yesNo(agent.tpin.set)],
                  [m.tpinLocked, yesNo(agent.tpin.locked)],
                  [m.tpinChanged, date(agent.tpin.changedAt)],
                  [m.cooldown, date(agent.moneyBlockedUntil)],
                  [m.panPresent, yesNo(agent.proofs.pan)],
                  [m.dobPresent, yesNo(agent.proofs.dob)],
                  [m.entitlements, agent.entitlements.join(", ") || m.none],
                ] as const
              ).map(([label, value]) => (
                <Box
                  key={label}
                  sx={{
                    display: "grid",
                    gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
                    gap: 2,
                    alignItems: "baseline",
                    py: 0.5,
                    overflowWrap: "anywhere",
                  }}
                >
                  <Typography component="dt" variant="body2" color="text.secondary">
                    {label}
                  </Typography>
                  <Typography
                    component="dd"
                    variant="body2"
                    sx={{ m: 0, textAlign: "end", "& > span": { justifyContent: "flex-end" } }}
                  >
                    {value}
                  </Typography>
                </Box>
              ))}
            </Box>
          </Panel>
          {canEditProofs(role) && (
            <Stack spacing={1}>
              <Button
                variant="outlined"
                aria-expanded={showKyc}
                onClick={() => setShowKyc(!showKyc)}
                sx={{ alignSelf: "start" }}
              >
                {showKyc ? "Hide KYC record" : "KYC record"}
              </Button>
              {showKyc && <AgentKycRecord agentId={agent.id} />}
            </Stack>
          )}
          <Stack direction="row" flexWrap="wrap" gap={1}>
            {visible.map((key) => (
              <Button key={key} variant="outlined" onClick={() => setAction(key)}>
                {actionLabels[key]}
              </Button>
            ))}
          </Stack>
        </>
      )}
      {action && agent && (
        <ActionDialog
          twoColumns={action === "proofs"}
          title={m.confirmQuestion(actionLabels[action])}
          close={() => setAction(undefined)}
          submit={save}
          label={action === "proofs" || action === "entitlements" ? m.save : m.confirm}
        >
          {(fields) =>
            action === "proofs" ? (
              <>
                <Typography sx={{ gridColumn: "1 / -1" }}>{m.proofHint}</Typography>
                <TextField
                  {...peopleFieldProps}
                  name="pan"
                  label={m.pan}
                  autoComplete="off"
                  inputProps={{ maxLength: 64 }}
                  error={fields.includes("pan")}
                />
                <TextField
                  {...peopleFieldProps}
                  name="dob"
                  label={m.dob}
                  type="date"
                  error={fields.includes("dob")}
                />
              </>
            ) : action === "entitlements" ? (
              <Entitlements initial={agent.entitlements} invalid={fields.includes("services")} />
            ) : (
              <Typography>{agent.name}</Typography>
            )
          }
        </ActionDialog>
      )}
      {password && <TemporaryPassword password={password} close={() => setPassword(undefined)} />}
    </Stack>
  );
}
