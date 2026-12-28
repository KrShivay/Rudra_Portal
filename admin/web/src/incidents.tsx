import { useId, useState } from "react";
import { MenuItem, TableCell, TableRow, TextField } from "@mui/material";
import {
  Button,
  DataTable,
  DetailDrawer,
  KeyValueList,
  PageHeader,
  Stack,
  StatusBadge,
  StatusFilters,
  Typography,
} from "@rd/ui";
import {
  api,
  useGetAdminIncidentsV1Query,
  type GetAdminIncidentsV1ApiResponse,
} from "./api/generated-api";
import { ActionDialog, field, formatIstDateTime, toLocalDateInput } from "./forms";
import { describeError, messages as m } from "./messages";
import { showOutcome } from "./outcome";
import { useAdminDispatch } from "./store";
import { useLocalTable } from "./table-helpers";

type Item = GetAdminIncidentsV1ApiResponse[number];
type IncidentStatus = "operational" | "degraded" | "down";
type Action = { kind: "edit"; item: Item } | { kind: "confirmClear"; item: Item };

const statusBadges = {
  operational: { status: "success", label: m.incidentStatuses.operational },
  degraded: { status: "pending", label: m.incidentStatuses.degraded },
  down: { status: "failed", label: m.incidentStatuses.down },
} as const;

const statuses: readonly IncidentStatus[] = ["operational", "degraded", "down"];
const statusFilters = statuses.map((value) => ({
  value,
  label: m.incidentStatuses[value],
}));

const serviceLabels: Record<string, string> = {
  recharge: "Recharge",
  bbps: "BBPS",
  bc: "DMT",
  settlement: "Settlement",
  aeps: "AePS",
  upi: "UPI",
  pg: "Payment Gateway",
  insurance: "Insurance",
  cms: "CMS",
  network: "Network",
};

function formatIst(value: string | null | undefined) {
  return value ? formatIstDateTime(value) : m.noDecision;
}

const localDate = (value: string) => toLocalDateInput(value, 16);

export function serviceName(serviceCode: string) {
  return serviceLabels[serviceCode] ?? serviceCode;
}

const fieldMessages = {
  message: m.messageError,
  endsAt: m.endsError,
  status: m.invalidField,
};

