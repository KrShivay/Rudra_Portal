import { useState } from "react";
import {
  Button,
  formatDateTime,
  KeyValueList,
  PageHeader,
  PaginationBar,
  Panel,
  Stack,
  StatusBadge,
  Typography,
} from "@rd/ui";
import { useNavigate, useParams } from "react-router-dom";
import {
  useGetAdminRolesV1RolesQuery,
  useGetAdminUsersV1Query,
  type GetAdminAuthV1MeApiResponse as Profile,
  type ListAdminEmployeeHistoryApiResponse,
} from "../api/generated-api";
import { QueryError } from "../forms";
import { can } from "../roles/access";
import { employeesPath } from "./access";
import { salesApi } from "./api";
import { useSalesMessages, zones } from "./common";
import {
  DeactivateDialog,
  EmployeeFormDialog,
  MoveDialog,
  ReactivateDialog,
} from "./employee-dialogs";
import { useEmployee } from "./lookup";

type Entry = ListAdminEmployeeHistoryApiResponse["items"][number];

export default function EmployeeDetailPage({ profile }: { profile: Profile }) {
  const m = useSalesMessages();
  const navigate = useNavigate();
  const id = useParams().id!;
  const access = {
    roles: can(profile, "admin.roles.manage"),
    hierarchy: can(profile, "admin.hierarchy.read"),
  };
  const query = salesApi.useGetAdminEmployeeQuery({ id }, { refetchOnMountOrArgChange: true });
  const levels = salesApi.useListHierarchyLevelsQuery(undefined, { skip: !access.hierarchy });
  const roles = useGetAdminRolesV1RolesQuery({ portal: "sales" }, { skip: !access.roles });
  const manager = useEmployee(query.currentData?.managerId, access.hierarchy);
  const [action, setAction] = useState<"edit" | "move" | "deactivate" | "reactivate">();
  const employee = query.currentData;
  const close = () => setAction(undefined);
  const levelName = (value: string) =>
    levels.data?.items.find((level) => level.id === value)?.label ?? value;
  const roleName = (value: string) =>
    roles.data?.roles.find((role) => role.id === value)?.name ?? value;

  const back = (
    <Button testId="admin-employee-back" variant="outlined" onClick={() => navigate(employeesPath)}>
      {m.back}
    </Button>
  );

  if (!employee)
    return (
      <Stack spacing={2} data-testid="admin-employee-detail" alignItems="flex-start">
        {back}
        {query.isError ? (
          <QueryError
            error={query.error}
            retry={query.refetch}
            testId="admin-employee-load-error"
          />
        ) : (
          <Typography role="status" data-testid="admin-employee-loading">
            {m.loading}
          </Typography>
        )}
      </Stack>
    );

  const active = employee.status === "active";
  const rows: [string, string | null | undefined][] = [
    [m.code, employee.employeeCode],
    [m.mobile, employee.mobile ?? employee.mobileMasked],
    [m.alternateMobile, employee.alternateMobile],
    [m.email, employee.email],
    [m.level, levelName(employee.levelId)],
    [m.role, roleName(employee.roleId)],
    [m.manager, employee.managerId ? manager.label : m.topPosition],
    [m.zone, employee.zone && m[employee.zone]],
    [m.state, employee.state],
    [m.dateOfJoining, employee.dateOfJoining],
    [m.workAddress, employee.workAddress],
    [m.workCity, employee.workCity],
    [m.workPincode, employee.workPincode],
    [m.district, employee.district],
    [m.territory, employee.territory],
    [m.lastWorkingDate, employee.lastWorkingDate],
    [m.deactivationReason, employee.deactivationReason],
    [m.lastSignIn, employee.lastSignInAt ? formatDateTime(employee.lastSignInAt) : m.never],
    [m.version, String(employee.version)],
  ];

  return (
    <Stack spacing={2} data-testid="admin-employee-detail">
      <Stack direction="row">{back}</Stack>
      <PageHeader
        title={employee.fullName}
        status={
          <StatusBadge
            status={active ? "success" : "neutral"}
            label={active ? m.active : m.inactive}
          />
        }
        actions={
          can(profile, "admin.employees.manage") && (
            <Stack direction="row" flexWrap="wrap" gap={1}>
              <Button
                variant="outlined"
                testId="admin-employee-edit"
                onClick={() => setAction("edit")}
              >
                {m.edit}
              </Button>
              {active ? (
                <>
                  <Button
                    variant="outlined"
                    testId="admin-employee-move"
                    onClick={() => setAction("move")}
                  >
                    {m.move}
                  </Button>
                  <Button
                    variant="outlined"
                    color="error"
                    testId="admin-employee-deactivate"
                    onClick={() => setAction("deactivate")}
                  >
                    {m.deactivate}
                  </Button>
                </>
              ) : (
                <Button
                  variant="outlined"
                  testId="admin-employee-reactivate"
                  onClick={() => setAction("reactivate")}
                >
                  {m.reactivate}
                </Button>
              )}
            </Stack>
          )
        }
      />
      <Panel title={m.details} testId="admin-employee-fields">
        <KeyValueList
          layout="grid"
          columns={2}
          rows={rows.map(([label, value]) => ({ label, value: value || m.none }))}
        />
      </Panel>
      <History
        id={id}
        users={can(profile, "admin.users.read")}
        hierarchy={access.hierarchy}
        levelName={levelName}
        roleName={roleName}
      />
      {action === "edit" && (
        <EmployeeFormDialog
          employee={employee}
          access={access}
          close={close}
          reload={async () => (await query.refetch()).data}
        />
      )}
      {action === "move" && (
        <MoveDialog id={id} canReadHierarchy={access.hierarchy} close={close} />
      )}
      {action === "deactivate" && <DeactivateDialog id={id} close={close} />}
      {action === "reactivate" && <ReactivateDialog id={id} close={close} />}
    </Stack>
  );
}

