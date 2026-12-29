import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Card,
  Checkbox,
  Chip,
  DialogActions,
  DialogContent,
  DialogTitle,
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
import { Button, Dialog } from "@rd/ui";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { Client, SalesError } from "../api";
import type {
  SalesLeadsListApiArg,
  SalesLeadsListApiResponse,
  SalesMeApiResponse,
} from "../api/generated-api";
import { EmployeePicker } from "../components/EmployeePicker";
import {
  EmptyState,
  ErrorState,
  LoadingState,
  NoPermissionState,
  ProblemAlert,
} from "../components/States";
import type { Messages } from "../messages";
import { formatIstDateTime, isValidDateString } from "../time";

type LeadItem = SalesLeadsListApiResponse["items"][number];
type LeadStatus = NonNullable<SalesLeadsListApiArg["status"]>;
const LEAD_STATUSES: LeadStatus[] = [
  "new",
  "onboarding_in_progress",
  "kyc_submitted",
  "approved",
  "rejected",
  "not_interested",
];
const PAGE_SIZE = 20;

interface BulkResultRow {
  leadId: string;
  label: string;
  ok: boolean;
  message: string;
}

function LeadsScreen({
  client,
  user,
  m,
}: {
  client: Client;
  user: SalesMeApiResponse;
  m: Messages;
}) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const allowed = user.permissions.includes("sales.leads.read");
  const canRemap = user.permissions.includes("sales.leads.remap");

  const statusParam = searchParams.get("status");
  const statusFilter = LEAD_STATUSES.includes(statusParam as LeadStatus)
    ? (statusParam as LeadStatus)
    : undefined;
  const fromDateParam = searchParams.get("fromDate");
  const fromDate = isValidDateString(fromDateParam) ? fromDateParam : undefined;
  const toDateParam = searchParams.get("toDate");
  const toDate = isValidDateString(toDateParam) ? toDateParam : undefined;
  const pageParam = Number(searchParams.get("page") || "1");
  const page = Number.isInteger(pageParam) && pageParam > 0 ? pageParam : 1;
  const offset = (page - 1) * PAGE_SIZE;

  const [statusInput, setStatusInput] = useState<string>(statusFilter ?? "");
  const [fromInput, setFromInput] = useState(fromDate ?? "");
  const [toInput, setToInput] = useState(toDate ?? "");

  // RMN stays strictly in component state — never written to URL, storage, or logs.
  const [rmnInput, setRmnInput] = useState("");
  const [submittedDateInput, setSubmittedDateInput] = useState("");
  const [searchValidationError, setSearchValidationError] = useState<string>();
  const [activeSearch, setActiveSearch] = useState<{
    rmn?: string;
    submittedDate?: string;
    offset: number;
  } | null>(null);

  const [data, setData] = useState<SalesLeadsListApiResponse>();
  const [loading, setLoading] = useState(allowed);
  const [error, setError] = useState<SalesError>();
  const [reloadTick, setReloadTick] = useState(0);
  const reqRef = useRef(0);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [remapOpen, setRemapOpen] = useState(false);
  const [newOwnerId, setNewOwnerId] = useState("");
  const [remark, setRemark] = useState("");
  const [remapFieldError, setRemapFieldError] = useState<{ owner?: string; remark?: string }>({});
  const [remapBusy, setRemapBusy] = useState(false);
  const [remapError, setRemapError] = useState<SalesError>();
  const [bulkResults, setBulkResults] = useState<BulkResultRow[] | null>(null);
  const bulkTriggerRef = useRef<HTMLButtonElement | null>(null);
  const bulkDialogInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setStatusInput(statusFilter ?? "");
    setFromInput(fromDate ?? "");
    setToInput(toDate ?? "");
  }, [statusFilter, fromDate, toDate]);

  useEffect(() => {
    if (!allowed) return;
    const reqId = ++reqRef.current;
    setLoading(true);
    setError(undefined);
    setSelectedIds([]);

    const promise = activeSearch
      ? client.leadsSearch({
          rmn: activeSearch.rmn,
          submittedDate: activeSearch.submittedDate,
          limit: PAGE_SIZE,
          offset: activeSearch.offset,
        })
      : client.leadsList({
          status: statusFilter,
          fromDate,
          toDate,
          limit: PAGE_SIZE,
          offset,
        });

    void promise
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
  }, [allowed, client, activeSearch, statusFilter, fromDate, toDate, offset, reloadTick]);

  const applyFilters = () => {
    setActiveSearch(null);
    const next = new URLSearchParams();
    if (statusInput && LEAD_STATUSES.includes(statusInput as LeadStatus)) {
      next.set("status", statusInput);
    }
    if (isValidDateString(fromInput)) next.set("fromDate", fromInput);
    if (isValidDateString(toInput)) next.set("toDate", toInput);
    next.set("page", "1");
    setSearchParams(next);
  };

  const clearFilters = () => {
    setActiveSearch(null);
    setStatusInput("");
    setFromInput("");
    setToInput("");
    setSearchParams(new URLSearchParams());
  };

  const runSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const rmn = rmnInput.trim();
    const submittedDate = submittedDateInput.trim();
    if (!rmn && !submittedDate) {
      setSearchValidationError(m.leads.searchNeedOne);
      return;
    }
    if (rmn && !/^[6-9]\d{9}$/.test(rmn)) {
      setSearchValidationError(m.leads.rmnError);
      return;
    }
    setSearchValidationError(undefined);
    setActiveSearch({
      rmn: rmn || undefined,
      submittedDate: isValidDateString(submittedDate) ? submittedDate : undefined,
      offset: 0,
    });
  };

  const clearSearch = () => {
    setRmnInput("");
    setSubmittedDateInput("");
    setSearchValidationError(undefined);
    setActiveSearch(null);
  };

  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const activeOffset = activeSearch ? activeSearch.offset : offset;
  const currentPage = Math.floor(activeOffset / PAGE_SIZE) + 1;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const goToPage = (nextPage: number) => {
    if (activeSearch) {
      setActiveSearch({ ...activeSearch, offset: (nextPage - 1) * PAGE_SIZE });
      return;
    }
    const next = new URLSearchParams(searchParams);
    next.set("page", String(nextPage));
    setSearchParams(next);
  };

  const allSelected = items.length > 0 && items.every((item) => selectedIds.includes(item.id));
  const toggleAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(items.map((i) => i.id));
    }
  };
  const toggleOne = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const openBulkDialog = () => {
    setNewOwnerId("");
    setRemark("");
    setRemapFieldError({});
    setRemapError(undefined);
    setBulkResults(null);
    setRemapOpen(true);
  };

  const closeBulkDialog = () => {
    setRemapOpen(false);
    setTimeout(() => bulkTriggerRef.current?.focus(), 0);
  };

  const leadLabelById = (id: string) => {
    const match = items.find((i) => i.id === id);
    return match ? `${match.shopName} (${match.customerName})` : id;
  };

  const submitBulkRemap = async () => {
    const nextErr: { owner?: string; remark?: string } = {};
    if (!newOwnerId) nextErr.owner = m.lead.newOwnerRequired;
    if (!remark.trim()) nextErr.remark = m.remarkRequired;
    if (nextErr.owner || nextErr.remark) {
      setRemapFieldError(nextErr);
      return;
    }
    setRemapFieldError({});
    setRemapError(undefined);
    setRemapBusy(true);
    try {
      const res = await client.remapLeadsBulk({
        leadIds: selectedIds,
        newOwnerId,
        remark: remark.trim(),
      });
      setBulkResults(
        res.items.map((item: LeadItem) => ({
          leadId: item.id,
          label: `${item.shopName} (${item.customerName})`,
          ok: true,
          message: m.leads.bulkSuccess,
        })),
      );
      setSelectedIds([]);
      setReloadTick((t) => t + 1);
    } catch (err) {
      const salesErr = err as SalesError;
      setRemapError(salesErr);
      if (salesErr.fieldErrors) {
        const rows: BulkResultRow[] = selectedIds.map((id) => {
          const code = salesErr.fieldErrors?.[`leadIds.${id}`];
          if (code) {
            const reasonText = (m.leads.remapReason as Record<string, string>)[code] ?? code;
            return { leadId: id, label: leadLabelById(id), ok: false, message: reasonText };
          }
          return {
            leadId: id,
            label: leadLabelById(id),
            ok: false,
            message: m.leads.bulkFailed,
          };
        });
        setBulkResults(rows);
      }
      if (salesErr.status === 409) {
        setReloadTick((t) => t + 1);
      }
    } finally {
      setRemapBusy(false);
    }
  };

  const statusChipColor = (s: LeadItem["status"]) => {
    if (s === "approved") return "success";
    if (s === "rejected" || s === "not_interested") return "default";
    if (s === "kyc_submitted") return "info";
    return "primary";
  };

  return (
    <Stack spacing={2} data-testid="sales-leads-screen">
      <Typography component="h1" variant="h1">
        {m.leads.title}
      </Typography>

      {!allowed ? (
        <NoPermissionState testId="sales-leads-no-permission" m={m} />
      ) : (
        <>
          <Card sx={{ p: 2 }} component="section" aria-labelledby="sales-leads-filters-heading">
            <Stack spacing={2}>
              <Typography id="sales-leads-filters-heading" component="h2" variant="h2">
                {m.leads.filtersHeading}
              </Typography>
              <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                <FormControl sx={{ minWidth: { xs: "100%", md: 200 } }}>
                  <InputLabel id="sales-leads-status-label">{m.leads.statusLabel}</InputLabel>
                  <Select
                    data-testid="sales-leads-status-field"
                    labelId="sales-leads-status-label"
                    label={m.leads.statusLabel}
                    value={statusInput}
                    onChange={(e) => setStatusInput(String(e.target.value))}
                    SelectDisplayProps={{
                      ...({ "data-testid": "sales-leads-status" } as Record<string, string>),
                      style: { minHeight: 28, display: "flex", alignItems: "center" },
                    }}
                  >
                    <MenuItem value="" data-testid="sales-leads-status-all" sx={{ minHeight: 44 }}>
                      {m.all}
                    </MenuItem>
                    {LEAD_STATUSES.map((s) => (
                      <MenuItem
                        key={s}
                        value={s}
                        data-testid={`sales-leads-status-${s}`}
                        sx={{ minHeight: 44 }}
                      >
                        {m.leads.leadStatus[s]}
                      </MenuItem>
                    ))}
                  </Select>
                </FormControl>
                <TextField
                  data-testid="sales-leads-from-date-field"
                  type="date"
                  label={m.leads.fromDate}
                  value={fromInput}
                  onChange={(e) => setFromInput(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ "data-testid": "sales-leads-from-date", style: { minHeight: 28 } }}
                />
                <TextField
                  data-testid="sales-leads-to-date-field"
                  type="date"
                  label={m.leads.toDate}
                  value={toInput}
                  onChange={(e) => setToInput(e.target.value)}
                  InputLabelProps={{ shrink: true }}
                  inputProps={{ "data-testid": "sales-leads-to-date", style: { minHeight: 28 } }}
                />
                <Stack direction="row" gap={1} alignItems="center">
                  <Button
                    testId="sales-leads-apply-filters"
                    variant="contained"
                    onClick={applyFilters}
                    sx={{ minHeight: 44 }}
                  >
                    {m.leads.applyFilters}
                  </Button>
                  <Button
                    testId="sales-leads-clear-filters"
                    onClick={clearFilters}
                    sx={{ minHeight: 44 }}
                  >
                    {m.clear}
                  </Button>
                </Stack>
              </Stack>
            </Stack>
          </Card>

          <Card
            sx={{ p: 2 }}
            component="form"
            autoComplete="off"
            noValidate
            onSubmit={runSearch}
            data-testid="sales-leads-search-form"
            aria-labelledby="sales-leads-search-heading"
          >
            <Stack spacing={1.5}>
              <Typography id="sales-leads-search-heading" component="h2" variant="h2">
                {m.leads.searchHeading}
              </Typography>
              <Alert severity="info" data-testid="sales-leads-search-notice">
                {m.leads.searchNotice}
              </Alert>
              <Stack direction={{ xs: "column", md: "row" }} spacing={2}>
                <TextField
                  data-testid="sales-leads-rmn-field"
                  label={m.leads.rmnLabel}
                  type="tel"
                  autoComplete="off"
                  value={rmnInput}
                  onChange={(e) => {
                    setRmnInput(e.target.value);
                    setSearchValidationError(undefined);
                  }}
                  inputProps={{
                    "data-testid": "sales-leads-rmn-input",
                    inputMode: "numeric",
                    maxLength: 10,
                    style: { minHeight: 28 },
                  }}
                />
                <TextField
                  data-testid="sales-leads-submitted-date-field"
                  type="date"
                  label={m.leads.submittedDateLabel}
                  value={submittedDateInput}
                  onChange={(e) => {
                    setSubmittedDateInput(e.target.value);
                    setSearchValidationError(undefined);
                  }}
                  InputLabelProps={{ shrink: true }}
                  inputProps={{
                    "data-testid": "sales-leads-submitted-date",
                    style: { minHeight: 28 },
                  }}
                />
                <Stack direction="row" gap={1} alignItems="center">
                  <Button
                    type="submit"
                    testId="sales-leads-search-submit"
                    variant="contained"
                    sx={{ minHeight: 44 }}
                  >
                    {m.leads.searchButton}
                  </Button>
                  {activeSearch && (
                    <Button
                      testId="sales-leads-search-clear"
                      onClick={clearSearch}
                      sx={{ minHeight: 44 }}
                    >
                      {m.leads.clearSearch}
                    </Button>
                  )}
                </Stack>
              </Stack>
              {searchValidationError && (
                <Alert severity="error" role="alert" data-testid="sales-leads-search-error">
                  {searchValidationError}
                </Alert>
              )}
              {activeSearch && (
                <Typography
                  variant="body2"
                  color="text.secondary"
                  data-testid="sales-leads-search-active"
                >
                  {m.leads.searchActive}
                </Typography>
              )}
            </Stack>
          </Card>

          {canRemap && selectedIds.length > 0 && (
            <Card sx={{ p: 2 }} data-testid="sales-leads-bulk-bar">
              <Stack
                direction="row"
                justifyContent="space-between"
                alignItems="center"
                gap={1}
                flexWrap="wrap"
              >
                <Typography>
                  {selectedIds.length} {m.leads.selectedCount}
                </Typography>
                <Button
                  ref={bulkTriggerRef}
                  testId="sales-leads-bulk-remap-open"
                  variant="contained"
                  onClick={openBulkDialog}
                  sx={{ minHeight: 44 }}
                >
                  {m.leads.bulkRemap}
                </Button>
              </Stack>
            </Card>
          )}

          {loading ? (
            <LoadingState testId="sales-leads-loading" m={m} />
          ) : error ? (
            <ErrorState
              testId="sales-leads-error"
              retryTestId="sales-leads-retry"
              error={error}
              m={m}
              onRetry={() => setReloadTick((t) => t + 1)}
            />
          ) : items.length === 0 ? (
            <EmptyState testId="sales-leads-empty" text={m.leads.empty} />
          ) : (
            <>
              <Box sx={{ display: { xs: "flex", md: "none" }, flexDirection: "column", gap: 1.5 }}>
                {canRemap && (
                  <Stack direction="row" alignItems="center">
                    <Checkbox
                      data-testid="sales-leads-select-all-mobile-box"
                      checked={allSelected}
                      onChange={toggleAll}
                      inputProps={{
                        "aria-label": m.leads.selectAll,
                        ...({ "data-testid": "sales-leads-select-all-mobile" } as Record<
                          string,
                          string
                        >),
                      }}
                    />
                    <Typography variant="body2">{m.leads.selectAll}</Typography>
                  </Stack>
                )}
                {items.map((lead) => (
                  <Card key={lead.id} data-testid={`sales-lead-card-${lead.id}`} sx={{ p: 2 }}>
                    <Stack spacing={1}>
                      <Stack direction="row" alignItems="flex-start" gap={1}>
                        {canRemap && (
                          <Checkbox
                            data-testid={`sales-lead-select-box-${lead.id}`}
                            checked={selectedIds.includes(lead.id)}
                            onChange={() => toggleOne(lead.id)}
                            inputProps={{
                              "aria-label": `${m.leads.selectLead} ${lead.shopName}`,
                              ...({ "data-testid": `sales-lead-select-${lead.id}` } as Record<
                                string,
                                string
                              >),
                            }}
                          />
                        )}
                        <Box sx={{ flex: 1 }}>
                          <Typography fontWeight={600}>
                            <MuiLink
                              component={Link}
                              to={`/leads/${lead.id}`}
                              data-testid={`sales-lead-link-${lead.id}`}
                              underline="hover"
                            >
                              {lead.shopName}
                            </MuiLink>
                          </Typography>
                          <Typography variant="body2" color="text.secondary">
                            {lead.customerName} · {lead.rmnMasked}
                          </Typography>
                        </Box>
                        <Chip
                          size="small"
                          label={m.leads.leadStatus[lead.status]}
                          color={statusChipColor(lead.status)}
                        />
                      </Stack>
                      <Typography variant="body2" color="text.secondary">
                        {m.leads.owner}: {lead.ownerName} ({lead.ownerEmployeeCode})
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {lead.city}, {lead.state} · {formatIstDateTime(lead.formSubmittedAt)}
                      </Typography>
                      <Box>
                        <Button
                          testId={`sales-lead-open-${lead.id}`}
                          size="small"
                          onClick={() => navigate(`/leads/${lead.id}`)}
                          sx={{ minHeight: 44 }}
                        >
                          {m.leads.openLead}
                        </Button>
                      </Box>
                    </Stack>
                  </Card>
                ))}
              </Box>

              <TableContainer
                component={Card}
                sx={{ display: { xs: "none", md: "block" } }}
                data-testid="sales-leads-table"
              >
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      {canRemap && (
                        <TableCell padding="checkbox">
                          <Checkbox
                            data-testid="sales-leads-select-all-box"
                            checked={allSelected}
                            onChange={toggleAll}
                            inputProps={{
                              "aria-label": m.leads.selectAll,
                              ...({ "data-testid": "sales-leads-select-all" } as Record<
                                string,
                                string
                              >),
                            }}
                          />
                        </TableCell>
                      )}
                      <TableCell>{m.leads.shop}</TableCell>
                      <TableCell>{m.leads.customer}</TableCell>
                      <TableCell>{m.leads.rmn}</TableCell>
                      <TableCell>{m.status}</TableCell>
                      <TableCell>{m.leads.owner}</TableCell>
                      <TableCell>{m.leads.formSubmitted}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {items.map((lead) => (
                      <TableRow
                        key={lead.id}
                        hover
                        data-testid={`sales-lead-row-${lead.id}`}
                        onClick={() => navigate(`/leads/${lead.id}`)}
                        sx={{ cursor: "pointer" }}
                      >
                        {canRemap && (
                          <TableCell padding="checkbox" onClick={(e) => e.stopPropagation()}>
                            <Checkbox
                              data-testid={`sales-lead-row-select-box-${lead.id}`}
                              checked={selectedIds.includes(lead.id)}
                              onChange={() => toggleOne(lead.id)}
                              inputProps={{
                                "aria-label": `${m.leads.selectLead} ${lead.shopName}`,
                                ...({ "data-testid": `sales-lead-row-select-${lead.id}` } as Record<
                                  string,
                                  string
                                >),
                              }}
                            />
                          </TableCell>
                        )}
                        <TableCell>
                          <MuiLink
                            component={Link}
                            to={`/leads/${lead.id}`}
                            data-testid={`sales-lead-row-link-${lead.id}`}
                            onClick={(e) => e.stopPropagation()}
                            underline="hover"
                          >
                            {lead.shopName}
                          </MuiLink>
                        </TableCell>
                        <TableCell>{lead.customerName}</TableCell>
                        <TableCell>{lead.rmnMasked}</TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={m.leads.leadStatus[lead.status]}
                            color={statusChipColor(lead.status)}
                          />
                        </TableCell>
                        <TableCell>{lead.ownerName}</TableCell>
                        <TableCell>{formatIstDateTime(lead.formSubmittedAt)}</TableCell>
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
                data-testid="sales-leads-pagination"
              >
                <Typography variant="body2" color="text.secondary">
                  {m.pageOf} {currentPage} {m.of} {totalPages} ({total})
                </Typography>
                <Stack direction="row" gap={1}>
                  <Button
                    testId="sales-leads-prev"
                    disabled={currentPage <= 1}
                    onClick={() => goToPage(currentPage - 1)}
                    sx={{ minHeight: 44 }}
                  >
                    {m.previous}
                  </Button>
                  <Button
                    testId="sales-leads-next"
                    disabled={activeOffset + PAGE_SIZE >= total}
                    onClick={() => goToPage(currentPage + 1)}
                    sx={{ minHeight: 44 }}
                  >
                    {m.next}
                  </Button>
                </Stack>
              </Stack>
            </>
          )}

          <Dialog
            open={remapOpen}
            onClose={remapBusy ? undefined : closeBulkDialog}
            fullWidth
            maxWidth="sm"
            aria-labelledby="sales-bulk-remap-title"
            testId="sales-leads-bulk-dialog"
            TransitionProps={{ onEntered: () => bulkDialogInputRef.current?.focus() }}
          >
            <DialogTitle id="sales-bulk-remap-title">{m.leads.bulkRemapTitle}</DialogTitle>
            <DialogContent>
              <Stack spacing={2} sx={{ mt: 1 }}>
                {remapError && (
                  <ProblemAlert testId="sales-leads-bulk-error" error={remapError} m={m} />
                )}
                {bulkResults && (
                  <Stack spacing={1} data-testid="sales-leads-bulk-results">
                    <Typography variant="subtitle2">{m.leads.bulkResultTitle}</Typography>
                    {bulkResults.map((row) => (
                      <Alert
                        key={row.leadId}
                        severity={row.ok ? "success" : "error"}
                        data-testid={`sales-leads-bulk-result-${row.leadId}`}
                      >
                        {row.label}: {row.message}
                      </Alert>
                    ))}
                  </Stack>
                )}
                {!bulkResults?.every((r) => r.ok) && (
                  <>
                    <EmployeePicker
                      client={client}
                      m={m}
                      value={newOwnerId}
                      onChange={setNewOwnerId}
                      error={remapFieldError.owner}
                      testIdPrefix="sales-leads-bulk-owner"
                    />
                    <TextField
                      data-testid="sales-leads-bulk-remark-field"
                      label={m.remark}
                      inputRef={bulkDialogInputRef}
                      value={remark}
                      onChange={(e) => setRemark(e.target.value)}
                      multiline
                      minRows={2}
                      required
                      error={Boolean(remapFieldError.remark)}
                      helperText={remapFieldError.remark}
                      inputProps={{ "data-testid": "sales-leads-bulk-remark", maxLength: 500 }}
                    />
                  </>
                )}
              </Stack>
            </DialogContent>
            <DialogActions>
              <Button
                testId="sales-leads-bulk-cancel"
                onClick={closeBulkDialog}
                disabled={remapBusy}
                sx={{ minHeight: 44 }}
              >
                {bulkResults?.every((r) => r.ok) ? m.close : m.cancel}
              </Button>
              {!bulkResults?.every((r) => r.ok) && (
                <Button
                  testId="sales-leads-bulk-confirm"
                  variant="contained"
                  disabled={remapBusy}
                  onClick={() => void submitBulkRemap()}
                  sx={{ minHeight: 44 }}
                >
                  {remapBusy ? m.loading : m.confirm}
                </Button>
              )}
            </DialogActions>
          </Dialog>
        </>
      )}
    </Stack>
  );
}
export default LeadsScreen;
