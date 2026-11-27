import { useState } from "react";
import { MenuItem, TableCell, TableRow, TextField } from "@mui/material";
import { Button, PageHeader, Stack, StatusBadge, Typography } from "@rd/ui";
import { api, useGetV1IncidentsQuery, type GetV1IncidentsApiResponse } from "./api/generated-api";
import { LocalAdminTable } from "./AdminTable";
import { ActionDialog, field } from "./forms";
import { messages as m } from "./messages";
import { useAdminDispatch } from "./store";

type Item = GetV1IncidentsApiResponse[number];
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

const istDateTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

function formatIst(value: string | null | undefined) {
  return value ? istDateTime.format(new Date(value)) : m.noDecision;
}

function localDate(value: string) {
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function serviceName(serviceCode: string) {
  return serviceLabels[serviceCode] ?? serviceCode;
}

const fieldMessages = {
  message: m.messageError,
  endsAt: m.endsError,
  status: m.invalidField,
};

export function Incidents() {
  const query = useGetV1IncidentsQuery();
  const dispatch = useAdminDispatch();
  const [action, setAction] = useState<Action>();
  const close = () => setAction(undefined);

  async function save(data: FormData) {
    if (!action) return;
    const options = { track: false };
    if (action.kind === "confirmClear") {
      await dispatch(
        api.endpoints.deleteV1IncidentsByServiceCode.initiate(
          { serviceCode: action.item.serviceCode },
          options,
        ),
      ).unwrap();
      close();
      void query.refetch();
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
      api.endpoints.putV1IncidentsByServiceCode.initiate(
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
  }

  return (
    <Stack spacing={2}>
      <PageHeader title={m.incidents} />
      <LocalAdminTable<Item>
        title={m.incidents}
        columns={[m.service, m.status, m.message, m.since, m.until, m.updated, m.actions]}
        rows={query.data}
        query={query}
        loading={query.isLoading}
        empty={query.data && m.noIncidents}
        statuses={statusFilters}
        getStatus={(item) => item.incident?.status ?? "operational"}
        getSearchText={(item) =>
          [item.serviceCode, serviceName(item.serviceCode), item.incident?.message]
            .filter(Boolean)
            .join(" ")
        }
        renderRow={(item) => {
          const currentStatus: IncidentStatus = item.incident?.status ?? "operational";
          const badge = statusBadges[currentStatus];
          return (
            <TableRow key={item.serviceCode} hover>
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
                {item.incident?.message ?? m.noDecision}
              </TableCell>
              <TableCell>{formatIst(item.incident?.startsAt)}</TableCell>
              <TableCell>{formatIst(item.incident?.endsAt)}</TableCell>
              <TableCell>{formatIst(item.incident?.updatedAt)}</TableCell>
              <TableCell>
                <Button onClick={() => setAction({ kind: "edit", item })}>{m.edit}</Button>
              </TableCell>
            </TableRow>
          );
        }}
      />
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
          <MenuItem key={value} value={value}>
            {m.incidentStatuses[value]}
          </MenuItem>
        ))}
      </TextField>
      <TextField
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
