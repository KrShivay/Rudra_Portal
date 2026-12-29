import { useCallback, useState } from "react";
import {
  Box,
  Card,
  Link as MuiLink,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { Button, formatInr } from "@rd/ui";
import { Link, useSearchParams } from "react-router-dom";
import type { Client } from "../api";
import type { SalesOverdueListApiResponse, SalesMeApiResponse } from "../api/generated-api";
import { CursorList } from "../components/CursorList";
import { EmployeePicker } from "../components/EmployeePicker";
import { NoPermissionState } from "../components/States";
import type { Messages } from "../messages";
import { formatIstDate, isValidDateString } from "../time";

type Props = { client: Client; user: SalesMeApiResponse; m: Messages };
type Row = SalesOverdueListApiResponse["items"][number];
function dpd(value: string | null) {
  return value && /^\d+$/.test(value) && Number(value) <= 2147483647 ? Number(value) : undefined;
}
const id = (row: Row) => row.id;

export default function OverdueScreen(props: Props) {
  const { m, user } = props;
  const [params, setParams] = useSearchParams();
  const ownerId = params.get("ownerId") || undefined;
  const minDpd = dpd(params.get("minDpd"));
  const maxDpd = dpd(params.get("maxDpd"));
  const month = params.get("disbursalMonth");
  const disbursalMonth = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined;
  const since = params.get("notContactedSince");
  const notContactedSince = isValidDateString(since) ? since : undefined;
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [revision, setRevision] = useState(0);
  const load = useCallback(
    (cursor?: string) => {
      const args = { ownerId, minDpd, maxDpd, disbursalMonth, notContactedSince, cursor };
      return query
        ? props.client.overdueSearch({ ...args, query })
        : props.client.overdueList(args);
    },
    [props.client, ownerId, minDpd, maxDpd, disbursalMonth, notContactedSince, query],
  );
  const filters = params.toString();
  return (
    <Stack spacing={2} data-testid="sales-overdue-screen" sx={{ overflowWrap: "anywhere" }}>
      <Typography component="h1" variant="h1">
        {m.nav.overdue}
      </Typography>
      {!user.permissions.includes("sales.overdue.read") ? (
        <NoPermissionState testId="sales-overdue-no-permission" m={m} />
      ) : (
        <>
          <Filters
            key={filters}
            {...props}
            initial={{
              ownerId: ownerId ?? "",
              minDpd: String(minDpd ?? ""),
              maxDpd: String(maxDpd ?? ""),
              disbursalMonth: disbursalMonth ?? "",
              notContactedSince: notContactedSince ?? "",
            }}
            apply={setParams}
          />
          <Card
            component="form"
            autoComplete="off"
            data-testid="sales-overdue-search-form"
            sx={{ p: 2 }}
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(input.trim());
              setRevision((n) => n + 1);
            }}
          >
            <Stack spacing={1.5}>
              <Typography component="h2" variant="h2">
                {m.overdue.search}
              </Typography>
              <TextField
                data-testid="sales-overdue-search-field"
                label={m.search}
                helperText={m.overdue.hint}
                autoComplete="off"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                inputProps={{
                  "data-testid": "sales-overdue-search-input",
                  maxLength: 100,
                  spellCheck: false,
                  style: { minHeight: 28 },
                }}
              />
              <Stack direction="row" flexWrap="wrap" gap={1}>
                <Button
                  testId="sales-overdue-search-submit"
                  type="submit"
                  variant="contained"
                  disabled={!input.trim()}
                  sx={{ minHeight: 44 }}
                >
                  {m.search}
                </Button>
                {query && (
                  <Button
                    testId="sales-overdue-search-clear"
                    type="button"
                    sx={{ minHeight: 44 }}
                    onClick={() => {
                      setInput("");
                      setQuery("");
                      setRevision((n) => n + 1);
                    }}
                  >
                    {m.leads.clearSearch}
                  </Button>
                )}
              </Stack>
              {query && (
                <Typography role="status" data-testid="sales-overdue-search-active">
                  {m.leads.searchActive}
                </Typography>
              )}
            </Stack>
          </Card>
          <CursorList
            key={JSON.stringify([filters, revision])}
            m={m}
            prefix="sales-overdue"
            empty={m.overdue.empty}
            load={load}
            rowId={id}
          >
            {(items) => <OverdueTable items={items} m={m} />}
          </CursorList>
        </>
      )}
    </Stack>
  );
}

