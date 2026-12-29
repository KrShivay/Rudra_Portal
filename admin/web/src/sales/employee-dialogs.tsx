import { useMemo, useState } from "react";
import { MenuItem, TextField } from "@mui/material";
import { Alert, Typography } from "@rd/ui";
import {
  useGetAdminRolesV1RolesQuery,
  type CreateAdminEmployeeApiArg,
  type GetAdminEmployeeApiResponse,
  type UpdateAdminEmployeeApiArg,
} from "../api/generated-api";
import { salesApi } from "./api";
import {
  EmployeePicker,
  missing,
  reasonError,
  ReasonInput,
  SalesDialog,
  TextInput,
  useSalesMessages,
  zones,
  type Field,
  type PickedEmployee,
} from "./common";
import { useEmployee } from "./lookup";

export type Employee = GetAdminEmployeeApiResponse;
export type Access = { roles: boolean; hierarchy: boolean };

const textFields = [
  "employeeCode",
  "fullName",
  "mobile",
  "alternateMobile",
  "email",
  "levelId",
  "roleId",
  "zone",
  "state",
  "dateOfJoining",
  "workAddress",
  "workCity",
  "workPincode",
  "district",
  "territory",
] as const;
type Name = (typeof textFields)[number];
type Values = Record<Name, string> & { managerId: string };

const optional = new Set<Name | "managerId">([
  "alternateMobile",
  "zone",
  "state",
  "district",
  "territory",
  "managerId",
]);

function valuesOf(employee?: Employee): Values {
  return {
    ...(Object.fromEntries(textFields.map((name) => [name, employee?.[name] ?? ""])) as Record<
      Name,
      string
    >),
    managerId: employee?.managerId ?? "",
  };
}

