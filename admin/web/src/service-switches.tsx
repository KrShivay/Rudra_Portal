import { useState, type FormEvent } from "react";
import { MenuItem, TextField } from "@mui/material";
import { skipToken } from "@reduxjs/toolkit/query";
import {
  Alert,
  Box,
  Button,
  Chip,
  Panel,
  Stack,
  StatusBadge,
  Typography,
  usePackMessages,
} from "@rd/ui";
import { agentSearchHtmlPattern } from "./agents";
import {
  useGetAdminAgentsV1Query,
  useListAdminServicesQuery,
  useSetAdminServiceEnabledMutation,
  useSwitchAdminServiceForAgentsMutation,
  type ListAdminServicesApiResponse,
} from "./api/generated-api";
import { ActionDialog, field, QueryError, type FieldHelp } from "./forms";
import { serviceName } from "./incidents";
import { messages as bundledMessages } from "./messages";

type Service = ListAdminServicesApiResponse[number];
type ChosenAgent = { id: string; name: string; mobileMasked: string };

const maxAgents = 500;
const searchPattern = new RegExp(`^${agentSearchHtmlPattern}$`);

function ReasonField({
  testId,
  label,
  hint,
  help,
}: {
  testId: string;
  label: string;
  hint: string;
  help: ReturnType<FieldHelp>;
}) {
  return (
    <TextField
      data-testid={`${testId}-field`}
      name="reason"
      label={label}
      required
      autoFocus
      multiline
      autoComplete="off"
      inputProps={{ minLength: 3, maxLength: 500, "data-testid": testId }}
      {...help}
      helperText={help.helperText ?? hint}
    />
  );
}

export default function ServiceSwitchesPage({
  canManage,
  canFindAgents,
}: {
  canManage: boolean;
  canFindAgents: boolean;
}) {
  const m = usePackMessages("admin.messages", bundledMessages);
  const services = useListAdminServicesQuery();
  return (
    <Stack spacing={2} data-testid="admin-services">
      <Typography component="h1" variant="h1">
        {m.serviceSwitches}
      </Typography>
      <Typography color="text.secondary">{m.serviceSwitchesHint}</Typography>
      {!canManage && (
        <Alert severity="info" data-testid="admin-services-read-only">
          {m.serviceSwitchesReadOnly}
        </Alert>
      )}
      {services.isError ? (
        <QueryError
          error={services.error}
          retry={services.refetch}
          testId="admin-services-load-error"
        />
      ) : !services.data ? (
        <Typography role="status" data-testid="admin-services-loading">
          {m.loading}
        </Typography>
      ) : (
        <>
          <AllAgents services={services.data} canManage={canManage} refetch={services.refetch} />
          {canManage && <SelectedAgents services={services.data} canFindAgents={canFindAgents} />}
        </>
      )}
    </Stack>
  );
}

function AllAgents({
  services,
  canManage,
  refetch,
}: {
  services: Service[];
  canManage: boolean;
  refetch: () => PromiseLike<unknown>;
}) {
  const m = usePackMessages("admin.messages", bundledMessages);
  const [save] = useSetAdminServiceEnabledMutation();
  const [target, setTarget] = useState<Service>();
  const action = target?.enabled ? m.serviceSwitchOff : m.serviceSwitchOn;
  return (
    <Box sx={{ maxWidth: 640 }}>
      <Panel title={m.serviceAllAgents} testId="admin-services-all">
        <Stack spacing={1}>
          {services.map((service) => (
            <Stack
              key={service.code}
              direction="row"
              alignItems="center"
              gap={1.5}
              data-testid={`admin-service-row-${service.code}`}
            >
              <Typography sx={{ flex: 1, minWidth: 0 }}>{serviceName(service.code)}</Typography>
              <StatusBadge
                status={service.enabled ? "success" : "failed"}
                label={service.enabled ? m.serviceOnAll : m.serviceOffAll}
              />
              {canManage && (
                <Button
                  size="small"
                  variant="outlined"
                  color={service.enabled ? "error" : "primary"}
                  testId={`admin-service-toggle-${service.code}`}
                  onClick={() => setTarget(service)}
                >
                  {service.enabled ? m.serviceSwitchOff : m.serviceSwitchOn}
                </Button>
              )}
            </Stack>
          ))}
        </Stack>
      </Panel>
      {target && (
        <ActionDialog
          testId="admin-service-all-dialog"
          title={`${serviceName(target.code)}: ${action} (${m.serviceAllAgents})`}
          label={m.confirm}
          destructive={target.enabled}
          close={() => setTarget(undefined)}
          submit={async (data) => {
            await save({
              serviceCode: target.code,
              body: { enabled: !target.enabled, reason: field(data, "reason").trim() },
            }).unwrap();
            await refetch();
            setTarget(undefined);
          }}
        >
          {(_, help) => (
            <>
              <Typography data-testid="admin-service-all-explain">
                {target.enabled ? m.serviceAllOffBody : m.serviceAllOnBody}
              </Typography>
              <ReasonField
                testId="admin-service-all-reason"
                label={m.reason}
                hint={m.reasonHint}
                help={help("reason")}
              />
            </>
          )}
        </ActionDialog>
      )}
    </Box>
  );
}