const blank = { ownerId: "", minDpd: "", maxDpd: "", disbursalMonth: "", notContactedSince: "" };
function Filters({
  client,
  user,
  m,
  initial,
  apply,
}: Props & { initial: typeof blank; apply: (params: URLSearchParams) => void }) {
  const [values, setValues] = useState(initial);
  const invalid = Boolean(
    values.minDpd && values.maxDpd && Number(values.minDpd) > Number(values.maxDpd),
  );
  const fields = [
    ["minDpd", "number", "min-dpd"],
    ["maxDpd", "number", "max-dpd"],
    ["disbursalMonth", "month", "disbursal-month"],
    ["notContactedSince", "date", "not-contacted-since"],
  ] as const;
  return (
    <Card
      component="form"
      autoComplete="off"
      data-testid="sales-overdue-filters"
      sx={{ p: 2 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (invalid) {
          e.currentTarget.querySelector<HTMLInputElement>("[name=maxDpd]")?.focus();
          return;
        }
        const params = new URLSearchParams();
        for (const [key, value] of Object.entries(values))
          if (value)
            params.set(key, key === "minDpd" || key === "maxDpd" ? String(Number(value)) : value);
        apply(params);
      }}
    >
      <Stack spacing={2}>
        <Typography component="h2" variant="h2">
          {m.overdue.filters}
        </Typography>
        {user.permissions.includes("sales.team.read") && (
          <EmployeePicker
            filter
            client={client}
            m={m}
            value={values.ownerId}
            onChange={(ownerId) => setValues({ ...values, ownerId })}
            testIdPrefix="sales-overdue-owner"
          />
        )}
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "minmax(0,1fr)", sm: "repeat(2,minmax(0,1fr))" },
            gap: 2,
          }}
        >
          {fields.map(([key, type, slug]) => (
            <TextField
              key={key}
              data-testid={`sales-overdue-${slug}-field`}
              name={key}
              type={type}
              label={m.overdue[key]}
              InputLabelProps={{ shrink: true }}
              value={values[key]}
              onChange={(e) => setValues({ ...values, [key]: e.target.value })}
              inputProps={{
                "data-testid": "sales-overdue-" + slug,
                style: { minHeight: 28 },
                ...(type === "number" && { min: 0, max: 2147483647, step: 1 }),
                ...(type === "month" && {
                  pattern: "[0-9]{4}-(0[1-9]|1[0-2])",
                  placeholder: m.overdue.monthFormat,
                }),
              }}
              error={key === "maxDpd" && invalid}
              helperText={key === "maxDpd" && invalid ? m.overdue.range : undefined}
            />
          ))}
        </Box>
        <Stack direction="row" flexWrap="wrap" gap={1}>
          <Button
            type="submit"
            testId="sales-overdue-apply-filters"
            variant="contained"
            sx={{ minHeight: 44 }}
          >
            {m.leads.applyFilters}
          </Button>
          <Button
            type="button"
            testId="sales-overdue-clear-filters"
            onClick={() => {
              setValues(blank);
              apply(new URLSearchParams());
            }}
            sx={{ minHeight: 44 }}
          >
            {m.clear}
          </Button>
        </Stack>
      </Stack>
    </Card>
  );
}

function OverdueTable({ items, m }: { items: Row[]; m: Messages }) {
  const labels = [
    m.leads.customer,
    m.leads.shop,
    m.joiners.mobile,
    m.overdue.loanId,
    m.overdue.amount,
    m.overdue.edi,
    m.overdue.dpd,
    m.overdue.disbursed,
    m.leads.owner,
    m.overdue.asOf,
  ];
  return (
    <Card>
      <Table
        size="small"
        aria-label={m.nav.overdue}
        data-testid="sales-overdue-table"
        sx={{
          tableLayout: "fixed",
          display: { xs: "block", md: "table" },
          "& th, & td": { px: 0.75 },
        }}
      >
        <TableHead sx={{ display: { xs: "none", md: "table-header-group" } }}>
          <TableRow>
            {labels.map((label) => (
              <TableCell key={label}>{label}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody sx={{ display: { xs: "block", md: "table-row-group" } }}>
          {items.map((row) => {
            const cells = [
              <MuiLink
                key="name"
                component={Link}
                to={`/overdue/${row.id}`}
                data-testid={`sales-overdue-detail-link-${row.id}`}
                sx={{ display: "inline-flex", minHeight: 44, minWidth: 44, alignItems: "center" }}
              >
                {row.customerName}
              </MuiLink>,
              row.shopName ?? "—",
              row.customerMobileMasked,
              row.loanId,
              formatInr(row.overdueAmountPaise / 100),
              row.ediPaise === null ? "—" : formatInr(row.ediPaise / 100),
              row.dpd,
              row.disbursalDate ? formatIstDate(row.disbursalDate) : "—",
              `${row.ownerName} (${row.ownerEmployeeCode})`,
              formatIstDate(row.asOfDate),
            ];
            return (
              <TableRow
                key={row.id}
                data-testid={`sales-overdue-row-${row.id}`}
                sx={{ display: { xs: "block", md: "table-row" } }}
              >
                {labels.map((label, i) => (
                  <TableCell
                    key={label}
                    sx={{
                      display: { xs: "grid", md: "table-cell" },
                      gridTemplateColumns: "40% minmax(0,1fr)",
                      alignItems: "center",
                      gap: 1,
                    }}
                  >
                    <Box component="span" color="text.secondary" sx={{ display: { md: "none" } }}>
                      {label}
                    </Box>
                    {cells[i]}
                  </TableCell>
                ))}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}
