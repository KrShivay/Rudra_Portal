import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Card,
  Chip,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  InputLabel,
  Link as MuiLink,
  MenuItem,
  Select,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { ShopDetails } from "../components/ShopDetails";
import { VisitHistory } from "../components/VisitHistory";
import { Button, Dialog } from "@rd/ui";
import { Link, useParams } from "react-router-dom";
import type { Client, SalesError } from "../api";
import type { SalesLeadsDetailApiResponse, SalesMeApiResponse } from "../api/generated-api";
import { EmployeePicker } from "../components/EmployeePicker";
import {
  ErrorState,
  formatErrorText,
  LoadingState,
  NoPermissionState,
  ProblemAlert,
} from "../components/States";
import type { Messages } from "../messages";
import { formatIstDateTime, istLocalInputToIso } from "../time";

type ActionKind = "not_interested" | "reopen" | "remap" | null;
const OPEN_STATUSES = ["new", "onboarding_in_progress", "kyc_submitted", "rejected"];

function LeadDetailScreen({
  client,
  user,
  m,
}: {
  client: Client;
  user: SalesMeApiResponse;
  m: Messages;
}) {
  const { id } = useParams<{ id: string }>();
  const canRead = user.permissions.includes("sales.leads.read");
  const canCreate = user.permissions.includes("sales.leads.create");
  const canRemap = user.permissions.includes("sales.leads.remap");

  const [lead, setLead] = useState<SalesLeadsDetailApiResponse>();
  const [loading, setLoading] = useState(canRead);
  const [error, setError] = useState<SalesError>();
  const [reloadTick, setReloadTick] = useState(0);
  const reqRef = useRef(0);

  const [notice, setNotice] = useState<{ severity: "success" | "warning"; text: string } | null>(
    null,
  );
  const [dialog, setDialog] = useState<ActionKind>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<SalesError>();

  const [remark, setRemark] = useState("");
  const [outcome, setOutcome] = useState<"prospect" | "onboarding">("prospect");
  const [nextVisitLocal, setNextVisitLocal] = useState("");
  const [newOwnerId, setNewOwnerId] = useState("");
  const [fieldErr, setFieldErr] = useState<{
    remark?: string;
    nextVisit?: string;
    owner?: string;
  }>({});

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const dialogFocusRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!canRead || !id) return;
    const reqId = ++reqRef.current;
    setLoading(true);
    setError(undefined);
    void client
      .leadDetail(id)
      .then(
        (res) => {
          if (reqRef.current !== reqId) return;
          setLead(res);
        },
        (err: SalesError) => {
          if (reqRef.current !== reqId) return;
          setError(err);
        },
      )
      .finally(() => {
        if (reqRef.current === reqId) setLoading(false);
      });
  }, [canRead, client, id, reloadTick]);

  const openDialog = (kind: Exclude<ActionKind, null>, btn: HTMLButtonElement | null) => {
    triggerRef.current = btn;
    setRemark("");
    setOutcome("prospect");
    setNextVisitLocal("");
    setNewOwnerId("");
    setFieldErr({});
    setActionError(undefined);
    setDialog(kind);
  };

  const closeDialog = () => {
    setDialog(null);
    setTimeout(() => triggerRef.current?.focus(), 0);
  };

  const handleActionSubmit = async () => {
    if (!id || !dialog) return;
    const errs: { remark?: string; nextVisit?: string; owner?: string } = {};

    if (dialog === "not_interested") {
      if (!remark.trim()) errs.remark = m.remarkRequired;
    } else if (dialog === "reopen") {
      if (outcome === "prospect" && !istLocalInputToIso(nextVisitLocal)) {
        errs.nextVisit = m.lead.nextVisitRequired;
      }
    } else if (dialog === "remap") {
      if (!newOwnerId) errs.owner = m.lead.newOwnerRequired;
      if (!remark.trim()) errs.remark = m.remarkRequired;
    }

    if (errs.remark || errs.nextVisit || errs.owner) {
      setFieldErr(errs);
      return;
    }

    setFieldErr({});
    setActionError(undefined);
    setBusy(true);
    try {
      if (dialog === "not_interested") {
        await client.markLeadNotInterested(id, remark.trim());
      } else if (dialog === "reopen") {
        await client.reopenLead(id, {
          outcome,
          nextVisitAt: istLocalInputToIso(nextVisitLocal),
          remark: remark.trim() || undefined,
        });
      } else if (dialog === "remap") {
        await client.remapLeadOne(id, {
          newOwnerId,
          remark: remark.trim(),
        });
      }
      setNotice({ severity: "success", text: m.lead.actionSuccess });
      closeDialog();
      setReloadTick((t) => t + 1);
    } catch (err) {
      const salesErr = err as SalesError;
      if (salesErr.status === 409) {
        // Reload latest lead and surface warning; never resend silently.
        setDialog(null);
        setNotice({
          severity: "warning",
          text: salesErr.requestId
            ? `${formatErrorText(salesErr, m)} (${m.reference}: ${salesErr.requestId})`
            : formatErrorText(salesErr, m),
        });
        setReloadTick((t) => t + 1);
        setTimeout(() => triggerRef.current?.focus(), 0);
      } else {
        setActionError(salesErr);
      }
    } finally {
      setBusy(false);
    }
  };

  const isOpenStatus = Boolean(lead && OPEN_STATUSES.includes(lead.status));
  const showMarkNotInterested = canCreate && isOpenStatus;
  const showReopen = canCreate && lead?.status === "not_interested";
  const showRemap = canRemap && isOpenStatus;

  return (
    <Stack spacing={2} data-testid="sales-lead-detail-screen">
      <Box>
        <MuiLink
          component={Link}
          to="/leads"
          data-testid="sales-lead-back"
          underline="hover"
          sx={{ minHeight: 44, display: "inline-flex", alignItems: "center" }}
        >
          ← {m.lead.backToLeads}
        </MuiLink>
      </Box>

      <Typography component="h1" variant="h1">
        {lead ? lead.shopName : m.lead.title}
      </Typography>

      {!canRead ? (
        <NoPermissionState testId="sales-lead-no-permission" m={m} />
      ) : loading ? (
        <LoadingState testId="sales-lead-loading" m={m} />
      ) : error ? (
        <ErrorState
          testId="sales-lead-error"
          retryTestId="sales-lead-retry"
          error={error}
          m={m}
          onRetry={() => setReloadTick((t) => t + 1)}
        />
      ) : !lead ? null : (
        <>
          {notice && (
            <Alert
              severity={notice.severity}
              data-testid={
                notice.severity === "warning" ? "sales-lead-conflict" : "sales-lead-notice"
              }
              role={notice.severity === "warning" ? "alert" : "status"}
            >
              {notice.text}
            </Alert>
          )}

          <Card sx={{ p: 2 }}>
            <Stack
              direction={{ xs: "column", sm: "row" }}
              justifyContent="space-between"
              alignItems={{ sm: "center" }}
              gap={1}
              flexWrap="wrap"
            >
              <Stack direction="row" gap={1} alignItems="center" flexWrap="wrap">
                <Chip
                  data-testid="sales-lead-status-chip"
                  label={m.leads.leadStatus[lead.status]}
                  color={
                    lead.status === "approved"
                      ? "success"
                      : lead.status === "not_interested" || lead.status === "rejected"
                        ? "default"
                        : "primary"
                  }
                />
                <Typography variant="body2" color="text.secondary">
                  {m.leads.customer}: {lead.customerName}
                </Typography>
              </Stack>
              <Typography variant="caption" color="text.secondary">
                {m.lead.version}: {lead.version}
              </Typography>
            </Stack>
          </Card>

          {(showMarkNotInterested || showReopen || showRemap) && (
            <Card sx={{ p: 2 }} component="section" aria-labelledby="sales-lead-actions-heading">
              <Stack spacing={1.5}>
                <Typography id="sales-lead-actions-heading" component="h2" variant="h2">
                  {m.lead.actionsHeading}
                </Typography>
                <Stack direction="row" gap={1} flexWrap="wrap">
                  {showMarkNotInterested && (
                    <Button
                      testId="sales-lead-action-not-interested"
                      onClick={(e) => openDialog("not_interested", e.currentTarget)}
                      sx={{ minHeight: 44 }}
                    >
                      {m.lead.markNotInterested}
                    </Button>
                  )}
                  {showReopen && (
                    <Button
                      testId="sales-lead-action-reopen"
                      variant="contained"
                      onClick={(e) => openDialog("reopen", e.currentTarget)}
                      sx={{ minHeight: 44 }}
                    >
                      {m.lead.reopen}
                    </Button>
                  )}
                  {showRemap && (
                    <Button
                      testId="sales-lead-action-remap"
                      onClick={(e) => openDialog("remap", e.currentTarget)}
                      sx={{ minHeight: 44 }}
                    >
                      {m.lead.remap}
                    </Button>
                  )}
                </Stack>
              </Stack>
            </Card>
          )}

          <ShopDetails key={lead.id} lead={lead} client={client} m={m} canReadLead={canRead} />
          {user.permissions.includes("sales.visits.read") && (
            <VisitHistory client={client} m={m} subjectType="lead" subjectId={lead.id} />
          )}

          <Card sx={{ p: 2 }} component="section" aria-labelledby="sales-lead-history-heading">
            <Stack spacing={1.5}>
              <Typography id="sales-lead-history-heading" component="h2" variant="h2">
                {m.lead.historyHeading}
              </Typography>
              {lead.events.length === 0 ? (
                <Typography color="text.secondary">{m.lead.noEvents}</Typography>
              ) : (
                <Stack divider={<Divider />} spacing={1} data-testid="sales-lead-events">
                  {lead.events.map((ev) => (
                    <Box key={ev.id} sx={{ py: 0.5 }}>
                      <Stack direction="row" justifyContent="space-between" flexWrap="wrap" gap={1}>
                        <Typography variant="body2" fontWeight={600}>
                          {(m.lead.eventType as Record<string, string>)[ev.eventType] ??
                            ev.eventType}
                          {ev.toStatus && ev.fromStatus !== ev.toStatus
                            ? `: ${[ev.fromStatus, ev.toStatus]
                                .filter((s) => s !== null)
                                .map((s) => (m.leads.leadStatus as Record<string, string>)[s] ?? s)
                                .join(" → ")}`
                            : ""}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {formatIstDateTime(ev.createdAt)}
                        </Typography>
                      </Stack>
                      {ev.remark && (
                        <Typography variant="body2" color="text.secondary">
                          {ev.remark}
                        </Typography>
                      )}
                    </Box>
                  ))}
                </Stack>
              )}
            </Stack>
          </Card>
        </>
      )}

      <Dialog
        open={dialog !== null}
        onClose={busy ? undefined : closeDialog}
        fullWidth
        maxWidth="sm"
        aria-labelledby="sales-lead-dialog-title"
        testId="sales-lead-action-dialog"
        TransitionProps={{ onEntered: () => dialogFocusRef.current?.focus() }}
      >
        <DialogTitle id="sales-lead-dialog-title">
          {dialog === "not_interested"
            ? m.lead.markNotInterested
            : dialog === "reopen"
              ? m.lead.reopen
              : m.lead.remap}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {actionError && (
              <ProblemAlert testId="sales-lead-action-error" error={actionError} m={m} />
            )}

            {dialog === "reopen" && (
              <>
                <FormControl fullWidth>
                  <InputLabel id="sales-lead-reopen-outcome-label">
                    {m.lead.outcomeLabel}
                  </InputLabel>
                  <Select
                    data-testid="sales-lead-reopen-outcome-field"
                    labelId="sales-lead-reopen-outcome-label"
                    label={m.lead.outcomeLabel}
                    value={outcome}
                    onChange={(e) => setOutcome(e.target.value as "prospect" | "onboarding")}
                    SelectDisplayProps={{
                      ...({ "data-testid": "sales-lead-reopen-outcome" } as Record<string, string>),
                      style: { minHeight: 28, display: "flex", alignItems: "center" },
                    }}
                  >
                    <MenuItem
                      value="prospect"
                      data-testid="sales-lead-reopen-outcome-prospect"
                      sx={{ minHeight: 44 }}
                    >
                      {m.leads.outcome.prospect}
                    </MenuItem>
                    <MenuItem
                      value="onboarding"
                      data-testid="sales-lead-reopen-outcome-onboarding"
                      sx={{ minHeight: 44 }}
                    >
                      {m.leads.outcome.onboarding}
                    </MenuItem>
                  </Select>
                </FormControl>
                <TextField
                  data-testid="sales-lead-reopen-next-visit-field"
                  type="datetime-local"
                  label={m.lead.nextVisitLabel}
                  value={nextVisitLocal}
                  onChange={(e) => setNextVisitLocal(e.target.value)}
                  required={outcome === "prospect"}
                  error={Boolean(fieldErr.nextVisit)}
                  helperText={fieldErr.nextVisit}
                  InputLabelProps={{ shrink: true }}
                  inputProps={{
                    "data-testid": "sales-lead-reopen-next-visit",
                    style: { minHeight: 28 },
                  }}
                />
              </>
            )}

            {dialog === "remap" && (
              <EmployeePicker
                client={client}
                m={m}
                value={newOwnerId}
                onChange={setNewOwnerId}
                error={fieldErr.owner}
                excludeId={lead?.ownerEmployeeId}
                testIdPrefix="sales-lead-remap-owner"
              />
            )}

            <TextField
              data-testid="sales-lead-action-remark-field"
              label={m.remark}
              inputRef={dialogFocusRef}
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              multiline
              minRows={2}
              required={dialog !== "reopen"}
              error={Boolean(fieldErr.remark)}
              helperText={fieldErr.remark}
              inputProps={{ "data-testid": "sales-lead-action-remark", maxLength: 500 }}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button
            testId="sales-lead-action-cancel"
            onClick={closeDialog}
            disabled={busy}
            sx={{ minHeight: 44 }}
          >
            {m.cancel}
          </Button>
          <Button
            testId="sales-lead-action-confirm"
            variant="contained"
            disabled={busy}
            onClick={() => void handleActionSubmit()}
            sx={{ minHeight: 44 }}
          >
            {busy ? m.loading : m.confirm}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
export default LeadDetailScreen;