function SelectedAgents({
  services,
  canFindAgents,
}: {
  services: Service[];
  canFindAgents: boolean;
}) {
  const m = usePackMessages("admin.messages", bundledMessages);
  const [save] = useSwitchAdminServiceForAgentsMutation();
  const [code, setCode] = useState<Service["code"] | "">("");
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [invalidSearch, setInvalidSearch] = useState(false);
  const [chosen, setChosen] = useState<ChosenAgent[]>([]);
  const [enable, setEnable] = useState<boolean>();
  const [saved, setSaved] = useState(false);
  const [unknownIds, setUnknownIds] = useState<string[]>([]);
  const found = useGetAdminAgentsV1Query(search ? { mobile: search } : skipToken);
  const ready = code !== "" && chosen.length > 0;

  function find(event: FormEvent) {
    event.preventDefault();
    const trimmed = input.trim();
    const value = /^[A-Za-z]{5}[0-9]{4}[A-Za-z]$/.test(trimmed) ? trimmed.toUpperCase() : trimmed;
    const valid = searchPattern.test(value);
    setInvalidSearch(!valid);
    if (valid) setSearch(value);
  }

  function choose(open: boolean) {
    setSaved(false);
    setUnknownIds([]);
    setEnable(open);
  }

  return (
    <Box sx={{ maxWidth: 640 }}>
      <Panel title={m.serviceSelectedAgents} testId="admin-services-selected">
        <Stack spacing={2} alignItems="flex-start">
          <TextField
            select
            fullWidth
            size="small"
            label={m.service}
            value={code}
            data-testid="admin-services-selected-code"
            SelectProps={{
              SelectDisplayProps: {
                "data-testid": "admin-services-selected-code-input",
              } as object,
            }}
            onChange={(event) => {
              setCode(event.target.value as Service["code"]);
              setSaved(false);
            }}
          >
            {services.map((service) => (
              <MenuItem
                key={service.code}
                value={service.code}
                data-testid={`admin-services-selected-option-${service.code}`}
              >
                {serviceName(service.code)}
              </MenuItem>
            ))}
          </TextField>
          {canFindAgents ? (
            <Stack
              component="form"
              noValidate
              direction="row"
              alignItems="flex-start"
              gap={1}
              onSubmit={find}
              data-testid="admin-services-search-form"
              sx={{ width: "100%" }}
            >
              <TextField
                fullWidth
                size="small"
                type="search"
                data-testid="admin-services-search-field"
                label={m.agentLookup}
                value={input}
                error={invalidSearch}
                helperText={invalidSearch ? m.searchError : m.searchHint}
                onChange={(event) => {
                  setInput(event.target.value);
                  setInvalidSearch(false);
                }}
                inputProps={{ maxLength: 10, "data-testid": "admin-services-search-input" }}
              />
              <Button type="submit" variant="outlined" testId="admin-services-search-submit">
                {m.serviceFindAgent}
              </Button>
            </Stack>
          ) : (
            <Alert severity="info" data-testid="admin-services-search-not-allowed">
              {m.serviceSearchNotAllowed}
            </Alert>
          )}
          {search && found.isError && (
            <QueryError
              error={found.error}
              retry={found.refetch}
              testId="admin-services-search-error"
            />
          )}
          {search && found.currentData?.length === 0 && (
            <Typography role="status" data-testid="admin-services-search-empty">
              {m.noAgents}
            </Typography>
          )}
          {search &&
            found.currentData?.map((agent) => (
              <Stack key={agent.id} direction="row" alignItems="center" gap={1.5}>
                <Typography>
                  {agent.name} · {agent.mobileMasked}
                </Typography>
                <Button
                  size="small"
                  testId={`admin-services-add-${agent.id}`}
                  disabled={chosen.length >= maxAgents || chosen.some(({ id }) => id === agent.id)}
                  onClick={() => {
                    setChosen([...chosen, agent]);
                    setSaved(false);
                  }}
                >
                  {m.serviceAddAgent}
                </Button>
              </Stack>
            ))}
          <Typography fontWeight={600}>{m.serviceChosenAgents}</Typography>
          {chosen.length === 0 ? (
            <Typography color="text.secondary" data-testid="admin-services-none-chosen">
              {m.serviceNoneChosen}
            </Typography>
          ) : (
            <Stack direction="row" flexWrap="wrap" gap={1} data-testid="admin-services-chosen">
              {chosen.map((agent) => (
                <Chip
                  key={agent.id}
                  data-testid={`admin-services-chosen-${agent.id}`}
                  label={`${agent.name} · ${agent.mobileMasked}`}
                  onDelete={() => setChosen(chosen.filter(({ id }) => id !== agent.id))}
                />
              ))}
            </Stack>
          )}
          <Stack direction="row" flexWrap="wrap" gap={1}>
            <Button
              variant="outlined"
              disabled={!ready}
              testId="admin-services-selected-on"
              onClick={() => choose(true)}
            >
              {m.serviceSwitchOn}
            </Button>
            <Button
              variant="outlined"
              color="error"
              disabled={!ready}
              testId="admin-services-selected-off"
              onClick={() => choose(false)}
            >
              {m.serviceSwitchOff}
            </Button>
          </Stack>
          {saved && (
            <Alert severity="success" data-testid="admin-services-selected-saved">
              {m.serviceSelectedSaved}
            </Alert>
          )}
          {unknownIds.length > 0 && (
            <Alert severity="error" data-testid="admin-services-unknown">
              {m.serviceUnknownAgents} {unknownIds.join(", ")}
            </Alert>
          )}
        </Stack>
      </Panel>
      {enable !== undefined && code !== "" && (
        <ActionDialog
          testId="admin-services-selected-dialog"
          title={`${serviceName(code)}: ${enable ? m.serviceSwitchOn : m.serviceSwitchOff} (${m.serviceSelectedAgents}: ${chosen.length})`}
          label={m.confirm}
          destructive={!enable}
          close={() => setEnable(undefined)}
          submit={async (data) => {
            try {
              await save({
                serviceCode: code,
                body: {
                  agentIds: chosen.map(({ id }) => id),
                  enabled: enable,
                  reason: field(data, "reason").trim(),
                },
              }).unwrap();
              setChosen([]);
              setSaved(true);
            } catch (error) {
              const ids = (error as { data?: { unknownIds?: string[] } }).data?.unknownIds;
              if (!ids?.length) throw error;
              setUnknownIds(ids);
            }
            setEnable(undefined);
          }}
        >
          {(_, help) => (
            <>
              <Typography data-testid="admin-services-selected-explain">
                {enable ? m.serviceSelectedOnBody : m.serviceSelectedOffBody}
              </Typography>
              <ReasonField
                testId="admin-services-selected-reason"
                label={m.reason}
                hint={m.reasonHint}
                help={help("reason")}
              />
            </>
          )}
        </ActionDialog>
      )}
    </Box>
  );
}