export function Incidents() {
  const searchId = useId();
  const query = useGetAdminIncidentsV1Query();
  const dispatch = useAdminDispatch();
  const [action, setAction] = useState<Action>();
  const [selectedCode, setSelectedCode] = useState<string>();
  const close = () => setAction(undefined);

  const table = useLocalTable<Item>({
    rows: query.data,
    getStatus: (item) => item.incident?.status ?? "operational",
    getSearchText: (item) =>
      [item.serviceCode, serviceName(item.serviceCode), item.incident?.message]
        .filter(Boolean)
        .join(" "),
    testId: "admin-incidents-table",
  });

  const selectedIndex = selectedCode
    ? table.matches.findIndex((item) => item.serviceCode === selectedCode)
    : -1;
  const selectedItem =
    selectedCode !== undefined
      ? query.data?.find((item) => item.serviceCode === selectedCode)
      : undefined;

  async function save(data: FormData) {
    if (!action) return;
    const options = { track: false };
    if (action.kind === "confirmClear") {
      await dispatch(
        api.endpoints.deleteAdminIncidentsV1ByServiceCode.initiate(
          { serviceCode: action.item.serviceCode },
          options,
        ),
      ).unwrap();
      close();
      void query.refetch();
      showOutcome({
        severity: "success",
        title: "Service marked operational",
        message: `${serviceName(action.item.serviceCode)} is now marked operational.`,
      });
      return;
    }

    const status = field(data, "status") as IncidentStatus;
    if (status === "operational") {
      setAction({ kind: "confirmClear", item: action.item });
      return;
    }

    const rawMessage = field(data, "message").trim();
    const rawEndsAt = field(data, "endsAt").trim();
    const endsAtDate = rawEndsAt ? new Date(rawEndsAt) : null;
    const invalidFields = [
      rawMessage.length > 120 ? "message" : null,
      endsAtDate && !Number.isFinite(endsAtDate.getTime()) ? "endsAt" : null,
    ].filter(Boolean);
    if (invalidFields.length) throw { data: { code: "VALIDATION_ERROR", invalidFields } };

    await dispatch(
      api.endpoints.putAdminIncidentsV1ByServiceCode.initiate(
        {
          serviceCode: action.item.serviceCode,
          body: {
            status,
            message: rawMessage || null,
            endsAt: endsAtDate ? endsAtDate.toISOString() : null,
          },
        },
        options,
      ),
    ).unwrap();
    close();
    void query.refetch();
    showOutcome({
      severity: "success",
      title: "Service status updated",
      message: `${serviceName(action.item.serviceCode)} status set to ${m.incidentStatuses[status]}.`,
    });
  }

  return (
    <Stack spacing={2} data-testid="admin-incidents-screen">
      <PageHeader title={m.incidents} />
      <DataTable
        title={m.incidents}
        testId="admin-incidents-table"
        columns={[m.service, m.status, m.message, m.since, m.until, m.updated, m.actions]}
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
                ? m.noIncidents
                : undefined
            : undefined
        }
        emptyDescription={
          query.data?.length
            ? "Change or clear the filters to see more results."
            : "All services are operating normally."
        }
        emptyAction={
          query.data?.length && table.hasActiveFilters ? (
            <Button
              data-testid="admin-incident-clear-filters"
              size="small"
              variant="outlined"
              onClick={table.clearFilters}
            >
              Clear filters
            </Button>
          ) : undefined
        }
        filters={{
          label: "Filter service incidents",
          testId: "incidents-filters",
          hasActiveFilters: table.hasActiveFilters,
          onClear: table.clearFilters,
          children: (
            <>
              <TextField
                data-testid="admin-incident-search"
                id={searchId}
                label={m.search}
                type="search"
                size="small"
                autoComplete="off"
                value={table.term}
                onChange={(event) => table.setTerm(event.target.value)}
                sx={{ minWidth: { sm: 240 }, width: { xs: "100%", sm: 280 } }}
              />
              <StatusFilters
                options={statusFilters}
                value={table.status}
                onChange={table.setStatus}
              />
            </>
          ),
        }}
        pagination={table.pagination}
      >
        {table.pagedRows.map((item) => {
          const currentStatus: IncidentStatus = item.incident?.status ?? "operational";
          const badge = statusBadges[currentStatus];
          return (
            <TableRow
              key={item.serviceCode}
              hover
              selected={item.serviceCode === selectedCode}
              onClick={(event) => {
                if (!(event.target instanceof Element && event.target.closest("button"))) {
                  setSelectedCode(item.serviceCode);
                }
              }}
              sx={{ cursor: "pointer" }}
            >
              <TableCell component="th" scope="row">
                <Typography variant="body2" fontWeight={600}>
                  {serviceName(item.serviceCode)}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {item.serviceCode}
                </Typography>
              </TableCell>
              <TableCell>
                <StatusBadge status={badge.status} label={badge.label} />
              </TableCell>
              <TableCell sx={{ maxWidth: 280, overflowWrap: "anywhere" }}>
                {item.incident?.message ?? (
                  <Typography component="span" variant="body2" color="text.secondary">
                    {m.noDecision}
                  </Typography>
                )}
              </TableCell>
              <TableCell sx={{ whiteSpace: "nowrap" }}>
                {formatIst(item.incident?.startsAt)}
              </TableCell>
              <TableCell sx={{ whiteSpace: "nowrap" }}>
                {formatIst(item.incident?.endsAt)}
              </TableCell>
              <TableCell sx={{ whiteSpace: "nowrap" }}>
                {formatIst(item.incident?.updatedAt)}
              </TableCell>
              <TableCell>
                <Button
                  size="small"
                  testId={`admin-incident-edit-${item.serviceCode}`}
                  onClick={() => setAction({ kind: "edit", item })}
                >
                  {m.edit}
                </Button>
              </TableCell>
            </TableRow>
          );
        })}
      </DataTable>

      <DetailDrawer
        open={Boolean(selectedItem)}
        onClose={() => setSelectedCode(undefined)}
        title={selectedItem ? serviceName(selectedItem.serviceCode) : m.incidents}
        subtitle={selectedItem?.serviceCode}
        status={
          selectedItem && (
            <StatusBadge
              status={statusBadges[selectedItem.incident?.status ?? "operational"].status}
              label={statusBadges[selectedItem.incident?.status ?? "operational"].label}
            />
          )
        }
        hasPrev={selectedIndex > 0}
        hasNext={selectedIndex >= 0 && selectedIndex < table.matches.length - 1}
        onPrev={
          selectedIndex > 0
            ? () => setSelectedCode(table.matches[selectedIndex - 1].serviceCode)
            : undefined
        }
        onNext={
          selectedIndex >= 0 && selectedIndex < table.matches.length - 1
            ? () => setSelectedCode(table.matches[selectedIndex + 1].serviceCode)
            : undefined
        }
        footer={
          selectedItem && (
            <Stack direction="row" justifyContent="flex-end" gap={1}>
              <Button
                data-testid="admin-incident-detail-edit"
                variant="outlined"
                onClick={() => setAction({ kind: "edit", item: selectedItem })}
              >
                {m.edit}
              </Button>
            </Stack>
          )
        }
      >
        {selectedItem && (
          <KeyValueList
            layout="grid"
            columns={1}
            rows={[
              { label: m.service, value: serviceName(selectedItem.serviceCode) },
              { label: "Service code", value: selectedItem.serviceCode },
              {
                label: m.status,
                value: m.incidentStatuses[selectedItem.incident?.status ?? "operational"],
              },
              { label: m.message, value: selectedItem.incident?.message ?? m.noDecision },
              { label: m.since, value: formatIst(selectedItem.incident?.startsAt) },
              { label: m.until, value: formatIst(selectedItem.incident?.endsAt) },
              { label: m.updated, value: formatIst(selectedItem.incident?.updatedAt) },
            ]}
          />
        )}
      </DetailDrawer>
      {action && (
        <ActionDialog
          title={
            action.kind === "confirmClear"
              ? m.confirmQuestion(m.clearIncident)
              : `${m.updateIncident}: ${serviceName(action.item.serviceCode)}`
          }
          close={close}
          submit={save}
          label={action.kind === "confirmClear" ? m.confirm : m.save}
          validate={false}
        >
          {(fields) =>
            action.kind === "confirmClear" ? (
              <Typography>
                {serviceName(action.item.serviceCode)} ({action.item.serviceCode})
              </Typography>
            ) : (
              <IncidentFields invalidFields={fields} item={action.item} />
            )
          }
        </ActionDialog>
      )}
    </Stack>
  );
}

