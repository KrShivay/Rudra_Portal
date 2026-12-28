import { useState } from "react";
import { TextField } from "@mui/material";
import {
  Box,
  Button,
  EmptyState,
  KeyValueList,
  Panel,
  Stack,
  Typography,
  monoSx,
  useFieldErrors,
  usePackMessages,
} from "@rd/ui";
import {
  useGetAdminSupportV1RequestsByRequestIdQuery,
  type GetAdminSupportV1RequestsByRequestIdApiResponse as Lookup,
} from "./api/generated-api";
import { formatIstDateTime, QueryError } from "./forms";
import { messages as bundledMessages } from "./messages";
import { savedLocationRows } from "./saved-location";

// Same rule as the API's requestId path parameter.
const requestIdPattern = /^[A-Za-z0-9-]{1,64}$/;

export default function RequestLookupPage() {
  const m = usePackMessages("admin.messages", bundledMessages);
  const [value, setValue] = useState("");
  const [requestId, setRequestId] = useState<string>();
  const fields = useFieldErrors<"requestId">();
  const lookup = useGetAdminSupportV1RequestsByRequestIdQuery(
    { requestId: requestId! },
    { skip: !requestId, refetchOnMountOrArgChange: true },
  );
  const result = lookup.currentData;

  return (
    <Stack spacing={2} data-testid="admin-request-lookup">
      <Typography component="h1" variant="h1">
        {m.requestLookup}
      </Typography>
      <Typography color="text.secondary">{m.requestLookupHint}</Typography>
      <Stack
        ref={fields.formRef}
        component="form"
        noValidate
        direction={{ xs: "column", sm: "row" }}
        gap={1}
        alignItems={{ xs: "stretch", sm: "flex-start" }}
        data-testid="admin-request-lookup-form"
        onSubmit={(event) => {
          event.preventDefault();
          const id = value.trim();
          const error = !id
            ? m.requestIdRequired
            : requestIdPattern.test(id)
              ? undefined
              : m.requestIdInvalid;
          if (!fields.validate(() => ({ requestId: error }))) return;
          if (id === requestId) void lookup.refetch();
          else setRequestId(id);
        }}
      >
        <TextField
          label={m.requestId}
          value={value}
          autoComplete="off"
          sx={{ width: "100%", maxWidth: 440 }}
          {...fields.fieldProps("requestId", { testId: "admin-request-lookup-id" })}
          inputProps={{ "data-testid": "admin-request-lookup-id" }}
          onChange={(event) => {
            setValue(event.target.value);
            fields.clearError("requestId");
          }}
        />
        <Button
          type="submit"
          variant="contained"
          disabled={lookup.isFetching}
          testId="admin-request-lookup-submit"
          sx={{ minHeight: 56 }}
        >
          {m.search}
        </Button>
      </Stack>
      {lookup.isError ? (
        <QueryError
          error={lookup.error}
          retry={lookup.refetch}
          testId="admin-request-lookup-error"
        />
      ) : lookup.isFetching && !result ? (
        <Typography role="status" data-testid="admin-request-lookup-loading">
          {m.loading}
        </Typography>
      ) : result && !result.auditEvents.length && !result.recentDeviceRevocations.length ? (
        <EmptyState title={m.requestNotFound} testId="admin-request-lookup-empty" />
      ) : (
        result && <LookupResult result={result} />
      )}
    </Stack>
  );
}

function LookupResult({ result }: { result: Lookup }) {
  const m = usePackMessages("admin.messages", bundledMessages);
  const mono = (text: string) => (
    <Box component="span" sx={monoSx}>
      {text}
    </Box>
  );
  return (
    <Stack spacing={2} data-testid="admin-request-lookup-result">
      <KeyValueList
        rows={[
          {
            label: m.requestId,
            value: mono(result.requestId),
            copyText: result.requestId,
            copyTestId: "admin-request-lookup-copy-id",
          },
        ]}
      />
      <Typography component="h2" variant="h6">
        {m.auditEvents}
      </Typography>
      {result.auditEvents.map((event) => (
        <Panel
          key={event.id}
          title={event.action}
          testId={`admin-request-lookup-event-${event.id}`}
        >
          <KeyValueList
            layout="grid"
            rows={[
              { label: m.auditAt, value: formatIstDateTime(event.at) },
              { label: m.auditActor, value: event.actorId ? mono(event.actorId) : m.none },
              { label: m.auditTarget, value: event.target ? mono(event.target) : m.none },
              {
                label: m.auditDetails,
                value: Object.keys(event.meta).length ? mono(JSON.stringify(event.meta)) : m.none,
              },
              ...savedLocationRows(event.geo, m, `admin-request-lookup-copy-location-${event.id}`),
            ]}
          />
        </Panel>
      ))}
      {result.recentDeviceRevocations.length > 0 && (
        <>
          <Typography component="h2" variant="h6">
            {m.deviceRevocations}
          </Typography>
          {result.recentDeviceRevocations.map((device) => (
            <Panel
              key={device.id}
              title={device.model}
              testId={`admin-request-lookup-device-${device.id}`}
            >
              <KeyValueList
                layout="grid"
                rows={[
                  { label: m.agentId, value: mono(device.agentId) },
                  { label: m.status, value: device.status },
                  { label: m.appVersion, value: device.appVersion },
                  { label: m.deviceBoundAt, value: formatIstDateTime(device.boundAt) },
                  { label: m.deviceLastSeenAt, value: formatIstDateTime(device.lastSeenAt) },
                  {
                    label: m.deviceRevokedAt,
                    value: device.revokedAt ? formatIstDateTime(device.revokedAt) : m.none,
                  },
                  { label: m.reason, value: device.revokedReason ?? m.none },
                ]}
              />
            </Panel>
          ))}
        </>
      )}
    </Stack>
  );
}
