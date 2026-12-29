import { useCallback, useState } from "react";
import { Link as MuiLink, Stack, Typography } from "@mui/material";
import { Link, useSearchParams } from "react-router-dom";
import type { Client } from "../api";
import type { SalesDsrListApiResponse, SalesMeApiResponse } from "../api/generated-api";
import { CursorList } from "../components/CursorList";
import { RangeForm, rangeFrom, TotalsTable, type Range } from "../components/DsrParts";
import { EmployeePicker } from "../components/EmployeePicker";
import { NoPermissionState } from "../components/States";
import type { Messages } from "../messages";

type Props = { client: Client; user: SalesMeApiResponse; m: Messages };
type Row = SalesDsrListApiResponse["items"][number];
const id = (row: Row) => row.employeeId;

export default function DsrScreen(props: Props) {
  const { m, user } = props;
  return (
    <Stack spacing={2} data-testid="sales-dsr-screen" sx={{ overflowWrap: "anywhere" }}>
      <Typography component="h1" variant="h1">
        {m.dsr.title}
      </Typography>
      {user.permissions.includes("sales.dsr.read") ? (
        <Report {...props} />
      ) : (
        <NoPermissionState testId="sales-dsr-no-permission" m={m} />
      )}
    </Stack>
  );
}

function Report({ client, user, m }: Props) {
  const [params, setParams] = useSearchParams();
  const { fromDate, toDate } = rangeFrom(params);
  const employeeId = params.get("employeeId") || undefined;
  const key = JSON.stringify([fromDate, toDate, employeeId]);
  const load = useCallback(
    (cursor?: string) => client.dsrList({ fromDate, toDate, employeeId, cursor }),
    [client, fromDate, toDate, employeeId],
  );
  return (
    <>
      <Filters
        key={key}
        client={client}
        user={user}
        m={m}
        range={{ fromDate, toDate }}
        employeeId={employeeId ?? ""}
        apply={(next) => setParams(new URLSearchParams(next))}
      />
      <CursorList
        key={key + "-list"}
        m={m}
        prefix="sales-dsr"
        empty={m.dsr.empty}
        load={load}
        rowId={id}
      >
        {(items) => (
          <TotalsTable
            testId="sales-dsr-table"
            label={m.dsr.title}
            firstLabel={m.dsr.employee}
            oneDay={fromDate === toDate}
            m={m}
            rows={items.map((row) => ({
              id: row.employeeId,
              totals: row.totals,
              first: (
                <MuiLink
                  component={Link}
                  to={`/activity/${row.employeeId}?${new URLSearchParams({ fromDate, toDate })}`}
                  data-testid={`sales-dsr-link-${row.employeeId}`}
                  sx={{ display: "inline-flex", minHeight: 44, alignItems: "center" }}
                >
                  {row.name} ({row.employeeCode})
                  {row.status === "inactive" ? ` · ${m.inactive}` : ""}
                </MuiLink>
              ),
            }))}
          />
        )}
      </CursorList>
      <Typography variant="caption" color="text.secondary">
        {m.dsr.paymentNote}
      </Typography>
    </>
  );
}

function Filters({
  client,
  user,
  m,
  range,
  employeeId,
  apply,
}: Props & { range: Range; employeeId: string; apply: (next: Record<string, string>) => void }) {
  const [person, setPerson] = useState(employeeId);
  return (
    <RangeForm
      range={range}
      m={m}
      onApply={(next) => apply({ ...next, ...(person && { employeeId: person }) })}
    >
      {user.permissions.includes("sales.team.read") && (
        <EmployeePicker
          filter
          client={client}
          m={m}
          value={person}
          onChange={setPerson}
          testIdPrefix="sales-dsr-employee"
        />
      )}
    </RangeForm>
  );
}
