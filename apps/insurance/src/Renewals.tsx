import { useCallback, useEffect, useState, type FormEvent, type HTMLAttributes } from "react";
import {
  DialogActions,
  DialogContent,
  DialogTitle,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import {
  useGetInsuranceRenewalRedirectMutation,
  useListInsurancePartnersQuery,
  useListInsuranceRenewalsQuery,
  type ListInsuranceRenewalsApiArg,
  type ListInsuranceRenewalsApiResponse,
} from "@rd/api-client";
import { describeApiError } from "@rd/platform";
import {
  Alert,
  Button,
  Dialog,
  EmptyState,
  fieldWidth,
  formatDate,
  formatDateTime,
  monoSx,
  Panel,
  Paper,
  Stack,
  StatusBadge,
  tabularNumerals,
  Typography,
  useToast,
} from "@rd/ui";
import { money } from "./payment";

const labels = {
  due: { label: "Due", tone: "pending" },
  overdue: { label: "Overdue", tone: "failed" },
  renewed: { label: "Renewed", tone: "success" },
} as const;
type Status = ListInsuranceRenewalsApiArg["body"]["status"];
type RenewalRow = ListInsuranceRenewalsApiResponse["items"][number];

function RenewDialog({
  row,
  partnerName,
  countdownSeconds,
  onClose,
}: {
  row: RenewalRow;
  partnerName: string;
  countdownSeconds: number;
  onClose: () => void;
}) {
  const { notify } = useToast();
  const [secondsLeft, setSecondsLeft] = useState(countdownSeconds);
  const [getRedirect, redirectState] = useGetInsuranceRenewalRedirectMutation();
  const [opened, setOpened] = useState(false);
  const [autoStopped, setAutoStopped] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    void getRedirect({ id: row.id });
  }, [getRedirect, row.id]);

  useEffect(() => {
    if (secondsLeft <= 0 || autoStopped || opened) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft, autoStopped, opened]);

  const redirectUrl = redirectState.data?.redirectUrl;
  const safeUrl = redirectUrl?.startsWith("https://") ? redirectUrl : undefined;

  const openPartner = useCallback((url: string) => {
    setAutoStopped(true);
    setOpened(true);
    setSecondsLeft(0);
    // With noopener this returns null even when the tab opens, so a blocked tab cannot be detected.
    window.open(url, "_blank", "noopener,noreferrer");
  }, []);

  useEffect(() => {
    if (secondsLeft === 0 && safeUrl && !opened && !autoStopped) {
      openPartner(safeUrl);
    }
  }, [secondsLeft, safeUrl, opened, autoStopped, openPartner]);

  function handleClose() {
    setAutoStopped(true);
    onClose();
  }

  async function copyVehicle() {
    if (!row.vehicleNumber) return;
    setCopyFailed(false);
    if (!navigator.clipboard?.writeText) {
      setCopyFailed(true);
      return;
    }
    try {
      await navigator.clipboard.writeText(row.vehicleNumber);
      notify({ message: "Vehicle number copied." });
    } catch {
      setCopyFailed(true);
    }
  }

  return (
    <Dialog
      testId="insurance-renew-dialog"
      open
      onClose={handleClose}
      maxWidth="xs"
      fullWidth
      aria-labelledby="renew-dialog-title"
    >
      <DialogTitle id="renew-dialog-title">Renew with {partnerName}</DialogTitle>
      <DialogContent dividers>
        <Stack spacing={1.5}>
          <Typography variant="body2">
            Policy{" "}
            <strong style={{ fontVariantNumeric: "tabular-nums" }}>{row.policyNumber}</strong> for{" "}
            {row.holderName}.
          </Typography>
          {row.vehicleNumber && (
            <Paper variant="outlined" sx={{ p: 1.25 }}>
              <Stack spacing={1}>
                <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
                  <Stack>
                    <Typography variant="caption" color="text.secondary">
                      Vehicle number
                    </Typography>
                    <Typography variant="subtitle2" sx={{ ...monoSx, userSelect: "all" }}>
                      {row.vehicleNumber}
                    </Typography>
                  </Stack>
                  <Button
                    data-testid="insurance-renew-copy-vehicle"
                    size="small"
                    variant="outlined"
                    onClick={() => void copyVehicle()}
                  >
                    Copy vehicle no.
                  </Button>
                </Stack>
                {copyFailed && (
                  <Alert data-testid="insurance-renew-copy-error" severity="warning">
                    Could not copy automatically. Select the vehicle number above to copy it.
                  </Alert>
                )}
              </Stack>
            </Paper>
          )}
          {redirectState.isError ? (
            <Alert data-testid="insurance-renew-error" severity="error">
              {describeApiError(redirectState.error).message}
            </Alert>
          ) : redirectUrl && !safeUrl ? (
            <Alert data-testid="insurance-renew-invalid-url" severity="error">
              Partner redirect URL must use HTTPS.
            </Alert>
          ) : !safeUrl ? (
            <Typography
              data-testid="insurance-renew-loading"
              role="status"
              variant="body2"
              color="text.secondary"
            >
              Preparing partner renewal page…
            </Typography>
          ) : secondsLeft > 0 && !autoStopped && !opened ? (
            <Typography
              data-testid="insurance-renew-countdown"
              role="status"
              variant="body2"
              color="text.secondary"
            >
              Opening {partnerName} in {secondsLeft}s…
            </Typography>
          ) : (
            <Typography
              data-testid="insurance-renew-ready"
              role="status"
              variant="body2"
              color="text.secondary"
            >
              {opened
                ? "The partner page opens in a new tab. If you do not see it, allow pop-ups and select Open partner."
                : "Partner renewal page ready."}
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button data-testid="insurance-renew-close" onClick={handleClose}>
          Close
        </Button>
        {safeUrl && (
          <Button
            data-testid="insurance-renew-partner"
            variant="contained"
            onClick={() => openPartner(safeUrl)}
          >
            Open partner
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}

export function Renewals() {
  const mobile = useMediaQuery(useTheme().breakpoints.down("sm"));
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<Status>();
  const [cursors, setCursors] = useState<string[]>([]);
  const [selected, setSelected] = useState<RenewalRow>();
  const partnersQuery = useListInsurancePartnersQuery();
  const query = useListInsuranceRenewalsQuery(
    {
      body: { search: search || undefined, status, cursor: cursors.at(-1), limit: 25 },
    },
    { refetchOnMountOrArgChange: true },
  );
  const data = query.currentData;
  const next = data?.nextCursor;
  const partnerMap = new Map(
    (partnersQuery.currentData?.items ?? []).map((item) => [item.code, item]),
  );

  function apply(event: FormEvent) {
    event.preventDefault();
    setSearch(draft.trim());
    setCursors([]);
  }

  return (
    <Panel testId="insurance-renewals" title="Customer insurance renewals">
      <Stack spacing={2}>
        <Stack
          data-testid="insurance-renewals-form"
          component="form"
          onSubmit={apply}
          direction={{ xs: "column", sm: "row" }}
          gap={1}
        >
          <TextField
            data-testid="insurance-renewals-search-field"
            label="Search renewals"
            size="small"
            value={draft}
            autoComplete="off"
            sx={{ maxWidth: fieldWidth.search, width: "100%" }}
            inputProps={{ "data-testid": "insurance-renewals-search", maxLength: 100 }}
            onChange={(event) => setDraft(event.target.value)}
          />
          <TextField
            data-testid="insurance-renewals-status-field"
            SelectProps={{
              SelectDisplayProps: {
                "data-testid": "insurance-renewals-status",
              } as HTMLAttributes<HTMLDivElement>,
            }}
            select
            label="Status"
            size="small"
            value={status ?? ""}
            sx={{ minWidth: 160, maxWidth: fieldWidth.ifsc }}
            onChange={(event) => {
              setStatus((event.target.value || undefined) as Status);
              setCursors([]);
            }}
          >
            <MenuItem data-testid="insurance-renewals-status-all" value="">
              All statuses
            </MenuItem>
            {Object.entries(labels).map(([key, { label }]) => (
              <MenuItem data-testid={`insurance-renewals-status-${key}`} value={key} key={key}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          <Button data-testid="insurance-renewals-submit" type="submit">
            Search
          </Button>
        </Stack>
        {query.isError ? (
          <EmptyState
            testId="insurance-renewals-error"
            title="Renewals unavailable"
            description="Could not load customer insurance renewals."
            actionLabel="Retry"
            onAction={() => void query.refetch()}
          />
        ) : !data ? (
          <Typography data-testid="insurance-renewals-loading" role="status">
            Loading renewals…
          </Typography>
        ) : (
          <>
            <Typography variant="body2" color="text.secondary">
              Last updated {formatDateTime(data.updatedAt)}
            </Typography>
            {data.items.length === 0 ? (
              <EmptyState
                testId="insurance-renewals-empty"
                title="No matching renewals"
                description="Try clearing the search or status filter."
                actionLabel={search || status ? "Clear filters" : undefined}
                onAction={
                  search || status
                    ? () => {
                        setDraft("");
                        setSearch("");
                        setStatus(undefined);
                        setCursors([]);
                      }
                    : undefined
                }
              />
            ) : mobile ? (
              <Stack
                component="ul"
                data-testid="insurance-renewals-list"
                spacing={1.5}
                sx={{ listStyle: "none", m: 0, p: 0 }}
              >
                {data.items.map((row) => (
                  <Paper
                    data-testid={`insurance-renewals-row-${row.id}`}
                    component="li"
                    key={row.id}
                    variant="outlined"
                    sx={{ p: 1.5, minWidth: 0 }}
                  >
                    <Stack spacing={0.75}>
                      <Stack
                        direction="row"
                        justifyContent="space-between"
                        alignItems="center"
                        gap={1}
                      >
                        <Typography variant="subtitle2" sx={tabularNumerals}>
                          {money(row.amount)}
                        </Typography>
                        <StatusBadge
                          status={labels[row.status].tone}
                          label={labels[row.status].label}
                        />
                      </Stack>
                      <Typography variant="body2" fontWeight={600}>
                        {row.holderName} · {row.policyNumber}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {row.product} · Due {formatDate(row.dueDate)}
                      </Typography>
                      {row.status !== "renewed" && (
                        <Button
                          data-testid={`insurance-renewals-open-${row.id}`}
                          size="small"
                          variant="outlined"
                          onClick={() => setSelected(row)}
                          aria-label={`Renew ${row.policyNumber}`}
                        >
                          Renew
                        </Button>
                      )}
                    </Stack>
                  </Paper>
                ))}
              </Stack>
            ) : (
              <TableContainer>
                <Table
                  data-testid="insurance-renewals-list"
                  size="small"
                  aria-label="Insurance renewal report"
                >
                  <TableHead>
                    <TableRow>
                      <TableCell>Policy number</TableCell>
                      <TableCell>Policyholder</TableCell>
                      <TableCell>Product</TableCell>
                      <TableCell>Due date</TableCell>
                      <TableCell align="right">Premium</TableCell>
                      <TableCell>Status</TableCell>
                      <TableCell align="right">Action</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {data.items.map((row) => (
                      <TableRow data-testid={`insurance-renewals-row-${row.id}`} key={row.id}>
                        <TableCell>{row.policyNumber}</TableCell>
                        <TableCell>{row.holderName}</TableCell>
                        <TableCell>{row.product}</TableCell>
                        <TableCell>{formatDate(row.dueDate)}</TableCell>
                        <TableCell align="right">{money(row.amount)}</TableCell>
                        <TableCell>
                          <StatusBadge
                            status={labels[row.status].tone}
                            label={labels[row.status].label}
                          />
                        </TableCell>
                        <TableCell align="right">
                          {row.status !== "renewed" ? (
                            <Button
                              data-testid={`insurance-renewals-open-${row.id}`}
                              size="small"
                              variant="outlined"
                              onClick={() => setSelected(row)}
                              aria-label={`Renew ${row.policyNumber}`}
                            >
                              Renew
                            </Button>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
            {(cursors.length > 0 || next) && (
              <Stack direction="row" justifyContent="flex-end">
                <Button
                  data-testid="insurance-renewals-previous"
                  disabled={!cursors.length}
                  onClick={() => setCursors(cursors.slice(0, -1))}
                >
                  Previous
                </Button>
                <Button
                  data-testid="insurance-renewals-next"
                  disabled={!next}
                  onClick={() => next && setCursors([...cursors, next])}
                >
                  Next
                </Button>
              </Stack>
            )}
          </>
        )}
        {selected && (
          <RenewDialog
            row={selected}
            partnerName={partnerMap.get(selected.partner)?.name ?? selected.partner}
            countdownSeconds={partnerMap.get(selected.partner)?.countdownSeconds ?? 5}
            onClose={() => setSelected(undefined)}
          />
        )}
      </Stack>
    </Panel>
  );
}
