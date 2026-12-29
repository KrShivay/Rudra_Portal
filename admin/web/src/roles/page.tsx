import { useState } from "react";
import {
  Checkbox,
  Chip,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControlLabel,
  MenuItem,
  Tab,
  Tabs,
  TextField,
} from "@mui/material";
import {
  Alert,
  Button,
  Dialog,
  Panel,
  Stack,
  StatusPill,
  Typography,
  useLanguage,
  useToast,
  useTranslate,
} from "@rd/ui";
import {
  useGetAdminRolesV1PermissionsQuery,
  useGetAdminRolesV1ResponsibilitiesQuery,
  useGetAdminRolesV1RolesByIdEmployeesQuery,
  useGetAdminRolesV1RolesQuery,
  useGetAdminRolesV1UsersQuery,
  useGetAdminRolesV1WhoCanQuery,
  usePatchAdminRolesV1ResponsibilitiesByIdMutation,
  usePatchAdminRolesV1RolesByIdMutation,
  usePostAdminRolesV1ResponsibilitiesMutation,
  usePostAdminRolesV1RolesMutation,
  usePostAdminRolesV1UsersByUserIdRolesByRoleIdRevokeMutation,
  usePostAdminRolesV1UsersByUserIdRolesMutation,
  type GetAdminRolesV1WhoCanApiArg,
  type PostAdminRolesV1ResponsibilitiesApiArg,
} from "../api/generated-api";
import { QueryError, useSubmission } from "../forms";
import { permissionLabelsHindi, rolesMessages } from "./messages";

type Portal = "admin" | "kyc" | "support" | "sales";
type PendingConfirm = { summary: string; run: () => Promise<void> };

