import { useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  FormControlLabel,
  Switch,
  TextField,
} from "@mui/material";
import { useStore } from "react-redux";
import {
  api,
  setSubAgentStatus,
  updateSubAgentServices,
  useGetSubAgentQuery,
  type createApiStore,
  type GetSubAgentApiResponse,
} from "@rd/api-client";
import {
  Alert,
  Button,
  Dialog,
  EmptyState,
  ErrorState,
  KeyValueList,
  PageHeader,
  Panel,
  Skeleton,
  Stack,
  StatusBadge,
  Typography,
  formatInr,
  formatDateTime,
  useToast,
} from "@rd/ui";
import { useLanguage } from "@rd/platform";
import { dashboardMessages } from "./messages";
import { SubagentTpin } from "./SubagentTpin";
import { subAgentStatus } from "./SubagentsPage";

type SubAgent = GetSubAgentApiResponse;
const errorCode = (error: unknown) => (error as { data?: { code?: string } })?.data?.code;
const rupees = (paise: number) => formatInr(paise / 100);

function StatusPanel({ subAgent }: { subAgent: SubAgent }) {
  const store = useStore() as ReturnType<typeof createApiStore>;
  const { notify } = useToast();
  const [step, setStep] = useState<"idle" | "confirm" | "tpin">("idle");
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string>();
  const next: "active" | "inactive" = subAgent.status === "active" ? "inactive" : "active";
  const verb = next === "active" ? "Activate" : "Deactivate";
  const note = reason.trim();
  const body = () => ({ status: next, ...(note && { reason: note }) });

  return (
    <Panel
      title="Status"
      description="Inactive sub-agents cannot use any service until you activate them again."
    >
      <Stack spacing={1.5} alignItems="flex-start">
        {subAgent.status === "pending" ? (
          <Typography color="text.secondary">
            This sub-agent is pending. You can activate or deactivate them once onboarding is done.
          </Typography>
        ) : (
          <Button
            variant="outlined"
            testId={`subagent-status-${next}`}
            color={next === "active" ? "primary" : "error"}
            onClick={() => {
              setProblem(undefined);
              setStep("confirm");
            }}
          >
            {verb} sub-agent
          </Button>
        )}
      </Stack>
      <Dialog
        open={step === "confirm"}
        testId="subagent-status-dialog"
        onClose={() => setStep("idle")}
        fullWidth
        maxWidth="xs"
        aria-labelledby="subagent-status-title"
      >
        <DialogTitle id="subagent-status-title">
          {verb} {subAgent.name}?
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {problem && <Alert severity="error">{problem}</Alert>}
            <DialogContentText>
              {next === "inactive"
                ? "They will not be able to use any service until you activate them again."
                : "They will be able to use the services you enabled for them."}
            </DialogContentText>
            {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
            <TextField
              size="small"
              label="Reason (optional)"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              inputProps={{ maxLength: 200, "data-testid": "subagent-status-reason" }}
              autoComplete="off"
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button data-testid="subagent-status-cancel" onClick={() => setStep("idle")}>
            Cancel
          </Button>
          <Button
            variant="contained"
            testId="subagent-status-submit"
            onClick={() => setStep("tpin")}
          >
            Continue to TPIN
          </Button>
        </DialogActions>
      </Dialog>
      <SubagentTpin
        open={step === "tpin"}
        title="Confirm with TPIN"
        summary={`${verb} ${subAgent.name}`}
        payload={JSON.stringify([subAgent.id, body()])}
        send={(tpin, key) =>
          store.dispatch(
            setSubAgentStatus({
              id: subAgent.id,
              "idempotency-key": key,
              body: { ...body(), tpin },
            }),
          )
        }
        onDone={(updated) => {
          store.dispatch(
            api.util.invalidateTags([
              { type: "SubAgent", id: "LIST" },
              { type: "SubAgent", id: subAgent.id },
            ]),
          );
          setStep("idle");
          setReason("");
          notify({
            severity: "success",
            message: `${updated.name} is now ${subAgentStatus[updated.status][1].toLowerCase()}`,
          });
        }}
        onCancel={() => setStep("confirm")}
        onProblem={(message) => {
          setProblem(message);
          setStep("confirm");
        }}
      />
    </Panel>
  );
}

function ServicesPanel({ subAgent }: { subAgent: SubAgent }) {
  const store = useStore() as ReturnType<typeof createApiStore>;
  const { notify } = useToast();
  const saved = Object.fromEntries(subAgent.services.map(({ code, enabled }) => [code, enabled]));
  const [switches, setSwitches] = useState<Record<string, boolean>>(saved);
  const { language } = useLanguage();
  const msg = dashboardMessages[language];
  const limitInput = useRef<HTMLInputElement>(null);
  const [limitText, setLimitText] = useState(String(subAgent.limit / 100));
  const [tpin, setTpin] = useState(false);
  const [problem, setProblem] = useState<string>();
  const ceiling = subAgent.managerLimit / 100;
  const limit = Number(limitText);
  const limitError =
    limitText === "" || !Number.isInteger(limit)
      ? msg.limitWhole
      : limit > ceiling
        ? msg.limitCeiling(rupees(subAgent.managerLimit))
        : undefined;
  const limitChanged = !limitError && limit * 100 !== subAgent.limit;
  const switchesChanged = subAgent.services.some(({ code }) => switches[code] !== saved[code]);
  const body = () => ({
    services: subAgent.services.map(({ code }) => ({ code, enabled: Boolean(switches[code]) })),
    ...(limitChanged && { limit: limit * 100 }),
  });

  return (
    <Panel
      title="Services and limit"
      description="You can only enable services you have yourself, and a limit up to your own."
    >
      <Stack spacing={2}>
        {problem && <Alert severity="error">{problem}</Alert>}
        <Stack
          component="ul"
          spacing={0.5}
          aria-label="Services"
          data-testid="subagent-services-list"
          sx={{ listStyle: "none", m: 0, p: 0 }}
        >
          {subAgent.services.map(({ code, name }) => (
            <li key={code}>
              <FormControlLabel
                control={
                  // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
                  <Switch
                    inputProps={
                      {
                        "data-testid": `subagent-service-${code}`,
                      } as import("react").InputHTMLAttributes<HTMLInputElement>
                    }
                    checked={Boolean(switches[code])}
                    onChange={(event) =>
                      setSwitches((previous) => ({ ...previous, [code]: event.target.checked }))
                    }
                  />
                }
                label={name}
              />
            </li>
          ))}
        </Stack>
        {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
        <TextField
          size="small"
          label="Limit (₹)"
          value={limitText}
          onChange={(event) => setLimitText(event.target.value.replace(/\D/g, ""))}
          error={Boolean(limitError)}
          helperText={limitError ?? msg.limitUpTo(rupees(subAgent.managerLimit))}
          inputRef={limitInput}
          inputProps={{ inputMode: "numeric", maxLength: 9, "data-testid": "subagent-limit" }}
          sx={{ maxWidth: 280 }}
          autoComplete="off"
        />
        <div>
          <Button
            variant="contained"
            testId="subagent-services-save"
            disabled={!switchesChanged && !limitChanged && !limitError}
            onClick={() => {
              if (limitError) {
                limitInput.current?.scrollIntoView?.({ block: "center" });
                limitInput.current?.focus();
                return;
              }
              setProblem(undefined);
              setTpin(true);
            }}
          >
            Save changes
          </Button>
        </div>
      </Stack>
      <SubagentTpin
        open={tpin}
        title="Confirm with TPIN"
        summary={`Update services and limit for ${subAgent.name}`}
        payload={JSON.stringify([subAgent.id, body()])}
        send={(pin, key) =>
          store.dispatch(
            updateSubAgentServices({
              id: subAgent.id,
              "idempotency-key": key,
              body: { ...body(), tpin: pin },
            }),
          )
        }
        onDone={() => {
          store.dispatch(
            api.util.invalidateTags([
              { type: "SubAgent", id: "LIST" },
              { type: "SubAgent", id: subAgent.id },
            ]),
          );
          setTpin(false);
          notify({ severity: "success", message: "Services and limit updated" });
        }}
        onCancel={() => setTpin(false)}
        onProblem={(message) => {
          setProblem(message);
          setTpin(false);
        }}
      />
    </Panel>
  );
}

export function Component() {
  const { id = "" } = useParams();
  const query = useGetSubAgentQuery({ id }, { refetchOnMountOrArgChange: true });
  const subAgent = query.currentData;
  const back = (
    <Button component={Link} to="/subagents" testId="subagent-back" size="small">
      Back to sub-agents
    </Button>
  );
  if (query.isError)
    return errorCode(query.error) === "SUBAGENT_NOT_FOUND" ? (
      <Stack spacing={2}>
        {back}
        {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
        <EmptyState title="Sub-agent not found">It may belong to another account.</EmptyState>
      </Stack>
    ) : (
      <Stack spacing={2}>
        {back}
        <ErrorState title="Sub-agent unavailable" onRetry={query.refetch} />
      </Stack>
    );
  if (!subAgent)
    return (
      <div role="status" aria-label="Loading sub-agent">
        <Skeleton sx={{ height: 240 }} />
      </div>
    );
  const [tone, label] = subAgentStatus[subAgent.status];
  return (
    <Stack spacing={3}>
      <PageHeader
        title={subAgent.name}
        testId="subagent-header"
        breadcrumbs={back}
        actions={<StatusBadge status={tone} label={label} />}
      />
      <Panel title="Details">
        <KeyValueList
          rows={[
            { label: "Mobile", value: subAgent.mobileMasked },
            { label: "Address", value: subAgent.address },
            { label: "State", value: subAgent.state.name },
            { label: "PIN code", value: subAgent.pinCode },
            { label: "Added on", value: formatDateTime(subAgent.createdAt) },
            { label: "Limit", value: rupees(subAgent.limit) },
          ]}
        />
      </Panel>
      <StatusPanel subAgent={subAgent} />
      {/* A new key remounts the panel so its switches follow the saved record. */}
      <ServicesPanel
        key={subAgent.services.map((item) => item.enabled).join() + subAgent.limit}
        subAgent={subAgent}
      />
    </Stack>
  );
}
