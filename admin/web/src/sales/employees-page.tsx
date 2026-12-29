import { useEffect, useState } from "react";
import { MenuItem, TableCell, TableRow, TextField } from "@mui/material";
import {
  Button,
  DataTable,
  PageHeader,
  PaginationBar,
  Stack,
  StatusBadge,
  Typography,
} from "@rd/ui";
import { useNavigate } from "react-router-dom";
import type { GetAdminAuthV1MeApiResponse as Profile } from "../api/generated-api";
import { describeError, messages } from "../messages";
import { can } from "../roles/access";
import { employeesPath } from "./access";
import { salesApi } from "./api";
import { EmployeePicker, useSalesMessages, zones, type PickedEmployee, type Zone } from "./common";
import { EmployeeFormDialog } from "./employee-dialogs";

export default function EmployeesPage({ profile }: { profile: Profile }) {
  const m = useSalesMessages();
  const navigate = useNavigate();
  const access = {
    roles: can(profile, "admin.roles.manage"),
    hierarchy: can(profile, "admin.hierarchy.read"),
  };
  const [term, setTerm] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"" | "active" | "inactive">("");
  const [levelId, setLevelId] = useState("");
  const [zone, setZone] = useState<"" | Zone>("");
  const [manager, setManager] = useState<PickedEmployee | null>(null);
  // The cursors of the pages before this one; the first page has none.
  const [cursors, setCursors] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const filters = {
    search: search || undefined,
    status: status || undefined,
    levelId: levelId || undefined,
    zone: zone || undefined,
    managerId: manager?.id,
  };
  const list = salesApi.useListAdminEmployeesQuery(
    { ...filters, cursor: cursors.at(-1), limit: 25 },
    { refetchOnMountOrArgChange: true },
  );
  const levels = salesApi.useListHierarchyLevelsQuery(undefined, { skip: !access.hierarchy });

  useEffect(() => {
    const next = term.trim();
    if (next === search) return;
    const timer = setTimeout(() => {
      setSearch(next);
      setCursors([]);
    }, 300);
    return () => clearTimeout(timer);
  }, [term, search]);

  const filtered = <T,>(set: (value: T) => void) => {
    return (value: T) => {
      set(value);
      setCursors([]);
    };
  };
  const select = (
    name: string,
    label: string,
    value: string,
    onChange: (value: string) => void,
    options: readonly { value: string; label: string }[],
  ) => (
    <TextField
      select
      size="small"
      label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      data-testid={`admin-employees-${name}-field`}
      SelectProps={{
        displayEmpty: true,
        SelectDisplayProps: { "data-testid": `admin-employees-${name}` } as object,
      }}
      InputLabelProps={{ shrink: true }}
      sx={{ minWidth: 150, width: { xs: "100%", sm: "auto" } }}
    >
      <MenuItem value="" data-testid={`admin-employees-${name}-all`}>
        {m.all}
      </MenuItem>
      {options.map((option) => (
        <MenuItem
          key={option.value}
          value={option.value}
          data-testid={`admin-employees-${name}-option-${option.value}`}
        >
          {option.label}
        </MenuItem>
      ))}
    </TextField>
  );
  const rows = list.currentData?.items ?? [];

  return (
    <Stack spacing={2} data-testid="admin-employees">
      <PageHeader
        title={m.employees}
        actions={
          can(profile, "admin.employees.manage") && (
            <Stack direction="row" gap={1} flexWrap="wrap">
              <Button
                variant="outlined"
                testId="admin-employee-import-link"
                onClick={() => navigate(`${employeesPath}/import`)}
              >
                {m.importEmployees}
              </Button>
              <Button
                variant="contained"
                testId="admin-employee-add"
                onClick={() => setAdding(true)}
              >
                {m.addEmployee}
              </Button>
            </Stack>
          )
        }
      />
      <Stack direction="row" flexWrap="wrap" gap={1.5} alignItems="flex-start">
        <TextField
          size="small"
          type="search"
          label={m.search}
          value={term}
          autoComplete="off"
          onChange={(event) => setTerm(event.target.value)}
          helperText={m.searchHint}
          data-testid="admin-employees-search-field"
          inputProps={{ maxLength: 120, "data-testid": "admin-employees-search" }}
          sx={{ width: { xs: "100%", sm: 320 } }}
        />
        {select(
          "status",
          m.status,
          status,
          filtered((value: string) => setStatus(value as typeof status)),
          [
            { value: "active", label: m.active },
            { value: "inactive", label: m.inactive },
          ],
        )}
        {access.hierarchy &&
          select(
            "level",
            m.level,
            levelId,
            filtered(setLevelId),
            (levels.data?.items ?? []).map((level) => ({ value: level.id, label: level.label })),
          )}
        {select(
          "zone",
          m.zone,
          zone,
          filtered((value: string) => setZone(value as typeof zone)),
          zones.map((value) => ({ value, label: m[value] })),
        )}
        <Stack sx={{ width: { xs: "100%", sm: 320 } }}>
          <EmployeePicker
            testId="admin-employees-manager"
            label={m.manager}
            value={manager}
            onChange={filtered(setManager)}
          />
        </Stack>
      </Stack>
      <DataTable
        title={m.employees}
        testId="admin-employees-table"
        columns={[m.name, m.mobile, m.level, m.zone, m.status, ""]}
        loading={list.isFetching && !list.currentData}
        error={list.isError ? describeError(list.error).text : undefined}
        onRetry={() => void list.refetch()}
        retryLabel={messages.retry}
        empty={list.currentData && rows.length === 0 ? m.noEmployees : undefined}
        emptyDescription={m.noEmployeesHint}
        pagination={
          <PaginationBar
            testId="admin-employees-pagination"
            page={cursors.length}
            rowsPerPage={25}
            rangeLabel={m.page(cursors.length + 1)}
            hasPrevious={cursors.length > 0}
            hasNext={Boolean(list.currentData?.nextCursor)}
            onPageChange={(page) =>
              setCursors(
                page > cursors.length
                  ? [...cursors, list.currentData!.nextCursor!]
                  : cursors.slice(0, page),
              )
            }
          />
        }
      >
        {rows.map((employee) => (
          <TableRow key={employee.id} data-testid={`admin-employee-row-${employee.id}`}>
            <TableCell component="th" scope="row" sx={{ overflowWrap: "anywhere" }}>
              <Typography variant="body2" fontWeight={600}>
                {employee.fullName}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {employee.employeeCode} · {employee.email}
              </Typography>
            </TableCell>
            <TableCell sx={{ whiteSpace: "nowrap" }}>{employee.mobileMasked}</TableCell>
            <TableCell>{employee.levelLabel}</TableCell>
            <TableCell>
              {[employee.zone && m[employee.zone], employee.state].filter(Boolean).join(", ") ||
                m.none}
            </TableCell>
            <TableCell>
              <StatusBadge
                status={employee.status === "active" ? "success" : "neutral"}
                label={employee.status === "active" ? m.active : m.inactive}
              />
            </TableCell>
            <TableCell>
              <Button
                size="small"
                testId={`admin-employee-open-${employee.id}`}
                aria-label={`${m.open}: ${employee.fullName}`}
                onClick={() => navigate(`${employeesPath}/${employee.id}`)}
              >
                {m.open}
              </Button>
            </TableCell>
          </TableRow>
        ))}
      </DataTable>
      {adding && <EmployeeFormDialog access={access} close={() => setAdding(false)} />}
    </Stack>
  );
}
