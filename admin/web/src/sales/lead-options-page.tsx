import { Checkbox, FormControlLabel } from "@mui/material";
import { useState } from "react";
import { Alert, Box, Button, Panel, Stack, StatusBadge, Typography } from "@rd/ui";
import {
  useAddAdminLeadOptionItemMutation,
  useListAdminLeadOptionHistoryQuery,
  useListAdminLeadOptionsQuery,
  useReorderAdminLeadOptionItemsMutation,
  useUpdateAdminLeadOptionItemMutation,
  type ListAdminLeadOptionsApiResponse,
} from "../api/generated-api";
import { QueryError } from "../forms";
import { salesMessages } from "./messages";
import { reasonError, ReasonInput, SalesDialog, TextInput, useSalesMessages } from "./common";

type OptionList = ListAdminLeadOptionsApiResponse["lists"][number];
type OptionItem = OptionList["items"][number];

const overdueOutcome = "overdueCallOutcomeData";

function NextDateOption({ checked, set }: { checked: boolean; set: (value: boolean) => void }) {
  const m = useSalesMessages();
  return (
    <FormControlLabel
      sx={{ minHeight: 44 }}
      label={m.requiresNextDate}
      control={
        <Checkbox
          data-testid="sales-lead-options-next-date-box"
          checked={checked}
          onChange={(e) => set(e.target.checked)}
          inputProps={{ "data-testid": "sales-lead-options-next-date" } as object}
        />
      }
    />
  );
}

type DialogState =
  | { kind: "add"; list: OptionList }
  | { kind: "edit"; list: OptionList; item: OptionItem }
  | { kind: "toggle"; list: OptionList; item: OptionItem }
  | { kind: "history"; list: OptionList };

export default function LeadOptionsPage() {
  const m = useSalesMessages();
  const options = useListAdminLeadOptionsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [reorder] = useReorderAdminLeadOptionItemsMutation();
  const [dialog, setDialog] = useState<DialogState>();
  const [notice, setNotice] = useState<string>();

  async function moveItem(list: OptionList, index: number, delta: -1 | 1) {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= list.items.length) return;
    const next = [...list.items];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved!);
    await reorder({
      listKey: list.key,
      body: {
        orderedIds: next.map((i) => i.id),
        reason: salesMessages.reorderReason,
      },
    }).unwrap();
    await options.refetch();
    setNotice(m.orderUpdated);
  }

  return (
    <Stack spacing={2} data-testid="admin-lead-options">
      <Typography component="h1" variant="h1">
        {m.leadOptions}
      </Typography>
      <Typography color="text.secondary">{m.leadHint}</Typography>
      {notice && (
        <Alert severity="success" data-testid="admin-lead-options-notice">
          {notice}
        </Alert>
      )}
      {options.isError ? (
        <QueryError
          error={options.error}
          retry={options.refetch}
          testId="admin-lead-options-error"
        />
      ) : !options.data ? (
        <Typography role="status" data-testid="admin-lead-options-loading">
          {m.loading}
        </Typography>
      ) : (
        <Stack spacing={3}>
          {options.data.lists.map((list) => (
            <Panel
              key={list.key}
              title={m.optionLabel(list)}
              testId={`admin-lead-options-list-${list.key}`}
            >
              <Stack spacing={2}>
                <Stack direction="row" spacing={1}>
                  <Button
                    size="small"
                    variant="contained"
                    testId={`admin-lead-options-add-${list.key}`}
                    onClick={() => {
                      setNotice(undefined);
                      setDialog({ kind: "add", list });
                    }}
                  >
                    {m.addOption}
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    testId={`admin-lead-options-history-${list.key}`}
                    onClick={() => setDialog({ kind: "history", list })}
                  >
                    {m.history}
                  </Button>
                </Stack>
                {list.items.map((item, idx) => (
                  <Stack
                    key={item.id}
                    direction="row"
                    flexWrap="wrap"
                    alignItems="center"
                    gap={1.5}
                    data-testid={`admin-lead-options-row-${list.key}-${item.value}`}
                  >
                    <Box sx={{ flex: "1 1 240px", minWidth: 0 }}>
                      <Typography fontWeight={600}>{item.labelEn}</Typography>
                      <Typography lang="hi" variant="body2">
                        {item.labelHi || "—"}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        {item.value} · #{item.sort}
                      </Typography>
                    </Box>
                    {list.key === overdueOutcome && item.requiresNextDate && (
                      <Typography data-testid={`sales-lead-options-next-date-${item.id}`}>
                        {m.requiresNextDate}
                      </Typography>
                    )}
                    <StatusBadge
                      status={item.status === "active" ? "success" : "failed"}
                      label={item.status === "active" ? m.active : m.disabled}
                    />
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={idx === 0}
                      testId={`admin-lead-options-up-${list.key}-${item.value}`}
                      onClick={() => void moveItem(list, idx, -1)}
                    >
                      {m.up}
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      disabled={idx === list.items.length - 1}
                      testId={`admin-lead-options-down-${list.key}-${item.value}`}
                      onClick={() => void moveItem(list, idx, 1)}
                    >
                      {m.down}
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      testId={`admin-lead-options-edit-${list.key}-${item.value}`}
                      onClick={() => {
                        setNotice(undefined);
                        setDialog({ kind: "edit", list, item });
                      }}
                    >
                      {m.rename}
                    </Button>
                    <Button
                      size="small"
                      variant="outlined"
                      color={item.status === "active" ? "error" : "primary"}
                      testId={`admin-lead-options-toggle-${list.key}-${item.value}`}
                      onClick={() => {
                        setNotice(undefined);
                        setDialog({ kind: "toggle", list, item });
                      }}
                    >
                      {item.status === "active" ? m.disable : m.enable}
                    </Button>
                  </Stack>
                ))}
              </Stack>
            </Panel>
          ))}
        </Stack>
      )}

      {dialog?.kind === "add" && (
        <AddOptionDialog
          list={dialog.list}
          close={() => setDialog(undefined)}
          done={async () => {
            await options.refetch();
            setDialog(undefined);
            setNotice(m.optionAdded);
          }}
        />
      )}
      {dialog?.kind === "edit" && (
        <EditOptionDialog
          list={dialog.list}
          item={dialog.item}
          close={() => setDialog(undefined)}
          done={async () => {
            await options.refetch();
            setDialog(undefined);
            setNotice(m.optionUpdated);
          }}
        />
      )}
      {dialog?.kind === "toggle" && (
        <ToggleOptionDialog
          list={dialog.list}
          item={dialog.item}
          close={() => setDialog(undefined)}
          done={async () => {
            await options.refetch();
            setDialog(undefined);
            setNotice(dialog.item.status === "active" ? m.optionDisabled : m.optionEnabled);
          }}
        />
      )}
      {dialog?.kind === "history" && (
        <HistoryDialog list={dialog.list} close={() => setDialog(undefined)} />
      )}
    </Stack>
  );
}