type Names = {
  hierarchy: boolean;
  levelName: (id: string) => string;
  roleName: (id: string) => string;
};

function History({ id, users, ...names }: Names & { id: string; users: boolean }) {
  const m = useSalesMessages();
  const [cursors, setCursors] = useState<string[]>([]);
  const history = salesApi.useListAdminEmployeeHistoryQuery(
    { id, cursor: cursors.at(-1), limit: 10 },
    { refetchOnMountOrArgChange: true },
  );
  const staff = useGetAdminUsersV1Query(undefined, { skip: !users });
  const kinds: Record<string, string> = {
    create: m.created,
    update: m.updated,
    move: m.moved,
    deactivate: m.deactivated,
    reactivate: m.reactivated,
    tail_mapping_add: m.tailAdded,
    tail_mapping_remove: m.tailRemoved,
  };
  const items = history.currentData?.items ?? [];

  return (
    <Panel title={m.history} testId="admin-employee-history">
      <Stack spacing={2}>
        {history.isError ? (
          <QueryError
            error={history.error}
            retry={history.refetch}
            testId="admin-employee-history-error"
          />
        ) : !history.currentData ? (
          <Typography role="status" data-testid="admin-employee-history-loading">
            {m.loading}
          </Typography>
        ) : items.length === 0 ? (
          <Typography data-testid="admin-employee-history-empty">{m.noHistory}</Typography>
        ) : (
          items.map((entry) => {
            const actor = staff.data?.find((user) => user.id === entry.actorId)?.name;
            return (
              <Stack key={entry.id} data-testid={`admin-employee-history-row-${entry.id}`}>
                <Typography variant="body2" fontWeight={600}>
                  {kinds[entry.kind] ?? entry.kind} · {formatDateTime(entry.createdAt)}
                </Typography>
                <Changes changes={entry.changes} {...names} />
                <Typography variant="caption" color="text.secondary">
                  {[actor && m.changedBy(actor), entry.reason].filter(Boolean).join(" · ")}
                </Typography>
              </Stack>
            );
          })
        )}
        <PaginationBar
          testId="admin-employee-history-pagination"
          label={m.olderNewer}
          page={cursors.length}
          rowsPerPage={10}
          rangeLabel={m.page(cursors.length + 1)}
          hasPrevious={cursors.length > 0}
          hasNext={Boolean(history.currentData?.nextCursor)}
          onPageChange={(page) =>
            setCursors(
              page > cursors.length
                ? [...cursors, history.currentData!.nextCursor!]
                : cursors.slice(0, page),
            )
          }
        />
      </Stack>
    </Panel>
  );
}

function Changes({ changes, ...names }: Names & { changes: Entry["changes"] }) {
  const m = useSalesMessages();
  const labels: Record<string, string> = {
    employeeCode: m.code,
    fullName: m.name,
    mobile: m.mobile,
    alternateMobile: m.alternateMobile,
    email: m.email,
    levelId: m.level,
    roleId: m.role,
    managerId: m.manager,
    zone: m.zone,
    state: m.state,
    dateOfJoining: m.dateOfJoining,
    workAddress: m.workAddress,
    workCity: m.workCity,
    workPincode: m.workPincode,
    district: m.district,
    territory: m.territory,
    status: m.status,
    lastWorkingDate: m.lastWorkingDate,
    deactivationReason: m.deactivationReason,
    newOwnerId: m.newOwner,
    targetEmployeeId: m.tailTarget,
    movedReportsCount: m.movedReports,
    source: m.historySource,
  };
  return (
    <>
      {Object.entries(changes)
        .filter(([name]) => name !== "tailMappingId")
        .map(([name, change]) => {
          const pair =
            change && typeof change === "object"
              ? (change as { old: unknown; new: unknown })
              : null;
          return (
            <Typography key={name} variant="body2" sx={{ overflowWrap: "anywhere" }}>
              {labels[name] ?? name}:{" "}
              {pair && (
                <>
                  <Value name={name} value={pair.old} {...names} /> →{" "}
                </>
              )}
              <Value name={name} value={pair ? pair.new : change} {...names} />
            </Typography>
          );
        })}
    </>
  );
}

const employeeFields = new Set(["managerId", "newOwnerId", "targetEmployeeId"]);

function Value({
  name,
  value,
  hierarchy,
  levelName,
  roleName,
}: Names & { name: string; value: unknown }) {
  const m = useSalesMessages();
  const person = useEmployee(
    employeeFields.has(name) && typeof value === "string" ? value : undefined,
    hierarchy,
  );
  if (value === null || value === undefined || value === "") return <>{m.none}</>;
  const text = String(value);
  if (employeeFields.has(name)) return <>{person.label}</>;
  if (name === "levelId") return <>{levelName(text)}</>;
  if (name === "roleId") return <>{roleName(text)}</>;
  if (name === "source" && text === "import") return <>{m.historyImport}</>;
  if (name === "zone") {
    const zone = zones.find((item) => item === text);
    return <>{zone ? m[zone] : text}</>;
  }
  if (name === "status") return <>{text === "active" ? m.active : m.inactive}</>;
  return <>{text}</>;
}