export function EmployeeFormDialog({
  employee,
  access,
  close,
  reload,
}: {
  employee?: Employee;
  access: Access;
  close: () => void;
  reload?: () => Promise<Employee | undefined>;
}) {
  const m = useSalesMessages();
  // The record as it was loaded. Only what differs from it is sent, so a reload after a conflict
  // cannot put old values back over another person's change.
  const [base, setBase] = useState(() => ({
    values: valuesOf(employee),
    version: employee?.version ?? 0,
  }));
  const [values, setValues] = useState(base.values);
  const [reason, setReason] = useState("");
  const [picked, setPicked] = useState<PickedEmployee | null>();
  const [create] = salesApi.useCreateAdminEmployeeMutation();
  const [update] = salesApi.useUpdateAdminEmployeeMutation();
  const levels = salesApi.useListHierarchyLevelsQuery(undefined, { skip: !access.hierarchy });
  const roles = useGetAdminRolesV1RolesQuery({ portal: "sales" }, { skip: !access.roles });
  const current = useEmployee(values.managerId, access.hierarchy);

  const activeLevels = (levels.data?.items ?? []).filter((level) => level.status === "active");
  const level = levels.data?.items.find((item) => item.id === values.levelId);
  const top = Boolean(level) && level!.rank === Math.min(...activeLevels.map((item) => item.rank));
  const set = (name: keyof Values) => (value: string) =>
    setValues((now) => ({ ...now, [name]: value }));
  // Stands in until the name is known. It must keep one identity, or typing in the picker resets.
  const unnamed = useMemo<PickedEmployee | null>(
    () =>
      values.managerId
        ? { id: values.managerId, employeeCode: values.managerId, fullName: "" }
        : null,
    [values.managerId],
  );
  const manager =
    picked !== undefined && (picked?.id ?? "") === values.managerId
      ? picked
      : (current.picked ?? unnamed);

  function body() {
    const entries = Object.entries(values)
      .filter(([name, value]) => !employee || value !== base.values[name as keyof Values])
      .map(([name, value]) => [
        name,
        value.trim() || (optional.has(name as Name) ? null : value.trim()),
      ]);
    return { ...Object.fromEntries(entries), reason: reason.trim() };
  }

  async function save() {
    if (!employee) return create({ body: body() as CreateAdminEmployeeApiArg["body"] }).unwrap();
    return update({
      id: employee.id,
      body: { ...body(), expectedVersion: base.version } as UpdateAdminEmployeeApiArg["body"],
    }).unwrap();
  }

  async function refresh() {
    const fresh = await reload?.();
    if (!fresh) return;
    const next = valuesOf(fresh);
    setValues(
      (now) =>
        Object.fromEntries(
          Object.entries(now).map(([name, value]) => [
            name,
            value === base.values[name as keyof Values] ? next[name as keyof Values] : value,
          ]),
        ) as Values,
    );
    setBase({ values: next, version: fresh.version });
  }

  function check() {
    return {
      ...missing(values, [
        ...textFields.filter((name) => !optional.has(name)),
        ...(level && !top ? ["managerId"] : []),
        ...(level?.requiresZone ? ["zone"] : []),
        ...(level?.requiresState ? ["state"] : []),
      ]),
      ...reasonError(reason),
    };
  }

  const testId = "admin-employee-dialog";
  const text = (
    field: Field,
    name: Name,
    label: string,
    extra: Partial<Parameters<typeof TextInput>[0]> = {},
  ) => (
    <TextInput
      testId={`admin-employee-${name}`}
      field={field(name)}
      label={label}
      value={values[name]}
      onChange={set(name)}
      {...extra}
    />
  );
  const select = (
    field: Field,
    name: "levelId" | "roleId" | "zone",
    label: string,
    options: { value: string; label: string }[],
    extra: { required?: boolean; disabled?: boolean } = {},
  ) => (
    <TextField
      {...field(name)}
      {...extra}
      select
      label={label}
      value={options.some((option) => option.value === values[name]) ? values[name] : ""}
      onChange={(event) => set(name)(event.target.value)}
      data-testid={`admin-employee-${name}-field`}
      SelectProps={{
        SelectDisplayProps: { "data-testid": `admin-employee-${name}` } as object,
      }}
    >
      {name === "zone" && (
        <MenuItem value="" data-testid="admin-employee-zone-none">
          {m.none}
        </MenuItem>
      )}
      {options.map((option) => (
        <MenuItem
          key={option.value}
          value={option.value}
          data-testid={`admin-employee-${name}-option-${option.value}`}
        >
          {option.label}
        </MenuItem>
      ))}
    </TextField>
  );

  return (
    <SalesDialog
      testId={testId}
      title={employee ? m.editEmployee : m.addEmployee}
      twoColumns
      shown={[...textFields, "managerId", "reason"]}
      close={close}
      check={check}
      save={save}
      reload={reload && refresh}
    >
      {(field) => (
        <>
          {!access.roles && (
            <Alert severity="info" data-testid={`${testId}-no-roles`} sx={{ gridColumn: "1 / -1" }}>
              {m.rolesUnavailable}
            </Alert>
          )}
          {!access.hierarchy && (
            <Alert
              severity="info"
              data-testid={`${testId}-no-levels`}
              sx={{ gridColumn: "1 / -1" }}
            >
              {m.levelsUnavailable}
            </Alert>
          )}
          {text(field, "employeeCode", m.code, {
            required: true,
            maxLength: 64,
            readOnly: Boolean(employee),
            hint: employee ? m.codeFixed : undefined,
          })}
          {text(field, "fullName", m.name, { required: true, maxLength: 120 })}
          {text(field, "mobile", m.mobile, { required: true, maxLength: 10, type: "tel" })}
          {text(field, "alternateMobile", m.alternateMobile, { maxLength: 10, type: "tel" })}
          {text(field, "email", m.email, { required: true, maxLength: 254, type: "email" })}
          {select(
            field,
            "levelId",
            m.level,
            activeLevels.map((item) => ({ value: item.id, label: item.label })),
            { required: true, disabled: !access.hierarchy },
          )}
          {select(
            field,
            "roleId",
            m.role,
            (roles.data?.roles ?? [])
              .filter((role) => role.status === "active" || role.id === values.roleId)
              .map((role) => ({ value: role.id, label: role.name })),
            { required: true, disabled: !access.roles },
          )}
          {top && !values.managerId ? (
            <Typography data-testid="admin-employee-no-manager">{m.noManagerAtTop}</Typography>
          ) : (
            <EmployeePicker
              testId="admin-employee-manager"
              label={m.manager}
              value={manager}
              exclude={employee?.id}
              field={field("managerId")}
              onChange={(next) => {
                setPicked(next);
                set("managerId")(next?.id ?? "");
              }}
            />
          )}
          {select(
            field,
            "zone",
            m.zone,
            zones.map((zone) => ({ value: zone, label: m[zone] })),
            { required: level?.requiresZone },
          )}
          {text(field, "state", m.state, { required: level?.requiresState, maxLength: 80 })}
          {text(field, "dateOfJoining", m.dateOfJoining, { required: true, type: "date" })}
          {text(field, "workAddress", m.workAddress, { required: true, maxLength: 300 })}
          {text(field, "workCity", m.workCity, { required: true, maxLength: 80 })}
          {text(field, "workPincode", m.workPincode, { required: true, maxLength: 6 })}
          {text(field, "district", m.district, { maxLength: 80 })}
          {text(field, "territory", m.territory, { maxLength: 80 })}
          <ReasonInput
            testId="admin-employee-reason"
            field={field}
            value={reason}
            onChange={setReason}
          />
        </>
      )}
    </SalesDialog>
  );
}

/** Loads the employee so a dialog can act on the version the person is looking at. */
function useVersioned(id: string) {
  const query = salesApi.useGetAdminEmployeeQuery({ id }, { refetchOnMountOrArgChange: true });
  const [version, setVersion] = useState<number>();
  if (version === undefined && query.currentData && !query.isFetching)
    setVersion(query.currentData.version);
  return {
    employee: query.currentData,
    version,
    reload: async () => {
      const fresh = (await query.refetch()).data;
      if (fresh) setVersion(fresh.version);
    },
  };
}

