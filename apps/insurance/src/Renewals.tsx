import { useEffect, useState, type FormEvent } from "react";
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

  useEffect(() => {
    void getRedirect({ id: row.id });
  }, [getRedirect, row.id]);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [secondsLeft]);

  const redirectUrl = redirectState.data?.redirectUrl;
  const safeUrl = redirectUrl?.startsWith("https://") ? redirectUrl : undefined;

  useEffect(() => {
    if (secondsLeft === 0 && safeUrl && !opened) {
      setOpened(true);
      window.open(safeUrl, "_blank", "noopener,noreferrer");
    }
  }, [secondsLeft, safeUrl, opened]);

  async function copyVehicle() {
    if (!row.vehicleNumber) return;
    await navigator.clipboard?.writeText(row.vehicleNumber);
    notify({ message: "Vehicle number copied." });
  }

  return (
    <Dialog open onClose={onClose} maxWidth="xs" fullWidth aria-labelledby="renew-dialog-title">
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
              <Stack direction="row" alignItems="center" justifyContent="space-between" gap={1}>
                <Stack>
                  <Typography variant="caption" color="text.secondary">
                    Vehicle number
                  </Typography>
                  <Typography variant="subtitle2" sx={monoSx}>
                    {row.vehicleNumber}
                  </Typography>
                </Stack>
                <Button size="small" variant="outlined" onClick={() => void copyVehicle()}>
                  Copy vehicle no.
                </Button>
              </Stack>
            </Paper>
          )}
          {redirectState.isError ? (
            <Alert severity="error">{describeApiError(redirectState.error).message}</Alert>
          ) : redirectUrl && !safeUrl ? (
            <Alert severity="error">Partner redirect URL must use HTTPS.</Alert>
          ) : secondsLeft > 0 ? (
            <Typography role="status" variant="body2" color="text.secondary">
              Opening {partnerName} in {secondsLeft}s…
            </Typography>
          ) : (
            <Typography role="status" variant="body2" color="text.secondary">
              Partner renewal page ready.
            </Typography>
          )}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Close</Button>
        {safeUrl && (
          <Button
            variant="contained"
            onClick={() => window.open(safeUrl, "_blank", "noopener,noreferrer")}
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
    <Panel title="Customer insurance renewals">
      <Stack spacing={2}>
        <Stack component="form" onSubmit={apply} direction={{ xs: "column", sm: "row" }} gap={1}>
          <TextField
            label="Search renewals"
            size="small"
            value={draft}
            autoComplete="off"
            sx={{ maxWidth: fieldWidth.search, width: "100%" }}
            inputProps={{ maxLength: 100 }}
            onChange={(event) => setDraft(event.target.value)}
          />
          <TextField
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
            <MenuItem value="">All statuses</MenuItem>
            {Object.entries(labels).map(([key, { label }]) => (
              <MenuItem value={key} key={key}>
                {label}
              </MenuItem>
            ))}
          </TextField>
          <Button type="submit">Search</Button>
        </Stack>
        {query.isError ? (
          <EmptyState
            title="Renewals unavailable"
            description="Could not load customer insurance renewals."
            actionLabel="Retry"
            onAction={() => void query.refetch()}
          />
        ) : !data ? (
          <Typography role="status">Loading renewals…</Typography>
        ) : (
          <>
            <Typography variant="body2" color="text.secondary">
              Last updated {formatDateTime(data.updatedAt)}
            </Typography>
            {data.items.length === 0 ? (
              <EmptyState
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
              <Stack component="ul" spacing={1.5} sx={{ listStyle: "none", m: 0, p: 0 }}>
                {data.items.map((row) => (
                  <Paper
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
                <Table size="small" aria-label="Insurance renewal report">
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
                      <TableRow key={row.id}>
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
                <Button disabled={!cursors.length} onClick={() => setCursors(cursors.slice(0, -1))}>
                  Previous
                </Button>
                <Button disabled={!next} onClick={() => next && setCursors([...cursors, next])}>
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