function AddOptionDialog({
  list,
  close,
  done,
}: {
  list: OptionList;
  close: () => void;
  done: () => Promise<void>;
}) {
  const m = useSalesMessages();
  const [value, setValue] = useState("");
  const [labelEn, setLabelEn] = useState("");
  const [labelHi, setLabelHi] = useState("");
  const [reason, setReason] = useState("");
  const [requiresNextDate, setRequiresNextDate] = useState(false);
  const [addItem] = useAddAdminLeadOptionItemMutation();

  return (
    <SalesDialog
      testId="admin-lead-options-add-dialog"
      title={m.addTo(m.optionLabel(list))}
      label={m.add}
      shown={["value", "labelEn", "labelHi", "reason"]}
      close={close}
      check={() => ({
        ...(!/^[a-z0-9_]{1,64}$/.test(value.trim()) && { value: "FIELD_INVALID" }),
        ...(!labelEn.trim() && { labelEn: "FIELD_REQUIRED" }),
        ...reasonError(reason),
      })}
      save={async () => {
        await addItem({
          listKey: list.key,
          body: {
            value: value.trim(),
            labelEn: labelEn.trim(),
            labelHi: labelHi.trim(),
            ...(list.key === overdueOutcome && { requiresNextDate }),
            reason: reason.trim(),
          },
        }).unwrap();
        await done();
      }}
    >
      {(field) => (
        <>
          <TextInput
            testId="admin-lead-options-value-input"
            field={field("value")}
            label={m.optionCode}
            required
            value={value}
            onChange={setValue}
          />
          <TextInput
            testId="admin-lead-options-label-en-input"
            field={field("labelEn")}
            label={m.englishLabel}
            required
            value={labelEn}
            onChange={setLabelEn}
          />
          <TextInput
            testId="admin-lead-options-label-hi-input"
            field={field("labelHi")}
            label={m.hindiLabel}
            value={labelHi}
            onChange={setLabelHi}
          />
          {list.key === overdueOutcome && (
            <NextDateOption checked={requiresNextDate} set={setRequiresNextDate} />
          )}
          <ReasonInput
            testId="admin-lead-options-add-reason"
            field={field}
            value={reason}
            onChange={setReason}
          />
        </>
      )}
    </SalesDialog>
  );
}