export function MoveDialog({
  id,
  target,
  canReadHierarchy,
  close,
}: {
  id: string;
  target?: PickedEmployee;
  canReadHierarchy: boolean;
  close: () => void;
}) {
  const m = useSalesMessages();
  const { employee, version, reload } = useVersioned(id);
  const [manager, setManager] = useState<PickedEmployee | null>(target ?? null);
  const [reason, setReason] = useState("");
  const [move] = salesApi.useMoveAdminEmployeeMutation();
  const current = useEmployee(employee?.managerId, canReadHierarchy);

  return (
    <SalesDialog
      testId="admin-employee-move-dialog"
      title={employee ? `${m.move}: ${employee.fullName}` : m.move}
      label={m.confirm}
      shown={["managerId", "reason"]}
      close={close}
      check={() => ({
        ...missing({ managerId: manager?.id }, ["managerId"]),
        ...reasonError(reason),
        ...(version === undefined && { status: "FIELD_INVALID" }),
      })}
      save={() =>
        move({
          id,
          body: { managerId: manager!.id, expectedVersion: version!, reason: reason.trim() },
        }).unwrap()
      }
      reload={reload}
    >
      {(field) => (
        <>
          {employee && <Typography>{m.moveBody(employee.fullName)}</Typography>}
          {employee?.managerId && (
            <Typography data-testid="admin-employee-move-current">
              {`${m.manager}: ${current.label}`}
            </Typography>
          )}
          <EmployeePicker
            testId="admin-employee-move-manager"
            label={m.newManager}
            value={manager}
            exclude={id}
            field={field("managerId")}
            onChange={setManager}
          />
          <ReasonInput
            testId="admin-employee-move-reason"
            field={field}
            value={reason}
            onChange={setReason}
          />
        </>
      )}
    </SalesDialog>
  );
}

export function DeactivateDialog({ id, close }: { id: string; close: () => void }) {
  const m = useSalesMessages();
  const { employee, version, reload } = useVersioned(id);
  const [date, setDate] = useState("");
  const [owner, setOwner] = useState<PickedEmployee | null>(null);
  const [reason, setReason] = useState("");
  const [deactivate] = salesApi.useDeactivateAdminEmployeeMutation();

  return (
    <SalesDialog
      testId="admin-employee-deactivate-dialog"
      title={employee ? `${m.deactivate}: ${employee.fullName}` : m.deactivate}
      label={m.deactivate}
      destructive
      shown={["lastWorkingDate", "newOwnerId", "reason"]}
      close={close}
      check={() => ({
        ...missing({ lastWorkingDate: date, newOwnerId: owner?.id }, [
          "lastWorkingDate",
          "newOwnerId",
        ]),
        ...reasonError(reason),
        ...(version === undefined && { status: "FIELD_INVALID" }),
      })}
      save={() =>
        deactivate({
          id,
          body: {
            lastWorkingDate: date,
            newOwnerId: owner!.id,
            expectedVersion: version!,
            reason: reason.trim(),
          },
        }).unwrap()
      }
      reload={reload}
    >
      {(field) => (
        <>
          {employee && employee.managerId === null && (
            <Alert severity="warning" data-testid="admin-employee-deactivate-top">
              {m.topSuccession(employee.fullName)}
            </Alert>
          )}
          <Typography>{m.deactivateBody}</Typography>
          <TextInput
            testId="admin-employee-deactivate-date"
            field={field("lastWorkingDate")}
            label={m.lastWorkingDate}
            type="date"
            required
            value={date}
            onChange={setDate}
          />
          <EmployeePicker
            testId="admin-employee-deactivate-owner"
            label={m.newOwner}
            value={owner}
            exclude={id}
            field={field("newOwnerId")}
            onChange={setOwner}
          />
          <ReasonInput
            testId="admin-employee-deactivate-reason"
            field={field}
            value={reason}
            onChange={setReason}
          />
        </>
      )}
    </SalesDialog>
  );
}

export function ReactivateDialog({ id, close }: { id: string; close: () => void }) {
  const m = useSalesMessages();
  const { employee, version, reload } = useVersioned(id);
  const [reason, setReason] = useState("");
  const [reactivate] = salesApi.useReactivateAdminEmployeeMutation();

  return (
    <SalesDialog
      testId="admin-employee-reactivate-dialog"
      title={employee ? `${m.reactivate}: ${employee.fullName}` : m.reactivate}
      label={m.confirm}
      shown={["reason"]}
      close={close}
      check={() => ({
        ...reasonError(reason),
        ...(version === undefined && { status: "FIELD_INVALID" }),
      })}
      save={() =>
        reactivate({ id, body: { expectedVersion: version!, reason: reason.trim() } }).unwrap()
      }
      reload={reload}
    >
      {(field) => (
        <>
          {employee && <Typography>{m.reactivateBody(employee.fullName)}</Typography>}
          <ReasonInput
            testId="admin-employee-reactivate-reason"
            field={field}
            value={reason}
            onChange={setReason}
          />
        </>
      )}
    </SalesDialog>
  );
}
