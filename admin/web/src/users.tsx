import { useId, useState } from "react";
import { MenuItem, TableCell, TableRow, TextField } from "@mui/material";
import {
  Box,
  Button,
  CopyableId,
  DataTable,
  DetailDrawer,
  KeyValueList,
  PageHeader,
  Stack,
  StatusBadge,
  StatusFilters,
  Typography,
  monoSx,
  statusLabel,
} from "@rd/ui";
import {
  api,
  useGetAdminUsersV1Query,
  type GetAdminAuthV1MeApiResponse as Profile,
  type GetAdminUsersV1ApiResponse,
} from "./api/generated-api";
import {
  ActionDialog,
  field,
  TemporaryPasswordDelivery,
  TemporaryPasswordExpiry,
  type TemporaryPasswordDeliveryResult,
} from "./forms";
import { describeError, messages as m } from "./messages";
import { showOutcome } from "./outcome";
import { useAdminDispatch } from "./store";
import { useLocalTable } from "./table-helpers";

type User = GetAdminUsersV1ApiResponse[number];
type Action = { kind: "create" } | { kind: "edit" | "toggle" | "resetPassword"; user: User };
const roles: Profile["role"][] = [
  "admin",
  "manager",
  "officer",
  "support",
  "kyc_officer",
  "kyc_manager",
];

const userStatusOptions = [
  { value: "enabled", label: statusLabel("enabled") },
  { value: "disabled", label: statusLabel("disabled") },
] as const;

