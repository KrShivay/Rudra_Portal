import { useState } from "react";
import { MenuItem, TableCell, TableRow, TextField } from "@mui/material";
import { Button, PageHeader, Stack, StatusBadge, Typography } from "@rd/ui";
import {
  api,
  useGetV1UsersQuery,
  type GetV1MeApiResponse as Profile,
  type GetV1UsersApiResponse,
} from "./api/generated-api";
import { CopyableId, LocalAdminTable } from "./AdminTable";
import { peopleFieldProps, peopleIdFont } from "./agents";
import { ActionDialog, field, TemporaryPassword, TemporaryPasswordExpiry } from "./forms";
import { messages as m } from "./messages";
import { useAdminDispatch } from "./store";

type User = GetV1UsersApiResponse[number];
type Action = { kind: "create" } | { kind: "edit" | "toggle"; user: User };
const roles: Profile["role"][] = [
  "admin",
  "manager",
  "officer",
  "support",
  "kyc_officer",
  "kyc_manager",
];

export function Users({ profile }: { profile: Profile }) {
  const query = useGetV1UsersQuery();
  const dispatch = useAdminDispatch();
  const [action, setAction] = useState<Action>();
  const [password, setPassword] = useState<string>();
  const close = () => setAction(undefined);
  const target = action && "user" in action ? action.user : undefined;
  const toggleLabel = target?.disabledAt ? m.enable : m.disable;

  async function save(data: FormData) {
    if (!action) return;
    if (action.kind === "toggle") {
      await dispatch(
        api.endpoints.patchV1UsersById.initiate(
          {
            id: action.user.id,
            body: { disabled: !action.user.disabledAt },
          },
          { track: false },
        ),
      ).unwrap();
    } else {
      const name = field(data, "name").trim();
      const role = roles.find((value) => value === field(data, "role"));
      if (action.kind === "create" && role) {
        const result = await dispatch(
          api.endpoints.postV1Users.initiate(
            {
              body: { email: field(data, "email").trim(), name, role },
            },
            { track: false },
          ),
        ).unwrap();
        setPassword(result.temporaryPassword);
      } else if (action.kind === "edit") {
        await dispatch(
          api.endpoints.patchV1UsersById.initiate(
            {
              id: action.user.id,
              body: { name, ...(role && { role }) },
            },
            { track: false },
          ),
        ).unwrap();
      }
    }
    close();
    void query.refetch();
  }

  return (
    <Stack spacing={2}>
      <PageHeader
        title={m.users}
        actions={
          <Button variant="contained" onClick={() => setAction({ kind: "create" })}>
            {m.createUser}
          </Button>
        }
      />
      <LocalAdminTable
        title={m.users}
        columns={[m.name, m.role, "User ID", m.status, m.actions]}
        rows={query.data}
        query={query}
        loading={query.isLoading}
        empty={query.data && m.noUsers}
        statuses={[
          { value: "enabled", label: m.enabled },
          { value: "disabled", label: m.disabled },
        ]}
        getStatus={(user) => (user.disabledAt ? "disabled" : "enabled")}
        getSearchText={(user) => [user.name, user.email, m.roles[user.role], user.id].join(" ")}
        renderRow={(user) => (
          <TableRow key={user.id} hover>
            <TableCell component="th" scope="row" sx={{ minWidth: 155, overflowWrap: "anywhere" }}>
              <Typography fontWeight={600}>{user.name}</Typography>
              <Typography variant="body2" color="text.secondary">
                {user.email}
              </Typography>
            </TableCell>
            <TableCell>{m.roles[user.role]}</TableCell>
            <TableCell sx={{ "& .MuiTypography-root": { fontFamily: peopleIdFont } }}>
              <CopyableId value={user.id} label="user ID" />
            </TableCell>
            <TableCell>
              <Stack spacing={0.5}>
                <StatusBadge
                  status={user.disabledAt ? "neutral" : "success"}
                  label={user.disabledAt ? m.disabled : m.enabled}
                />
                {user.mustChange && <StatusBadge status="pending" label={m.mustChange} />}
                {user.temporaryExpiresAt && (
                  <Typography component="div" variant="body2" color="text.secondary">
                    {m.temporaryPasswordExpiry}
                    <TemporaryPasswordExpiry expiresAt={user.temporaryExpiresAt} />
                  </Typography>
                )}
              </Stack>
            </TableCell>
            <TableCell>
              <Stack direction="row" gap={0.5}>
                <Button size="small" onClick={() => setAction({ kind: "edit", user })}>
                  {m.edit}
                </Button>
                {user.id !== profile.id && (
                  <Button size="small" onClick={() => setAction({ kind: "toggle", user })}>
                    {user.disabledAt ? m.enable : m.disable}
                  </Button>
                )}
              </Stack>
            </TableCell>
          </TableRow>
        )}
      />
      {action && (
        <ActionDialog
          twoColumns={action.kind !== "toggle"}
          title={
            action.kind === "create"
              ? m.createUser
              : action.kind === "edit"
                ? m.editUser
                : m.confirmQuestion(toggleLabel)
          }
          close={close}
          submit={save}
          label={action.kind === "toggle" ? m.confirm : m.save}
        >
          {(fields) =>
            action.kind === "toggle" ? (
              <Typography>{action.user.email}</Typography>
            ) : (
              <>
                {action.kind === "create" && (
                  <TextField
                    {...peopleFieldProps}
                    name="email"
                    label={m.email}
                    type="email"
                    required
                    inputProps={{ maxLength: 254 }}
                    autoFocus
                    error={fields.includes("email")}
                  />
                )}
                <TextField
                  {...peopleFieldProps}
                  name="name"
                  label={m.name}
                  defaultValue={target?.name}
                  required
                  inputProps={{ maxLength: 120 }}
                  autoFocus={action.kind === "edit"}
                  error={fields.includes("name")}
                />
                {target?.id !== profile.id && (
                  <TextField
                    {...peopleFieldProps}
                    name="role"
                    label={m.role}
                    select
                    defaultValue={target?.role ?? "support"}
                  >
                    {roles.map((role) => (
                      <MenuItem key={role} value={role}>
                        {m.roles[role]}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
              </>
            )
          }
        </ActionDialog>
      )}
      {password && <TemporaryPassword password={password} close={() => setPassword(undefined)} />}
    </Stack>
  );
}