function IncidentFields({ invalidFields, item }: { invalidFields: string[]; item: Item }) {
  const [status, setStatus] = useState<IncidentStatus>(item.incident?.status ?? "operational");
  const [message, setMessage] = useState(item.incident?.message ?? "");
  const operational = status === "operational";

  function errors(name: keyof typeof fieldMessages) {
    return invalidFields.includes(name) ? { error: true, helperText: fieldMessages[name] } : {};
  }

  return (
    <>
      <TextField
        name="status"
        label={m.status}
        select
        value={status}
        onChange={(event) => setStatus(event.target.value as IncidentStatus)}
        {...errors("status")}
      >
        {statuses.map((value) => (
          <MenuItem
            data-testid={`admin-incident-status-${value.replaceAll("_", "-")}`}
            key={value}
            value={value}
          >
            {m.incidentStatuses[value]}
          </MenuItem>
        ))}
      </TextField>
      <TextField
        data-testid="admin-incident-message"
        name="message"
        label={m.message}
        multiline
        minRows={2}
        disabled={operational}
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        inputProps={{ maxLength: 120 }}
        helperText={errors("message").helperText ?? `${message.length}/120`}
        error={Boolean(errors("message").error)}
      />
      <TextField
        name="endsAt"
        label={m.until}
        type="datetime-local"
        disabled={operational}
        inputProps={{ step: "any" }}
        InputLabelProps={{ shrink: true }}
        defaultValue={item.incident?.endsAt ? localDate(item.incident.endsAt) : ""}
        {...errors("endsAt")}
      />
    </>
  );
}
