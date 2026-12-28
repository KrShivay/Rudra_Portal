import { useState } from "react";
import { Checkbox, FormControlLabel } from "@mui/material";
import { Alert, Box, Button, Panel, Stack, Typography, usePackMessages } from "@rd/ui";
import {
  useGetV1SettingsDefaultServicesQuery,
  usePutV1SettingsDefaultServicesMutation,
  type PutV1SettingsDefaultServicesApiArg,
} from "./api/generated-api";
import { ActionDialog, QueryError, useSubmission } from "./forms";
import { serviceName } from "./incidents";
import { messages as bundledMessages } from "./messages";

type AgentType = PutV1SettingsDefaultServicesApiArg["agentType"];
type ServiceCode = PutV1SettingsDefaultServicesApiArg["body"]["services"][number];

const serviceCodes: readonly ServiceCode[] = [
  "recharge",
  "bbps",
  "bc",
  "settlement",
  "aeps",
  "upi",
  "pg",
  "insurance",
  "cms",
  "network",
];

export default function DefaultServicesPage({ canEdit }: { canEdit: boolean }) {
  const m = usePackMessages("admin.messages", bundledMessages);
  const settings = useGetV1SettingsDefaultServicesQuery();
  return (
    <Stack spacing={2} data-testid="admin-default-services">
      <Typography component="h1" variant="h1">
        {m.defaultServices}
      </Typography>
      <Typography color="text.secondary" data-testid="admin-default-services-hint">
        {m.defaultServicesHint}
      </Typography>
      {!canEdit && (
        <Alert severity="info" data-testid="admin-default-services-read-only">
          {m.defaultServicesReadOnly}
        </Alert>
      )}
      {settings.isError ? (
        <QueryError
          error={settings.error}
          retry={settings.refetch}
          testId="admin-default-services-load-error"
        />
      ) : !settings.data ? (
        <Typography role="status" data-testid="admin-default-services-loading">
          {m.loading}
        </Typography>
      ) : (
        (["agent", "distributor"] as const).map((agentType) => (
          <AgentTypeForm
            key={agentType}
            agentType={agentType}
            title={agentType === "agent" ? m.agent : m.distributor}
            stored={settings.data![agentType]}
            refetch={settings.refetch}
            canEdit={canEdit}
          />
        ))
      )}
    </Stack>
  );
}

function AgentTypeForm({
  agentType,
  title,
  stored,
  refetch,
  canEdit,
}: {
  agentType: AgentType;
  title: string;
  stored: ServiceCode[];
  refetch: () => PromiseLike<unknown>;
  canEdit: boolean;
}) {
  const m = usePackMessages("admin.messages", bundledMessages);
  const [save] = usePutV1SettingsDefaultServicesMutation();
  const submission = useSubmission();
  const [draft, setDraft] = useState<ServiceCode[]>();
  const [saved, setSaved] = useState(false);
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const selected = draft ?? stored;
  const testId = `admin-default-services-${agentType}`;

  async function submit() {
    await save({ agentType, body: { services: selected } }).unwrap();
    await refetch();
    setDraft(undefined);
    setSaved(true);
  }

  return (
    <Box sx={{ maxWidth: 560 }}>
      <Panel title={title} testId={testId}>
        <Stack
          component="form"
          noValidate
          spacing={2}
          alignItems="flex-start"
          data-testid={`${testId}-form`}
          onSubmit={(event) => {
            event.preventDefault();
            setSaved(false);
            if (selected.length === 0) setConfirmEmpty(true);
            else void submission.run(submit);
          }}
        >
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
              width: "100%",
            }}
          >
            {serviceCodes.map((code) => (
              <FormControlLabel
                key={code}
                label={serviceName(code)}
                control={
                  <Checkbox
                    data-testid={`${testId}-${code}`}
                    checked={selected.includes(code)}
                    disabled={!canEdit || submission.busy}
                    onChange={(_, checked) => {
                      setDraft(
                        serviceCodes.filter((item) =>
                          item === code ? checked : selected.includes(item),
                        ),
                      );
                      setSaved(false);
                    }}
                  />
                }
              />
            ))}
          </Box>
          {canEdit && (
            <Button
              type="submit"
              variant="contained"
              disabled={submission.busy}
              testId={`${testId}-save`}
            >
              {m.save}
            </Button>
          )}
          {saved && (
            <Alert severity="success" data-testid={`${testId}-saved`}>
              {m.defaultServicesSaved}
            </Alert>
          )}
          {submission.error && (
            <Alert severity="error" data-testid={`${testId}-save-error`}>
              {submission.error.text}
            </Alert>
          )}
        </Stack>
      </Panel>
      {confirmEmpty && (
        <ActionDialog
          testId={`${testId}-confirm`}
          title={`${title}: ${m.defaultServicesEmptyTitle}`}
          label={m.confirm}
          close={() => setConfirmEmpty(false)}
          submit={async () => {
            await submit();
            setConfirmEmpty(false);
          }}
        >
          {() => <Typography>{m.defaultServicesEmptyBody}</Typography>}
        </ActionDialog>
      )}
    </Box>
  );
}
