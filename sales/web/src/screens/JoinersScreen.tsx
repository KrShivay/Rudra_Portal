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
import { Button } from "@rd/ui";
import { Link, useSearchParams } from "react-router-dom";
import type { Client } from "../api";
import type { SalesJoinersListApiResponse, SalesMeApiResponse } from "../api/generated-api";
import { CursorList } from "../components/CursorList";
import { EmployeePicker } from "../components/EmployeePicker";
import { NoPermissionState } from "../components/States";
import type { Messages } from "../messages";
import { formatIstDate, formatIstDateTime, isValidDateString } from "../time";

type Props = { client: Client; user: SalesMeApiResponse; m: Messages };
type Row = SalesJoinersListApiResponse["items"][number];
const agentId = (row: Row) => row.agentId;

export default function JoinersScreen(props: Props) {
  const { m, user } = props;
  const [params, setParams] = useSearchParams();
  const ownerId = params.get("ownerId") || undefined;
  const from = params.get("fromDate");
  const to = params.get("toDate");
  const fromDate = isValidDateString(from) ? from : undefined;
  const toDate = isValidDateString(to) ? to : undefined;
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [revision, setRevision] = useState(0);
  const load = useCallback(
    (cursor?: string) => {
      const args = { ownerId, fromDate, toDate, cursor };
      return query
        ? props.client.joinersSearch({ ...args, query })
        : props.client.joinersList(args);
    },
    [props.client, ownerId, fromDate, toDate, query],
  );
  const filters = params.toString();
  return (
    <Stack spacing={2} data-testid="sales-joiners-screen" sx={{ overflowWrap: "anywhere" }}>
      <Typography component="h1" variant="h1">
        {m.nav.joiners}
      </Typography>
      {!user.permissions.includes("sales.joiners.read") ? (
        <NoPermissionState testId="sales-joiners-no-permission" m={m} />
      ) : (
        <>
          <Filters
            key={filters}
            {...props}
            owner={ownerId ?? ""}
            from={fromDate ?? ""}
            to={toDate ?? ""}
            apply={setParams}
          />
          <Card
            component="form"
            autoComplete="off"
            data-testid="sales-joiners-search-form"
            sx={{ p: 2 }}
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(input.trim());
              setRevision((n) => n + 1);
            }}
          >
            <Stack spacing={1.5}>
              <Typography component="h2" variant="h2">
                {m.joiners.search}
              </Typography>
              <TextField
                data-testid="sales-joiners-search-field"
                label={m.search}
                helperText={m.joiners.hint}
                autoComplete="off"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                inputProps={{
                  "data-testid": "sales-joiners-search-input",
                  maxLength: 100,
                  spellCheck: false,
                  style: { minHeight: 28 },
                }}
              />
              <Stack direction="row" flexWrap="wrap" gap={1}>
                <Button
                  testId="sales-joiners-search-submit"
                  type="submit"
                  variant="contained"
                  disabled={!input.trim()}
                  sx={{ minHeight: 44 }}
                >
                  {m.search}
                </Button>
                {query && (
                  <Button
                    testId="sales-joiners-search-clear"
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
                <Typography role="status" data-testid="sales-joiners-search-active">
                  {m.leads.searchActive}
                </Typography>
              )}
            </Stack>
          </Card>
          <CursorList
            key={JSON.stringify([filters, revision])}
            m={m}
            prefix="sales-joiners"
            empty={m.joiners.empty}
            load={load}
            rowId={agentId}
          >
            {(items) => <JoinerTable items={items} m={m} />}
          </CursorList>
        </>
      )}
    </Stack>
  );
}

function Filters({
  client,
  user,
  m,
  owner,
  from,
  to,
  apply,
}: Props & { owner: string; from: string; to: string; apply: (params: URLSearchParams) => void }) {
  const [ownerId, setOwner] = useState(owner);
  const [fromDate, setFrom] = useState(from);
  const [toDate, setTo] = useState(to);
  const invalid = Boolean(fromDate && toDate && fromDate > toDate);
  return (
    <Card
      component="form"
      autoComplete="off"
      data-testid="sales-joiners-filters"
      sx={{ p: 2 }}
      onSubmit={(e) => {
        e.preventDefault();
        if (invalid) return;
        const params = new URLSearchParams();
        if (ownerId) params.set("ownerId", ownerId);
        if (fromDate) params.set("fromDate", fromDate);
        if (toDate) params.set("toDate", toDate);
        apply(params);
      }}
    >
      <Stack spacing={2}>
        <Typography component="h2" variant="h2">
          {m.joiners.filters}
        </Typography>
        {user.permissions.includes("sales.team.read") && (
          <EmployeePicker
            filter
            client={client}
            m={m}
            value={ownerId}
            onChange={setOwner}
            testIdPrefix="sales-joiners-owner"
          />
        )}
        <Stack direction={{ xs: "column", sm: "row" }} gap={2} flexWrap="wrap">
          <TextField
            data-testid="sales-joiners-from-date-field"
            type="date"
            label={m.joiners.from}
            InputLabelProps={{ shrink: true }}
            value={fromDate}
            onChange={(e) => setFrom(e.target.value)}
            inputProps={{ "data-testid": "sales-joiners-from-date", style: { minHeight: 28 } }}
          />
          <TextField
            data-testid="sales-joiners-to-date-field"
            type="date"
            label={m.joiners.to}
            InputLabelProps={{ shrink: true }}
            value={toDate}
            onChange={(e) => setTo(e.target.value)}
            inputProps={{ "data-testid": "sales-joiners-to-date", style: { minHeight: 28 } }}
            error={invalid}
            helperText={invalid ? m.joiners.invalidDates : undefined}
          />
          <Button
            type="submit"
            testId="sales-joiners-apply-filters"
            variant="contained"
            sx={{ minHeight: 44 }}
          >
            {m.leads.applyFilters}
          </Button>
          <Button
            type="button"
            testId="sales-joiners-clear-filters"
            onClick={() => {
              setOwner("");
              setFrom("");
              setTo("");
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

function JoinerTable({ items, m }: { items: Row[]; m: Messages }) {
  const labels = [
    m.leads.customer,
    m.leads.shop,
    m.joiners.code,
    m.joiners.mobile,
    m.leads.owner,
    m.joiners.approved,
    m.status,
    m.joiners.lastVisit,
  ];
  return (
    <Card>
      <Table
        size="small"
        aria-label={m.nav.joiners}
        data-testid="sales-joiners-table"
        sx={{
          tableLayout: "fixed",
          display: { xs: "block", md: "table" },
          "& th, & td": { px: 1.5 },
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
                to={`/joiners/${row.agentId}`}
                data-testid={`sales-joiner-link-${row.agentId}`}
                sx={{ display: "inline-flex", minHeight: 44, minWidth: 44, alignItems: "center" }}
              >
                {row.customerName}
              </MuiLink>,
              row.shopName,
              row.agentCode ?? "—",
              row.rmnMasked,
              `${row.ownerName} (${row.ownerEmployeeCode})`,
              formatIstDate(row.approvedAt),
              row.agentStatus === "active" ? m.active : m.joiners.blocked,
              row.lastVisitAt ? formatIstDateTime(row.lastVisitAt) : m.joiners.never,
            ];
            return (
              <TableRow
                key={row.agentId}
                data-testid={`sales-joiner-row-${row.agentId}`}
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
