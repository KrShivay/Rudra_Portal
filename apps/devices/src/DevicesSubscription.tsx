import { useState } from "react";
import { useListDeviceSubscriptionsQuery } from "@rd/api-client";
import { useLanguage } from "@rd/platform";
import {
  Alert,
  Button,
  EmptyState,
  KeyValueList,
  Paper,
  Skeleton,
  Stack,
  Typography,
} from "@rd/ui";
import { deviceStatusMessages } from "./device-status-messages";

export default function DevicesSubscription() {
  const { language } = useLanguage();
  const msg = deviceStatusMessages[language];
  const [pages, setPages] = useState<string[]>([]);
  const query = useListDeviceSubscriptionsQuery({ cursor: pages.at(-1) });
  const data = query.currentData;
  return (
    <Stack spacing={2} data-testid="devices-subscription-list">
      {query.isError ? (
        <Alert
          data-testid="devices-subscription-error"
          severity="error"
          action={
            <Button data-testid="devices-subscription-retry" onClick={() => void query.refetch()}>
              {msg.reload}
            </Button>
          }
        >
          {msg.unavailable}
        </Alert>
      ) : !data ? (
        <Skeleton data-testid="devices-subscription-loading" />
      ) : !data.items.length ? (
        <EmptyState testId="devices-subscription-empty" title={msg.noSubscriptions} />
      ) : (
        data.items.map(({ id, device, serial, plan, startsOn, endsOn, renewsOn, status }) => (
          <Paper
            key={id}
            data-testid={`devices-subscription-row-${id}`}
            variant="outlined"
            sx={{ p: 2 }}
          >
            <Typography variant="h3">{device}</Typography>
            <KeyValueList
              rows={[
                { label: msg.plan, value: plan },
                ...(serial ? [{ label: msg.serial, value: serial }] : []),
                { label: msg.starts, value: startsOn },
                ...(endsOn ? [{ label: msg.ends, value: endsOn }] : []),
                ...(renewsOn ? [{ label: msg.renewal, value: renewsOn }] : []),
              ]}
            />
            <Typography>{msg[status]}</Typography>
          </Paper>
        ))
      )}
      <Stack direction="row" gap={1}>
        {pages.length > 0 && (
          <Button
            data-testid="devices-subscription-previous"
            onClick={() => setPages(pages.slice(0, -1))}
          >
            {msg.previous}
          </Button>
        )}
        {data?.nextCursor && (
          <Button
            data-testid="devices-subscription-next"
            onClick={() => setPages([...pages, data.nextCursor!])}
          >
            {msg.more}
          </Button>
        )}
      </Stack>
    </Stack>
  );
}