export default function RolesPage() {
  const { language } = useLanguage();
  const copy = rolesMessages[language];
  const translate = useTranslate();
  const permissionLabel = ({ labelKey, label }: { labelKey: string; label: string }) =>
    translate(labelKey, language === "hi" ? (permissionLabelsHindi[labelKey] ?? label) : label);
  const toast = useToast();
  const submission = useSubmission();

  const [tab, setTab] = useState(0);
  const [portal, setPortal] = useState<Portal>("admin");
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null);

  const permissionsQuery = useGetAdminRolesV1PermissionsQuery();
  const responsibilitiesQuery = useGetAdminRolesV1ResponsibilitiesQuery();
  const rolesQuery = useGetAdminRolesV1RolesQuery({ portal });
  const allRolesQuery = useGetAdminRolesV1RolesQuery({});
  const usersQuery = useGetAdminRolesV1UsersQuery();
  const employeesQuery = useGetAdminRolesV1RolesByIdEmployeesQuery(
    { id: selectedRoleId! },
    { skip: !selectedRoleId },
  );


  const [createRole] = usePostAdminRolesV1RolesMutation();
  const [updateRole] = usePatchAdminRolesV1RolesByIdMutation();
  const [createResp] = usePostAdminRolesV1ResponsibilitiesMutation();
  const [updateResp] = usePatchAdminRolesV1ResponsibilitiesByIdMutation();
  const [assignRole] = usePostAdminRolesV1UsersByUserIdRolesMutation();
  const [revokeRole] = usePostAdminRolesV1UsersByUserIdRolesByRoleIdRevokeMutation();

  // Role form state (kept intact on failure)
  const [roleFormOpen, setRoleFormOpen] = useState(false);
  const [editingRoleId, setEditingRoleId] = useState<string | null>(null);
  const [rolePortal, setRolePortal] = useState<Portal>("admin");
  const [roleName, setRoleName] = useState("");
  const [roleDesc, setRoleDesc] = useState("");
  const [roleRespIds, setRoleRespIds] = useState<string[]>([]);
  const [roleFormError, setRoleFormError] = useState<string | null>(null);

  // Responsibility form state (kept intact on failure)
  const [respFormOpen, setRespFormOpen] = useState(false);
  const [editingRespId, setEditingRespId] = useState<string | null>(null);
  const [respName, setRespName] = useState("");
  const [respDesc, setRespDesc] = useState("");
  const [respPerms, setRespPerms] = useState<Record<string, string>>({});
  const [respFormError, setRespFormError] = useState<string | null>(null);

  // Assignments state
  const [assignUserId, setAssignUserId] = useState("");
  const [assignRoleId, setAssignRoleId] = useState("");

  // Who can state
  const [whoPerm, setWhoPerm] = useState("admin.roles.manage");
  const [whoScope, setWhoScope] = useState("");
  const [whoParams, setWhoParams] = useState<GetAdminRolesV1WhoCanApiArg | null>(null);
  const whoCanQuery = useGetAdminRolesV1WhoCanQuery(whoParams!, { skip: !whoParams });

  function openNewRole() {
    setEditingRoleId(null);
    setRolePortal(portal);
    setRoleName("");
    setRoleDesc("");
    setRoleRespIds([]);
    setRoleFormError(null);
    setRoleFormOpen(true);
  }

  function openEditRole(role: NonNullable<typeof rolesQuery.data>["roles"][number]) {
    setEditingRoleId(role.id);
    setRolePortal(role.portal);
    setRoleName(role.name);
    setRoleDesc(role.description);
    setRoleRespIds(role.responsibilities.map((r) => r.id));
    setRoleFormError(null);
    setRoleFormOpen(true);
  }

  function submitRoleForm() {
    if (roleName.trim().length < 2) {
      setRoleFormError(copy.nameRequired);
      return;
    }
    if (roleRespIds.length === 0) {
      setRoleFormError(copy.responsibilitiesRequired);
      return;
    }
    setRoleFormError(null);
    const summary = editingRoleId ? `update role "${roleName.trim()}"` : `create role "${roleName.trim()}"`;
    setConfirm({
      summary,
      run: async () => {
        if (editingRoleId) {
          await updateRole({
            id: editingRoleId,
            body: {
              name: roleName.trim(),
              description: roleDesc.trim(),
              responsibilityIds: roleRespIds,
            },
          }).unwrap();
        } else {
          await createRole({
            body: {
              portal: rolePortal,
              name: roleName.trim(),
              description: roleDesc.trim(),
              responsibilityIds: roleRespIds,
            },
          }).unwrap();
        }
        setRoleFormOpen(false);
        toast.notify({ severity: "success", message: copy.saved });
      },
    });
  }

  function openNewResp() {
    setEditingRespId(null);
    setRespName("");
    setRespDesc("");
    setRespPerms({});
    setRespFormError(null);
    setRespFormOpen(true);
  }

  function openEditResp(resp: NonNullable<typeof responsibilitiesQuery.data>["responsibilities"][number]) {
    setEditingRespId(resp.id);
    setRespName(resp.name);
    setRespDesc(resp.description);
    const next: Record<string, string> = {};
    for (const p of resp.permissions) {
      next[p.permission] = p.scopes ? p.scopes.join(", ") : "";
    }
    setRespPerms(next);
    setRespFormError(null);
    setRespFormOpen(true);
  }

  function submitRespForm() {
    if (respName.trim().length < 2) {
      setRespFormError(copy.nameRequired);
      return;
    }
    const entries: PostAdminRolesV1ResponsibilitiesApiArg["body"]["permissions"] = Object.entries(
      respPerms,
    ).map(([permission, rawScopes]) => {
      const parsed = rawScopes
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      return {
        permission:
          permission as PostAdminRolesV1ResponsibilitiesApiArg["body"]["permissions"][number]["permission"],
        scopes: parsed.length ? parsed : null,
      };
    });
    if (entries.length === 0) {
      setRespFormError(copy.permissionsRequired);
      return;
    }
    setRespFormError(null);
    const summary = editingRespId
      ? `update responsibility "${respName.trim()}"`
      : `create responsibility "${respName.trim()}"`;
    setConfirm({
      summary,
      run: async () => {
        if (editingRespId) {
          await updateResp({
            id: editingRespId,
            body: {
              name: respName.trim(),
              description: respDesc.trim(),
              permissions: entries,
            },
          }).unwrap();
        } else {
          await createResp({
            body: {
              name: respName.trim(),
              description: respDesc.trim(),
              permissions: entries,
            },
          }).unwrap();
        }
        setRespFormOpen(false);
        toast.notify({ severity: "success", message: copy.saved });
      },
    });
  }

  async function executeConfirmed() {
    if (!confirm) return;
    const action = confirm.run;
    setConfirm(null);
    await submission.run(action);
  }

  return (
    <Stack spacing={2} data-testid="admin-roles-page">
      <Typography component="h1" variant="h1">
        {copy.title}
      </Typography>

      {submission.error && (
        <Alert severity="error" data-testid="admin-roles-action-error">
          {submission.error.text}
        </Alert>
      )}

      <Tabs
        value={tab}
        onChange={(_, next: number) => setTab(next)}
        data-testid="admin-roles-tabs"
      >
        <Tab label={copy.tabs.roles} data-testid="admin-roles-tab-roles" />
        <Tab label={copy.tabs.responsibilities} data-testid="admin-roles-tab-responsibilities" />
        <Tab label={copy.tabs.assignments} data-testid="admin-roles-tab-assignments" />
        <Tab label={copy.tabs.whoCan} data-testid="admin-roles-tab-who-can" />
      </Tabs>

      {tab === 0 && (
        <Stack spacing={2} data-testid="admin-roles-panel-roles">
          <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
            <Stack direction="row" spacing={1}>
              {(["admin", "kyc", "support", "sales"] as const).map((p) => (
                <Button
                  key={p}
                  variant={portal === p ? "contained" : "outlined"}
                  data-testid={`admin-roles-portal-${p}`}
                  onClick={() => {
                    setPortal(p);
                    setSelectedRoleId(null);
                  }}
                >
                  {copy.portals[p]}
                </Button>
              ))}
            </Stack>
            <Button
              variant="contained"
              data-testid="admin-roles-add-role"
              onClick={openNewRole}
            >
              {copy.addRole}
            </Button>
          </Stack>

          {rolesQuery.isError ? (
            <QueryError
              error={rolesQuery.error}
              retry={rolesQuery.refetch}
              testId="admin-roles-load-error"
            />
          ) : rolesQuery.isLoading ? (
            <Typography role="status" data-testid="admin-roles-loading">
              {copy.loading}
            </Typography>
          ) : !rolesQuery.data?.roles.length ? (
            <Typography data-testid="admin-roles-empty">{copy.emptyRoles}</Typography>
          ) : (
            <Stack spacing={1.5}>
              {rolesQuery.data.roles.map((role) => (
                <Panel
                  key={role.id}
                  title={role.name}
                  testId={`admin-role-row-${role.name}`}
                  actions={
                    <Stack direction="row" spacing={1}>
                      <Button
                        size="small"
                        variant="outlined"
                        data-testid={`admin-role-employees-${role.name}`}
                        onClick={() => setSelectedRoleId(role.id)}
                      >
                        {copy.employees}
                      </Button>
                      {!role.isSystem && (
                        <>
                          <Button
                            size="small"
                            variant="outlined"
                            data-testid={`admin-role-edit-${role.name}`}
                            onClick={() => openEditRole(role)}
                          >
                            {copy.edit}
                          </Button>
                          <Button
                            size="small"
                            variant="outlined"
                            data-testid={`admin-role-toggle-${role.name}`}
                            onClick={() => {
                              const nextStatus = role.status === "active" ? "disabled" : "active";
                              setConfirm({
                                summary: `${nextStatus === "disabled" ? "disable" : "enable"} role "${role.name}"`,
                                run: async () => {
                                  await updateRole({
                                    id: role.id,
                                    body: { status: nextStatus },
                                  }).unwrap();
                                  toast.notify({ severity: "success", message: copy.saved });
                                },
                              });
                            }}
                          >
                            {role.status === "active" ? copy.disable : copy.enable}
                          </Button>
                        </>
                      )}
                    </Stack>
                  }
                >
                  <Stack spacing={0.5}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      {role.isSystem && <Chip size="small" label={copy.systemBadge} />}
                      <StatusPill status={role.status} />
                    </Stack>
                    {role.description && (
                      <Typography variant="body2" color="text.secondary">
                        {role.description}
                      </Typography>
                    )}
                    <Typography variant="caption" color="text.secondary">
                      {role.responsibilities.map((r) => r.name).join(", ")}
                    </Typography>
                  </Stack>
                </Panel>
              ))}
            </Stack>
          )}

          {selectedRoleId && (
            <Panel title={copy.employees} testId="admin-role-employees-panel">
              <Stack spacing={1}>
                {employeesQuery.isError ? (
                  <QueryError error={employeesQuery.error} retry={employeesQuery.refetch} />
                ) : employeesQuery.isLoading ? (
                  <Typography role="status">{copy.loading}</Typography>
                ) : !employeesQuery.data?.employees.length ? (
                  <Typography data-testid="admin-role-employees-empty">
                    {copy.emptyEmployees}
                  </Typography>
                ) : (
                  employeesQuery.data.employees.map((emp) => (
                    <Stack
                      key={emp.userId}
                      direction="row"
                      spacing={2}
                      alignItems="center"
                      data-testid={`admin-role-employee-${emp.email}`}
                    >
                      <Typography>{emp.name}</Typography>
                      <Typography variant="body2" color="text.secondary">
                        {emp.email}
                      </Typography>
                      <StatusPill status={emp.status} />
                    </Stack>
                  ))
                )}
              </Stack>
            </Panel>
          )}
        </Stack>
      )}

      {tab === 1 && (
        <Stack spacing={2} data-testid="admin-roles-panel-responsibilities">
          <Stack direction="row" justifyContent="flex-end">
            <Button
              variant="contained"
              data-testid="admin-roles-add-responsibility"
              onClick={openNewResp}
            >
              {copy.addResponsibility}
            </Button>
          </Stack>
          {responsibilitiesQuery.isError ? (
            <QueryError
              error={responsibilitiesQuery.error}
              retry={responsibilitiesQuery.refetch}
            />
          ) : responsibilitiesQuery.isLoading ? (
            <Typography role="status">{copy.loading}</Typography>
          ) : !responsibilitiesQuery.data?.responsibilities.length ? (
            <Typography data-testid="admin-resp-empty">{copy.emptyResponsibilities}</Typography>
          ) : (
            <Stack spacing={1.5}>
              {responsibilitiesQuery.data.responsibilities.map((resp) => (
                <Panel
                  key={resp.id}
                  title={resp.name}
                  testId={`admin-resp-row-${resp.name}`}
                  actions={
                    !resp.isSystem ? (
                      <Stack direction="row" spacing={1}>
                        <Button
                          size="small"
                          variant="outlined"
                          data-testid={`admin-resp-edit-${resp.name}`}
                          onClick={() => openEditResp(resp)}
                        >
                          {copy.edit}
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          data-testid={`admin-resp-toggle-${resp.name}`}
                          onClick={() => {
                            const nextStatus = resp.status === "active" ? "disabled" : "active";
                            setConfirm({
                              summary: `${nextStatus === "disabled" ? "disable" : "enable"} responsibility "${resp.name}"`,
                              run: async () => {
                                await updateResp({
                                  id: resp.id,
                                  body: { status: nextStatus },
                                }).unwrap();
                                toast.notify({ severity: "success", message: copy.saved });
                              },
                            });
                          }}
                        >
                          {resp.status === "active" ? copy.disable : copy.enable}
                        </Button>
                      </Stack>
                    ) : undefined
                  }
                >
                  <Stack spacing={0.5}>
                    <Stack direction="row" spacing={1} alignItems="center">
                      {resp.isSystem && <Chip size="small" label={copy.systemBadge} />}
                      <StatusPill status={resp.status} />
                    </Stack>
                    <Typography variant="caption" color="text.secondary">
                      {resp.permissions
                        .map((p) =>
                          p.scopes?.length ? `${p.permission} (${p.scopes.join(", ")})` : p.permission,
                        )
                        .join(" · ")}
                    </Typography>
                  </Stack>
                </Panel>
              ))}
            </Stack>
          )}
        </Stack>
      )}

      {tab === 2 && (
        <Stack spacing={2} data-testid="admin-roles-panel-assignments">
          <Panel title={copy.assignRole}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems="center">
              <TextField
                select
                size="small"
                label={copy.user}
                value={assignUserId}
                onChange={(e) => setAssignUserId(e.target.value)}
                sx={{ minWidth: 220 }}
                data-testid="admin-roles-assign-user"
              >
                {(usersQuery.data?.users ?? []).map((u) => (
                  <MenuItem
                    key={u.id}
                    value={u.id}
                    data-testid={`admin-roles-assign-user-opt-${u.email}`}
                  >
                    {u.name} ({u.email})
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                size="small"
                label={copy.role}
                value={assignRoleId}
                onChange={(e) => setAssignRoleId(e.target.value)}
                sx={{ minWidth: 200 }}
                data-testid="admin-roles-assign-role"
              >
                {(allRolesQuery.data?.roles ?? [])
                  .filter((r) => r.status === "active")
                  .map((r) => (
                    <MenuItem
                      key={r.id}
                      value={r.id}
                      data-testid={`admin-roles-assign-role-opt-${r.name}`}
                    >
                      {r.portal}: {r.name}
                    </MenuItem>
                  ))}
              </TextField>
              <Button
                variant="contained"
                disabled={!assignUserId || !assignRoleId}
                data-testid="admin-roles-assign-submit"
                onClick={() =>
                  setConfirm({
                    summary: "assign the selected role",
                    run: async () => {
                      await assignRole({
                        userId: assignUserId,
                        body: { roleId: assignRoleId },
                      }).unwrap();
                      toast.notify({ severity: "success", message: copy.saved });
                    },
                  })
                }
              >
                {copy.assignRole}
              </Button>
            </Stack>
          </Panel>

          {usersQuery.isError ? (
            <QueryError error={usersQuery.error} retry={usersQuery.refetch} />
          ) : usersQuery.isLoading ? (
            <Typography role="status">{copy.loading}</Typography>
          ) : (
            <Stack spacing={1.5}>
              {(usersQuery.data?.users ?? []).map((u) => (
                <Panel
                  key={u.id}
                  title={`${u.name} (${u.email})`}
                  testId={`admin-roles-user-${u.email}`}
                >
                  <Stack direction="row" spacing={1} flexWrap="wrap">
                    {u.roles.map((r) => (
                      <Chip
                        key={r.roleId}
                        label={`${r.portal}:${r.roleName} (${r.status})`}
                        onDelete={
                          r.status === "active"
                            ? () =>
                                setConfirm({
                                  summary: `revoke role "${r.roleName}" from ${u.email}`,
                                  run: async () => {
                                    await revokeRole({
                                      userId: u.id,
                                      roleId: r.roleId,
                                    }).unwrap();
                                    toast.notify({ severity: "success", message: copy.saved });
                                  },
                                })
                            : undefined
                        }
                        data-testid={`admin-roles-user-chip-${u.email}-${r.roleName}`}
                      />
                    ))}
                  </Stack>
                </Panel>
              ))}
            </Stack>
          )}
        </Stack>
      )}

      {tab === 3 && (
        <Stack spacing={2} data-testid="admin-roles-panel-who-can">
          <Panel title={copy.tabs.whoCan}>
            <Stack direction={{ xs: "column", sm: "row" }} spacing={2} alignItems="center">
              <TextField
                select
                size="small"
                label={copy.permission}
                value={whoPerm}
                onChange={(e) => setWhoPerm(e.target.value)}
                sx={{ minWidth: 260 }}
                data-testid="admin-roles-who-can-permission"
              >
                {(permissionsQuery.data?.permissions ?? []).map((p) => (
                  <MenuItem
                    key={p.code}
                    value={p.code}
                    data-testid={`admin-roles-who-can-perm-opt-${p.code}`}
                  >
                    {p.code} — {permissionLabel(p)}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                size="small"
                label={copy.scopeOptional}
                value={whoScope}
                onChange={(e) => setWhoScope(e.target.value)}
                data-testid="admin-roles-who-can-scope"
              />
              <Button
                variant="contained"
                data-testid="admin-roles-who-can-submit"
                onClick={() =>
                  setWhoParams({
                    permission: whoPerm as GetAdminRolesV1WhoCanApiArg["permission"],
                    ...(whoScope.trim() ? { scope: whoScope.trim() } : {}),
                  })
                }
              >
                {copy.lookup}
              </Button>
            </Stack>
          </Panel>

          {whoCanQuery.isError ? (
            <QueryError error={whoCanQuery.error} retry={whoCanQuery.refetch} />
          ) : whoCanQuery.data ? (
            whoCanQuery.data.users.length === 0 ? (
              <Typography data-testid="admin-roles-who-can-empty">{copy.emptyWhoCan}</Typography>
            ) : (
              <Stack spacing={1}>
                {whoCanQuery.data.users.map((u) => (
                  <Panel
                    key={u.userId}
                    title={`${u.name} (${u.email})`}
                    testId={`admin-roles-who-can-user-${u.email}`}
                  >
                    <Typography variant="caption" color="text.secondary">
                      {u.grants
                        .map(
                          (g) =>
                            `${g.roleName} → ${g.responsibilityName}${g.scopes ? ` [${g.scopes.join(", ")}]` : ""}`,
                        )
                        .join(" · ")}
                    </Typography>
                  </Panel>
                ))}
              </Stack>
            )
          ) : null}
        </Stack>
      )}

      {/* Role Add/Edit Dialog */}
      <Dialog
        open={roleFormOpen}
        onClose={() => setRoleFormOpen(false)}
        maxWidth="sm"
        fullWidth
        data-testid="admin-roles-role-dialog"
      >
        <DialogTitle>{editingRoleId ? copy.editRole : copy.addRole}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {submission.error && (
              <Alert severity="error" data-testid="admin-roles-dialog-error">
                {submission.error.text}
              </Alert>
            )}
            {roleFormError && <Alert severity="error">{roleFormError}</Alert>}
            {!editingRoleId && (
              <TextField
                select
                label={copy.portal}
                value={rolePortal}
                onChange={(e) => setRolePortal(e.target.value as Portal)}
                data-testid="admin-roles-role-portal-input"
              >
                {(["admin", "kyc", "support", "sales"] as const).map((p) => (
                  <MenuItem
                    key={p}
                    value={p}
                    data-testid={`admin-roles-role-portal-opt-${p}`}
                  >
                    {copy.portals[p]}
                  </MenuItem>
                ))}
              </TextField>
            )}
            <TextField
              label={copy.name}
              value={roleName}
              onChange={(e) => setRoleName(e.target.value)}
              data-testid="admin-roles-role-name-input"
            />
            <TextField
              label={copy.description}
              value={roleDesc}
              onChange={(e) => setRoleDesc(e.target.value)}
              data-testid="admin-roles-role-desc-input"
            />
            <Typography variant="subtitle2">{copy.responsibilitiesLabel}</Typography>
            <Stack spacing={0.5} sx={{ maxHeight: 220, overflow: "auto" }}>
              {(responsibilitiesQuery.data?.responsibilities ?? [])
                .filter((r) => r.status === "active")
                .map((r) => (
                  <FormControlLabel
                    key={r.id}
                    control={
                      <Checkbox
                        data-testid={`admin-roles-role-resp-${r.name}`}
                        checked={roleRespIds.includes(r.id)}
                        onChange={(e) =>
                          setRoleRespIds((prev) =>
                            e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id),
                          )
                        }
                      />
                    }
                    label={r.name}
                  />
                ))}
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button data-testid="admin-roles-role-cancel" onClick={() => setRoleFormOpen(false)}>
            {copy.cancel}
          </Button>
          <Button
            variant="contained"
            data-testid="admin-roles-role-save"
            onClick={submitRoleForm}
          >
            {copy.save}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Responsibility Add/Edit Dialog */}
      <Dialog
        open={respFormOpen}
        onClose={() => setRespFormOpen(false)}
        maxWidth="md"
        fullWidth
        data-testid="admin-roles-resp-dialog"
      >
        <DialogTitle>{editingRespId ? copy.editResponsibility : copy.addResponsibility}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {submission.error && (
              <Alert severity="error" data-testid="admin-roles-dialog-error">
                {submission.error.text}
              </Alert>
            )}
            {respFormError && <Alert severity="error">{respFormError}</Alert>}
            <TextField
              label={copy.name}
              value={respName}
              onChange={(e) => setRespName(e.target.value)}
              data-testid="admin-roles-resp-name-input"
            />
            <TextField
              label={copy.description}
              value={respDesc}
              onChange={(e) => setRespDesc(e.target.value)}
              data-testid="admin-roles-resp-desc-input"
            />
            <Typography variant="subtitle2">{copy.permissionsLabel}</Typography>
            <Stack spacing={1} sx={{ maxHeight: 280, overflow: "auto" }}>
              {(permissionsQuery.data?.permissions ?? []).map((p) => {
                const checked = p.code in respPerms;
                return (
                  <Stack key={p.code} spacing={0.5}>
                    <FormControlLabel
                      control={
                        <Checkbox
                          data-testid={`admin-roles-resp-perm-${p.code}`}
                          checked={checked}
                          onChange={(e) =>
                            setRespPerms((prev) => {
                              const next = { ...prev };
                              if (e.target.checked) next[p.code] = "";
                              else delete next[p.code];
                              return next;
                            })
                          }
                        />
                      }
                      label={`${p.code} — ${permissionLabel(p)}`}
                    />
                    {checked && p.scopeType && (
                      <TextField
                        size="small"
                        label={copy.scopesLabel}
                        value={respPerms[p.code] ?? ""}
                        onChange={(e) =>
                          setRespPerms((prev) => ({ ...prev, [p.code]: e.target.value }))
                        }
                        sx={{ ml: 4 }}
                        data-testid={`admin-roles-resp-scope-${p.code}`}
                      />
                    )}
                  </Stack>
                );
              })}
            </Stack>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button data-testid="admin-roles-resp-cancel" onClick={() => setRespFormOpen(false)}>
            {copy.cancel}
          </Button>
          <Button
            variant="contained"
            data-testid="admin-roles-resp-save"
            onClick={submitRespForm}
          >
            {copy.save}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Confirm Dialog on every write */}
      <Dialog
        open={Boolean(confirm)}
        onClose={() => setConfirm(null)}
        data-testid="admin-roles-confirm-dialog"
      >
        <DialogTitle>{copy.confirmTitle}</DialogTitle>
        <DialogContent>
          <Typography>{confirm ? copy.confirmMessage(confirm.summary) : ""}</Typography>
        </DialogContent>
        <DialogActions>
          <Button data-testid="admin-roles-confirm-cancel" onClick={() => setConfirm(null)}>
            {copy.cancel}
          </Button>
          <Button
            variant="contained"
            data-testid="admin-roles-confirm-submit"
            onClick={() => void executeConfirmed()}
          >
            {copy.confirmApply}
          </Button>
        </DialogActions>
      </Dialog>
    </Stack>
  );
}