function EditOptionDialog({
  list,
  item,
  close,
  done,
}: {
  list: OptionList;
  item: OptionItem;
  close: () => void;
  done: () => Promise<void>;
}) {
  const m = useSalesMessages();
  const [labelEn, setLabelEn] = useState(item.labelEn);
  const [labelHi, setLabelHi] = useState(item.labelHi);
  const [reason, setReason] = useState("");
  const [requiresNextDate, setRequiresNextDate] = useState(item.requiresNextDate);
  const [updateItem] = useUpdateAdminLeadOptionItemMutation();

  return (
    <SalesDialog
      testId="admin-lead-options-edit-dialog"
      title={`${m.rename}: ${item.value}`}
      label={m.save}
      shown={["labelEn", "labelHi", "reason"]}
      close={close}
      check={() => ({
        ...(!labelEn.trim() && { labelEn: "FIELD_REQUIRED" }),
        ...reasonError(reason),
      })}
      save={async () => {
        await updateItem({
          listKey: list.key,
          itemId: item.id,
          body: {
            labelEn: labelEn.trim(),
            labelHi: labelHi.trim(),
            ...(list.key === overdueOutcome && { requiresNextDate }),
            reason: reason.trim(),
          },
        }).unwrap();
        await done();
      }}
    >
      {(field) => (
        <>
          <TextInput
            testId="admin-lead-options-edit-label-en"
            field={field("labelEn")}
            label={m.englishLabel}
            required
            value={labelEn}
            onChange={setLabelEn}
          />
          <TextInput
            testId="admin-lead-options-edit-label-hi"
            field={field("labelHi")}
            label={m.hindiLabel}
            value={labelHi}
            onChange={setLabelHi}
          />
          {list.key === overdueOutcome && (
            <NextDateOption checked={requiresNextDate} set={setRequiresNextDate} />
          )}
          <ReasonInput
            testId="admin-lead-options-edit-reason"
            field={field}
            value={reason}
            onChange={setReason}
          />
        </>
      )}
    </SalesDialog>
  );
}

function ToggleOptionDialog({
  list,
  item,
  close,
  done,
}: {
  list: OptionList;
  item: OptionItem;
  close: () => void;
  done: () => Promise<void>;
}) {
  const m = useSalesMessages();
  const nextStatus = item.status === "active" ? "disabled" : "active";
  const [reason, setReason] = useState("");
  const [updateItem] = useUpdateAdminLeadOptionItemMutation();

  return (
    <SalesDialog
      testId="admin-lead-options-toggle-dialog"
      title={`${nextStatus === "disabled" ? m.disable : m.enable}: ${m.optionLabel(item)}`}
      label={nextStatus === "disabled" ? m.disable : m.enable}
      destructive={nextStatus === "disabled"}
      shown={["reason"]}
      close={close}
      check={() => reasonError(reason)}
      save={async () => {
        await updateItem({
          listKey: list.key,
          itemId: item.id,
          body: {
            status: nextStatus,
            reason: reason.trim(),
          },
        }).unwrap();
        await done();
      }}
    >
      {(field) => (
        <>
          <Typography>{nextStatus === "disabled" ? m.disableHint : m.enableHint}</Typography>
          <ReasonInput
            testId="admin-lead-options-toggle-reason"
            field={field}
            value={reason}
            onChange={setReason}
          />
        </>
      )}
    </SalesDialog>
  );
}

function HistoryDialog({ list, close }: { list: OptionList; close: () => void }) {
  const m = useSalesMessages();
  const changes: Record<string, string> = {
    item_added: m.optionAdded,
    item_status_changed: m.optionStatus,
    item_reordered: m.orderUpdated,
    item_updated: m.optionUpdated,
  };
  const history = useListAdminLeadOptionHistoryQuery({ listKey: list.key });

  return (
    <SalesDialog
      testId="admin-lead-options-history-dialog"
      title={`${m.history}: ${m.optionLabel(list)}`}
      label={m.close}
      shown={[]}
      close={close}
      check={() => ({})}
      save={async () => {
        close();
      }}
    >
      {() => (
        <Stack spacing={1.5}>
          {history.isError ? (
            <QueryError
              error={history.error}
              retry={history.refetch}
              testId="admin-lead-options-history-error"
            />
          ) : !history.data ? (
            <Typography role="status">{m.loading}</Typography>
          ) : history.data.items.length === 0 ? (
            <Typography>{m.noChanges}</Typography>
          ) : (
            history.data.items.map((entry) => (
              <Box key={entry.id} data-testid={`admin-lead-options-history-row-${entry.id}`}>
                <Typography fontWeight={600}>
                  {changes[entry.kind] ?? entry.kind} · {entry.createdAt}
                </Typography>
                {entry.reason && (
                  <Typography variant="body2" color="text.secondary">
                    {entry.reason === salesMessages.reorderReason ? m.reorderReason : entry.reason}
                  </Typography>
                )}
              </Box>
            ))
          )}
        </Stack>
      )}
    </SalesDialog>
  );
}