export function Users({ profile }: { profile: Profile }) {
  const searchId = useId();
  const query = useGetAdminUsersV1Query();
  const dispatch = useAdminDispatch();
  const [action, setAction] = useState<Action>();
  const [selectedId, setSelectedId] = useState<string>();
  const [deliveryState, setDeliveryState] = useState<{
    userId: string;
    delivery: TemporaryPasswordDeliveryResult;
  }>();
  const [retrying, setRetrying] = useState(false);
  const close = () => setAction(undefined);
  const target = action && "user" in action ? action.user : undefined;
  const toggleLabel = target?.disabledAt ? m.enable : m.disable;

  const table = useLocalTable({
    rows: query.data,
    getStatus: (user) => (user.disabledAt ? "disabled" : "enabled"),
    getSearchText: (user) => [user.name, user.email, m.roles[user.role], user.id].join(" "),
    testId: "admin-users-table",
  });

  const selectedIndex = selectedId ? table.matches.findIndex((user) => user.id === selectedId) : -1;
  const selectedUser =
    selectedId !== undefined ? query.data?.find((user) => user.id === selectedId) : undefined;

  async function save(data: FormData) {
    if (!action) return;
    if (action.kind === "resetPassword") {
      const result = await dispatch(
        api.endpoints.postAdminUsersV1ByIdPasswordReset.initiate(
          { id: action.user.id },
          { track: false },
        ),
      ).unwrap();
      setDeliveryState({ userId: action.user.id, delivery: result.delivery });
    } else if (action.kind === "toggle") {
      await dispatch(
        api.endpoints.patchAdminUsersV1ById.initiate(
          {
            id: action.user.id,
            body: { disabled: !action.user.disabledAt },
          },
          { track: false },
        ),
      ).unwrap();
      showOutcome({
        severity: "success",
        title: !action.user.disabledAt ? "User disabled" : "User enabled",
        message: !action.user.disabledAt
          ? `${action.user.name} has been disabled.`
          : `${action.user.name} has been enabled.`,
      });
    } else {
      const name = field(data, "name").trim();
      const role = roles.find((value) => value === field(data, "role"));
      if (action.kind === "create" && role) {
        const result = await dispatch(
          api.endpoints.postAdminUsersV1.initiate(
            {
              body: { email: field(data, "email").trim(), name, role },
            },
            { track: false },
          ),
        ).unwrap();
        setDeliveryState({ userId: result.user.id, delivery: result.delivery });
      } else if (action.kind === "edit") {
        await dispatch(
          api.endpoints.patchAdminUsersV1ById.initiate(
            {
              id: action.user.id,
              body: { name, ...(role && { role }) },
            },
            { track: false },
          ),
        ).unwrap();
        showOutcome({
          severity: "success",
          title: "User updated",
          message: `Updated ${name}.`,
        });
      }
    }
    close();
    void query.refetch();
  }

  return (
    <Stack spacing={2} data-testid="admin-users-screen">
      <PageHeader
        title={m.users}
        actions={
          <Button
            variant="contained"
            testId="admin-users-create"
            onClick={() => setAction({ kind: "create" })}
          >
            {m.createUser}
          </Button>
        }
      />
      <DataTable
        title={m.users}
        testId="admin-users-table"
        columns={[m.name, m.role, "User ID", m.status, m.actions]}
        showCompactToggle
        loading={query.isLoading}
        error={query.isError ? describeError(query.error).text : undefined}
        onRetry={() => void query.refetch()}
        retryLabel={m.retry}
        empty={
          table.matches.length === 0
            ? query.data?.length
              ? "No results match these filters."
              : query.data
                ? m.noUsers
                : undefined
            : undefined
        }
        emptyDescription={
          query.data?.length
            ? "Change or clear the filters to see more results."
            : "Create a user to give a staff member access."
        }
        emptyAction={
          query.data?.length && table.hasActiveFilters ? (
            <Button
              data-testid="admin-users-clear-filters"
              size="small"
              variant="outlined"
              onClick={table.clearFilters}
            >
              Clear filters
            </Button>
          ) : (
            <Button
              data-testid="admin-users-create-filter"
              size="small"
              variant="outlined"
              onClick={() => setAction({ kind: "create" })}
            >
              {m.createUser}
            </Button>
          )
        }
        filters={{
          label: "Filter users",
          testId: "users-filters",
          hasActiveFilters: table.hasActiveFilters,
          onClear: table.clearFilters,
          children: (
            <>
              <TextField
                data-testid="admin-users-search-field"
                id={searchId}
                label={m.search}
                type="search"
                size="small"
                autoComplete="off"
                inputProps={{ "data-testid": "admin-users-search-input" }}
                value={table.term}
                onChange={(event) => table.setTerm(event.target.value)}
                sx={{ minWidth: { sm: 240 }, width: { xs: "100%", sm: 280 } }}
              />
              <StatusFilters
                options={userStatusOptions}
                value={table.status}
                onChange={table.setStatus}
              />
            </>
          ),
        }}
        pagination={table.pagination}
      >
        {table.pagedRows.map((user) => (
          <TableRow
            key={user.id}
            hover
            selected={user.id === selectedId}
            onClick={(event) => {
              if (!(event.target instanceof Element && event.target.closest("button"))) {
                setSelectedId(user.id);
              }
            }}
            sx={{ cursor: "pointer" }}
          >
            <TableCell component="th" scope="row" sx={{ minWidth: 160, overflowWrap: "anywhere" }}>
              <Typography variant="body2" fontWeight={600}>
                {user.name}
              </Typography>
              <Typography variant="caption" color="text.secondary">
                {user.email}
              </Typography>
            </TableCell>
            <TableCell sx={{ whiteSpace: "nowrap" }}>{m.roles[user.role]}</TableCell>
            <TableCell>
              <CopyableId value={user.id} label="user ID" />
            </TableCell>
            <TableCell>
              <Stack spacing={0.5}>
                <Stack direction="row" flexWrap="wrap" alignItems="center" gap={0.5}>
                  <StatusBadge
                    status={user.disabledAt ? "neutral" : "success"}
                    label={statusLabel(user.disabledAt ? "disabled" : "enabled")}
                  />
                  {user.mustChange && <StatusBadge status="pending" label={m.mustChange} />}
                </Stack>
                {user.temporaryExpiresAt && (
                  <Typography component="div" variant="caption" color="text.secondary">
                    <TemporaryPasswordExpiry expiresAt={user.temporaryExpiresAt} />
                  </Typography>
                )}
              </Stack>
            </TableCell>
            <TableCell>
              <Stack direction="row" gap={0.5} sx={{ whiteSpace: "nowrap" }}>
                <Button
                  size="small"
                  testId={`admin-user-edit-${user.id}`}
                  onClick={() => setAction({ kind: "edit", user })}
                >
                  {m.edit}
                </Button>
                <Button
                  size="small"
                  testId={`admin-user-reset-password-${user.id}`}
                  onClick={() => setAction({ kind: "resetPassword", user })}
                >
                  {m.resetPassword}
                </Button>
                {user.id !== profile.id && (
                  <Button
                    size="small"
                    testId={`admin-user-toggle-${user.id}`}
                    onClick={() => setAction({ kind: "toggle", user })}
                  >
                    {user.disabledAt ? m.enable : m.disable}
                  </Button>
                )}
              </Stack>
            </TableCell>
          </TableRow>
        ))}
      </DataTable>

      <DetailDrawer
        open={Boolean(selectedUser)}
        onClose={() => setSelectedId(undefined)}
        title={selectedUser?.name ?? m.users}
        subtitle={selectedUser?.email}
        status={
          selectedUser && (
            <StatusBadge
              status={selectedUser.disabledAt ? "neutral" : "success"}
              label={statusLabel(selectedUser.disabledAt ? "disabled" : "enabled")}
            />
          )
        }
        hasPrev={selectedIndex > 0}
        hasNext={selectedIndex >= 0 && selectedIndex < table.matches.length - 1}
        onPrev={
          selectedIndex > 0 ? () => setSelectedId(table.matches[selectedIndex - 1].id) : undefined
        }
        onNext={
          selectedIndex >= 0 && selectedIndex < table.matches.length - 1
            ? () => setSelectedId(table.matches[selectedIndex + 1].id)
            : undefined
        }
        footer={
          selectedUser && (
            <Stack direction="row" justifyContent="flex-end" gap={1}>
              <Button
                data-testid="admin-users-detail-edit"
                variant="outlined"
                onClick={() => setAction({ kind: "edit", user: selectedUser })}
              >
                {m.edit}
              </Button>
              <Button
                data-testid="admin-users-detail-reset-password"
                variant="outlined"
                onClick={() => setAction({ kind: "resetPassword", user: selectedUser })}
              >
                {m.resetPassword}
              </Button>
              {selectedUser.id !== profile.id && (
                <Button
                  data-testid="admin-users-detail-toggle"
                  variant="outlined"
                  color={selectedUser.disabledAt ? "primary" : "error"}
                  onClick={() => setAction({ kind: "toggle", user: selectedUser })}
                >
                  {selectedUser.disabledAt ? m.enable : m.disable}
                </Button>
              )}
            </Stack>
          )
        }
      >
        {selectedUser && (
          <KeyValueList
            layout="grid"
            columns={1}
            rows={[
              {
                label: "User ID",
                value: (
                  <Box component="code" sx={monoSx}>
                    {selectedUser.id}
                  </Box>
                ),
                copyText: selectedUser.id,
              },
              { label: m.name, value: selectedUser.name },
              { label: m.email, value: selectedUser.email },
              { label: m.role, value: m.roles[selectedUser.role] },
              {
                label: m.mustChange,
                value: selectedUser.mustChange ? m.yes : m.no,
              },
              ...(selectedUser.temporaryExpiresAt
                ? [
                    {
                      label: m.temporaryPasswordExpiry,
                      value: (
                        <TemporaryPasswordExpiry expiresAt={selectedUser.temporaryExpiresAt} />
                      ),
                    },
                  ]
                : []),
            ]}
          />
        )}
      </DetailDrawer>

      {action && (
        <ActionDialog
          twoColumns={action.kind !== "toggle" && action.kind !== "resetPassword"}
          testId={
            action.kind === "toggle"
              ? "admin-user-toggle-dialog"
              : action.kind === "resetPassword"
                ? "admin-user-reset-password-dialog"
                : "admin-user-dialog"
          }
          title={
            action.kind === "create"
              ? m.createUser
              : action.kind === "edit"
                ? m.editUser
                : action.kind === "resetPassword"
                  ? m.confirmQuestion(m.resetPassword)
                  : m.confirmQuestion(toggleLabel)
          }
          close={close}
          submit={save}
          label={action.kind === "toggle" || action.kind === "resetPassword" ? m.confirm : m.save}
        >
          {(_fields, help) =>
            action.kind === "toggle" || action.kind === "resetPassword" ? (
              <Typography>{action.user.email}</Typography>
            ) : (
              <>
                {action.kind === "create" && (
                  <TextField
                    data-testid="admin-users-email-field"
                    name="email"
                    label={m.email}
                    type="email"
                    required
                    inputProps={{ maxLength: 254, "data-testid": "admin-user-email" }}
                    autoFocus
                    {...help("email")}
                  />
                )}
                <TextField
                  data-testid="admin-users-name-field"
                  name="name"
                  label={m.name}
                  defaultValue={target?.name}
                  required
                  inputProps={{ maxLength: 120, "data-testid": "admin-user-name" }}
                  autoFocus={action.kind === "edit"}
                  {...help("name")}
                />
                {target?.id !== profile.id && (
                  <TextField
                    data-testid="admin-users-role"
                    name="role"
                    label={m.role}
                    select
                    defaultValue={target?.role ?? "support"}
                  >
                    {roles.map((role) => (
                      <MenuItem
                        data-testid={`admin-users-role-option-${role}`}
                        key={role}
                        value={role}
                      >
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
      {deliveryState && (
        <TemporaryPasswordDelivery
          delivery={deliveryState.delivery}
          close={() => setDeliveryState(undefined)}
          onRetryReset={() => {
            setRetrying(true);
            void dispatch(
              api.endpoints.postAdminUsersV1ByIdPasswordReset.initiate(
                { id: deliveryState.userId },
                { track: false },
              ),
            )
              .unwrap()
              .then((res) => {
                setDeliveryState({ userId: deliveryState.userId, delivery: res.delivery });
                void query.refetch();
              })
              .finally(() => setRetrying(false));
          }}
          retrying={retrying}
        />
      )}
    </Stack>
  );
}
