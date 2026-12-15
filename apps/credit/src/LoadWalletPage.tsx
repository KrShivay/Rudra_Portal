import { useState } from "react";
import { DialogActions, DialogContent, DialogTitle, TextField } from "@mui/material";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "@rd/api-client";
import { extractFieldErrors, useLanguage } from "@rd/platform";
import { TodayHistory } from "@rd/history";
import {
  Box,
  Button,
  Dialog,
  EmptyState,
  formatDateTime,
  KeyValueList,
  Paper,
  Typography,
  useFieldErrors,
  useToast,
  ServiceIcon,
  ServicePaymentHeader,
  SegmentedTabs,
  Skeleton,
  Stack,
} from "@rd/ui";
import { EditRequest } from "./EditRequest";
import { creditMessages } from "./messages";
import { RequestForm } from "./RequestForm";
import { requestStatus, supportHref } from "./credit";

function CreditToday() {
  const { language } = useLanguage();
  const msg = creditMessages[language];
  const { notify } = useToast();
  const [selectedId, setSelectedId] = useState<string>();
  const [editing, setEditing] = useState<string>();
  const [remarks, setRemarks] = useState("");
  const validation = useFieldErrors<"remarks">();
  const [cancel, { isLoading }] = api.endpoints.cancelCreditRequest.useMutation();

  function close() {
    setSelectedId(undefined);
    setRemarks("");
    validation.clearAll();
  }

  async function confirmCancellation() {
    if (!selectedId || isLoading) return;
    const note = remarks.trim();
    if (
      !validation.validate(() => ({
        remarks: /^[A-Za-z0-9, ]{1,140}$/.test(note) ? undefined : msg.cancelRemarks,
      }))
    )
      return;
    const result = await cancel({ id: selectedId, body: { remarks: note } });
    if (result.data) close();
    else {
      const errors = extractFieldErrors<"remarks">(result.error);
      if (errors?.remarks) validation.showErrors(errors);
    }
  }

  return (
    <>
      <TodayHistory
        service="credit"
        renderActions={(row) =>
          row.state === "pending" && (
            <>
              <Button size="small" onClick={() => setEditing(row.id)}>
                {msg.edit}
              </Button>
              <Button size="small" color="error" onClick={() => setSelectedId(row.id)}>
                {msg.cancel}
              </Button>
            </>
          )
        }
      />
      {editing && (
        <EditRequest
          key={editing}
          id={editing}
          onClose={() => setEditing(undefined)}
          onSaved={() => {
            setEditing(undefined);
            notify({ message: msg.editSaved });
          }}
        />
      )}
      <Dialog
        open={selectedId !== undefined}
        onClose={() => !isLoading && close()}
        aria-labelledby="credit-cancel-title"
      >
        <DialogTitle id="credit-cancel-title">{msg.cancelTitle}</DialogTitle>
        <DialogContent>
          <Stack ref={validation.formRef} gap={2}>
            <Typography>{msg.cancelDescription}</Typography>
            <TextField
              name="remarks"
              label={msg.remarks}
              required
              value={remarks}
              disabled={isLoading}
              inputProps={{ maxLength: 140 }}
              onChange={(event) => {
                setRemarks(event.target.value);
                validation.clearError("remarks");
              }}
              error={validation.errorFor("remarks")}
              helperText={validation.helperFor("remarks")}
            />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button autoFocus disabled={isLoading} onClick={close}>
            {msg.keep}
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={isLoading}
            onClick={() => void confirmCancellation()}
          >
            {msg.confirmCancel}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export function Component() {
  const [params, setParams] = useSearchParams();
  const today = params.get("tab") === "today";
  const requestId = today ? params.get("requestId") : null;
  const request = api.endpoints.getCreditRequest.useQuery(
    { id: requestId ?? "" },
    { skip: !requestId, refetchOnMountOrArgChange: true },
  );
  const accounts = api.endpoints.getCreditAccounts.useQuery(undefined, { skip: today });

  function selectTab(next: "request" | "today") {
    const search = new URLSearchParams(params);
    search.delete("requestId");
    if (next === "today") search.set("tab", "today");
    else search.delete("tab");
    setParams(search);
  }

  return (
    <Stack spacing={2} sx={{ minWidth: 0 }}>
      <ServicePaymentHeader
        wrapNavigation
        icon={<ServiceIcon name="wallet" />}
        title="Load wallet"
        description="Tell us about your deposit and we'll credit your wallet after checking it."
        navigation={
          <Stack
            direction={{ xs: "column", sm: "row" }}
            gap={1}
            alignItems={{ xs: "flex-start", sm: "center" }}
          >
            <Button component={Link} to="/credit/deposit-banks" variant="outlined">
              Where to deposit
            </Button>
            <SegmentedTabs
              revealOptions
              label="Load wallet"
              value={today ? "today" : "request"}
              onChange={selectTab}
              tabs={[
                {
                  value: "request",
                  label: "New request",
                  id: "credit-request-tab",
                  panelId: "credit-request-panel",
                },
                {
                  value: "today",
                  label: "Today",
                  id: "credit-today-tab",
                  panelId: "credit-today-panel",
                },
              ]}
            />
          </Stack>
        }
      />
      <Box
        id="credit-request-panel"
        role="tabpanel"
        aria-labelledby="credit-request-tab"
        hidden={today}
      >
        {accounts.data?.accounts.length ? (
          <RequestForm
            {...accounts.data}
            visible={!today}
            onViewRequests={(id) => setParams({ tab: "today", requestId: id })}
          />
        ) : (
          !today &&
          (accounts.isError ? (
            <EmptyState
              title="Company accounts unavailable"
              description="Could not load company deposit accounts."
              actionLabel="Retry"
              onAction={() => void accounts.refetch()}
            />
          ) : accounts.data ? (
            <EmptyState
              title="No company accounts available"
              description="Check back later to load your wallet."
            />
          ) : (
            <Box role="status" aria-label="Loading company accounts">
              <Skeleton sx={{ height: 240 }} />
            </Box>
          ))
        )}
      </Box>
      <Box
        id="credit-today-panel"
        role="tabpanel"
        aria-labelledby="credit-today-tab"
        hidden={!today}
      >
        {today && (
          <>
            {requestId && (
              <Paper sx={{ p: 2, mb: 2 }}>
                {request.currentData ? (
                  <Stack spacing={1}>
                    <Typography variant="h6">
                      Request status: {requestStatus(request.currentData).label}
                    </Typography>
                    <KeyValueList
                      rows={[
                        { label: "Request ID", value: request.currentData.id },
                        {
                          label: "UTR / reference",
                          value: request.currentData.utrLast4
                            ? `•••• ${request.currentData.utrLast4}`
                            : "Not provided",
                        },
                        {
                          label: "Last update",
                          value: formatDateTime(request.currentData.updatedAt),
                        },
                      ]}
                    />
                    {supportHref(request.currentData.id) && (
                      <Button component={Link} to={supportHref(request.currentData.id)!}>
                        Get help with this request
                      </Button>
                    )}
                    {request.currentData.state === "failed" && (
                      <Typography>
                        {requestStatus(request.currentData).reason} Check the deposit details and
                        contact support before submitting another request.
                      </Typography>
                    )}
                  </Stack>
                ) : request.isError ? (
                  <Typography>Could not load this request. Try again.</Typography>
                ) : (
                  <Typography role="status">Loading request…</Typography>
                )}
              </Paper>
            )}
            <CreditToday />
          </>
        )}
      </Box>
    </Stack>
  );
}
