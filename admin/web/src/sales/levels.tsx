import { useState } from "react";
import { Checkbox, FormControlLabel } from "@mui/material";
import { Box, Button, Panel, Stack, Typography } from "@rd/ui";
import type { ListHierarchyLevelsApiResponse } from "../api/generated-api";
import { QueryError } from "../forms";
import { salesApi } from "./api";
import {
  reasonError,
  ReasonInput,
  SalesDialog,
  TextInput,
  useSalesMessages,
  missing,
} from "./common";

type Level = ListHierarchyLevelsApiResponse["items"][number];
type Action = { kind: "add" } | { kind: "edit" | "retire"; level: Level } | { kind: "order" };

export function LevelsPanel({ canManage }: { canManage: boolean }) {
  const m = useSalesMessages();
  const levels = salesApi.useListHierarchyLevelsQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const [action, setAction] = useState<Action>();
  // The order being arranged, until it is saved in one request or reset.
  const [order, setOrder] = useState<string[]>();
  const [dragged, setDragged] = useState<string>();

  const items = levels.data?.items ?? [];
  const active = items.filter((level) => level.status === "active").sort((a, b) => a.rank - b.rank);
  const retired = items.filter((level) => level.status === "retired");
  const ids = active.map((level) => level.id);
  const shown = order
    ? [
        ...order.flatMap((id) => active.filter((level) => level.id === id)),
        ...active.filter((level) => !order.includes(level.id)),
      ]
    : active;
  const changed = shown.some((level, index) => level.id !== ids[index]);
  const topId = ids[0];

  function place(id: string, index: number) {
    const next = shown.map((level) => level.id).filter((other) => other !== id);
    next.splice(index, 0, id);
    setOrder(next);
  }

  const flags = (level: Level) =>
    [level.requiresZone && m.requiresZone, level.requiresState && m.requiresState]
      .filter(Boolean)
      .join(" · ");

  return (
    <Panel title={m.levels} description={m.levelsHint} testId="admin-levels">
      {levels.isError ? (
        <QueryError error={levels.error} retry={levels.refetch} testId="admin-levels-error" />
      ) : !levels.data ? (
        <Typography role="status" data-testid="admin-levels-loading">
          {m.loading}
        </Typography>
      ) : (
        <Stack spacing={1.5}>
          {items.length === 0 && (
            <Typography data-testid="admin-levels-empty">{m.noLevels}</Typography>
          )}
          <Stack component="ol" spacing={1} sx={{ pl: 3, m: 0 }}>
            {shown.map((level, index) => (
              <Box
                component="li"
                key={level.id}
                data-testid={`admin-level-row-${level.id}`}
                draggable={canManage}
                onDragStart={(event: React.DragEvent) => {
                  event.dataTransfer?.setData("text/plain", level.id);
                  setDragged(level.id);
                }}
                onDragOver={(event: React.DragEvent) => dragged && event.preventDefault()}
                onDrop={(event: React.DragEvent) => {
                  event.preventDefault();
                  if (dragged) place(dragged, index);
                  setDragged(undefined);
                }}
                onDragEnd={() => setDragged(undefined)}
                sx={{ cursor: canManage ? "grab" : undefined }}
              >
                <Stack direction="row" flexWrap="wrap" alignItems="center" gap={1}>
                  <Box sx={{ flex: "1 1 220px", minWidth: 0, overflowWrap: "anywhere" }}>
                    <Typography fontWeight={600}>{level.label}</Typography>
                    <Typography variant="caption" color="text.secondary">
                      {flags(level)}
                    </Typography>
                  </Box>
                  {canManage && (
                    <>
                      <Button
                        size="small"
                        testId={`admin-level-up-${level.id}`}
                        aria-label={m.moveUp(level.label)}
                        disabled={index === 0}
                        onClick={() => place(level.id, index - 1)}
                      >
                        {m.up}
                      </Button>
                      <Button
                        size="small"
                        testId={`admin-level-down-${level.id}`}
                        aria-label={m.moveDown(level.label)}
                        disabled={index === shown.length - 1}
                        onClick={() => place(level.id, index + 1)}
                      >
                        {m.down}
                      </Button>
                      <Button
                        size="small"
                        variant="outlined"
                        testId={`admin-level-edit-${level.id}`}
                        aria-label={`${m.edit}: ${level.label}`}
                        onClick={() => setAction({ kind: "edit", level })}
                      >
                        {m.edit}
                      </Button>
                      {level.id !== topId && (
                        <Button
                          size="small"
                          variant="outlined"
                          color="error"
                          testId={`admin-level-retire-${level.id}`}
                          aria-label={`${m.retire}: ${level.label}`}
                          onClick={() => setAction({ kind: "retire", level })}
                        >
                          {m.retire}
                        </Button>
                      )}
                    </>
                  )}
                </Stack>
              </Box>
            ))}
          </Stack>
          {retired.map((level) => (
            <Typography
              key={level.id}
              color="text.secondary"
              data-testid={`admin-level-retired-${level.id}`}
            >
              {level.label} · {m.retired}
            </Typography>
          ))}
          {canManage && (
            <Stack direction="row" flexWrap="wrap" gap={1}>
              <Button
                variant="contained"
                testId="admin-level-add"
                onClick={() => setAction({ kind: "add" })}
              >
                {m.addLevel}
              </Button>
              {changed && (
                <>
                  <Button
                    variant="contained"
                    testId="admin-level-order-save"
                    onClick={() => setAction({ kind: "order" })}
                  >
                    {m.saveOrder}
                  </Button>
                  <Button testId="admin-level-order-reset" onClick={() => setOrder(undefined)}>
                    {m.resetOrder}
                  </Button>
                </>
              )}
            </Stack>
          )}
        </Stack>
      )}
      {(action?.kind === "add" || action?.kind === "edit") && (
        <LevelDialog
          level={action.kind === "edit" ? action.level : undefined}
          reload={async () =>
            (await levels.refetch()).data?.items.find(
              (item) => action.kind === "edit" && item.id === action.level.id,
            )
          }
          close={() => setAction(undefined)}
        />
      )}
      {action?.kind === "retire" && (
        <RetireDialog
          level={action.level}
          reload={async () =>
            (await levels.refetch()).data?.items.find((item) => item.id === action.level.id)
          }
          close={() => setAction(undefined)}
        />
      )}
      {action?.kind === "order" && (
        <OrderDialog
          levels={shown}
          reload={async () => (await levels.refetch()).data?.items}
          saved={() => setOrder(undefined)}
          close={() => setAction(undefined)}
        />
      )}
    </Panel>
  );
}

function LevelDialog({
  level,
  reload,
  close,
}: {
  level?: Level;
  reload: () => Promise<Level | undefined>;
  close: () => void;
}) {
  const m = useSalesMessages();
  const [base, setBase] = useState(level);
  const [label, setLabel] = useState(level?.label ?? "");
  const [requiresZone, setZone] = useState(level?.requiresZone ?? true);
  const [requiresState, setState] = useState(level?.requiresState ?? false);
  const [reason, setReason] = useState("");
  const [create] = salesApi.useCreateHierarchyLevelMutation();
  const [update] = salesApi.useUpdateHierarchyLevelMutation();

  function save() {
    const note = reason.trim();
    if (!base)
      return create({
        body: { label: label.trim(), requiresZone, requiresState, reason: note },
      }).unwrap();
    // Only what was changed here is sent, so a reload keeps another person's change.
    return update({
      id: base.id,
      body: {
        ...(label.trim() !== base.label && { label: label.trim() }),
        ...(requiresZone !== base.requiresZone && { requiresZone }),
        ...(requiresState !== base.requiresState && { requiresState }),
        expectedVersion: base.version,
        reason: note,
      },
    }).unwrap();
  }

  async function refresh() {
    const fresh = await reload();
    if (!fresh || !base) return;
    if (label === base.label) setLabel(fresh.label);
    if (requiresZone === base.requiresZone) setZone(fresh.requiresZone);
    if (requiresState === base.requiresState) setState(fresh.requiresState);
    setBase(fresh);
  }

  const flag = (
    name: "requiresZone" | "requiresState",
    checked: boolean,
    set: (value: boolean) => void,
  ) => (
    <FormControlLabel
      label={m[name]}
      control={
        <Checkbox
          data-testid={`admin-level-${name}-box`}
          name={name}
          checked={checked}
          onChange={(event) => set(event.target.checked)}
          inputProps={{ "data-testid": `admin-level-${name}` } as object}
        />
      }
    />
  );

  return (
    <SalesDialog
      testId="admin-level-dialog"
      title={level ? m.editLevel : m.addLevel}
      shown={["label", "reason"]}
      close={close}
      check={() => ({ ...missing({ label: label.trim() }, ["label"]), ...reasonError(reason) })}
      save={save}
      reload={level && refresh}
    >
      {(field) => (
        <>
          <TextInput
            testId="admin-level-label"
            field={field("label")}
            label={m.levelName}
            required
            maxLength={80}
            value={label}
            onChange={setLabel}
          />
          {flag("requiresZone", requiresZone, setZone)}
          {flag("requiresState", requiresState, setState)}
          <ReasonInput
            testId="admin-level-reason"
            field={field}
            value={reason}
            onChange={setReason}
          />
        </>
      )}
    </SalesDialog>
  );
}

function RetireDialog({
  level,
  reload,
  close,
}: {
  level: Level;
  reload: () => Promise<Level | undefined>;
  close: () => void;
}) {
  const m = useSalesMessages();
  const [version, setVersion] = useState(level.version);
  const [reason, setReason] = useState("");
  const [retire] = salesApi.useRetireHierarchyLevelMutation();
  return (
    <SalesDialog
      testId="admin-level-retire-dialog"
      title={`${m.retire}: ${level.label}`}
      label={m.retire}
      destructive
      shown={["reason"]}
      close={close}
      check={() => reasonError(reason)}
      save={() =>
        retire({ id: level.id, body: { expectedVersion: version, reason: reason.trim() } }).unwrap()
      }
      reload={async () => {
        const fresh = await reload();
        if (fresh) setVersion(fresh.version);
      }}
    >
      {(field) => (
        <>
          <Typography>{m.retireBody}</Typography>
          <ReasonInput
            testId="admin-level-retire-reason"
            field={field}
            value={reason}
            onChange={setReason}
          />
        </>
      )}
    </SalesDialog>
  );
}

function OrderDialog({
  levels,
  reload,
  saved,
  close,
}: {
  levels: Level[];
  reload: () => Promise<Level[] | undefined>;
  saved: () => void;
  close: () => void;
}) {
  const m = useSalesMessages();
  const [items, setItems] = useState(() =>
    levels.map(({ id, version }) => ({ id, expectedVersion: version })),
  );
  const [reason, setReason] = useState("");
  const [reorder] = salesApi.useReorderHierarchyLevelsMutation();
  return (
    <SalesDialog
      testId="admin-level-order-dialog"
      title={m.saveOrder}
      shown={["reason"]}
      close={close}
      check={() => reasonError(reason)}
      save={async () => {
        await reorder({ body: { items, reason: reason.trim() } }).unwrap();
        saved();
      }}
      reload={async () => {
        const fresh = await reload();
        if (!fresh) return;
        const active = fresh.filter((level) => level.status === "active");
        const version = new Map(active.map((level) => [level.id, level.version]));
        const kept = items.filter((item) => version.has(item.id)).map((item) => item.id);
        const added = active.filter((level) => !kept.includes(level.id)).map((level) => level.id);
        setItems([...kept, ...added].map((id) => ({ id, expectedVersion: version.get(id)! })));
      }}
    >
      {(field) => (
        <>
          <Typography>{m.orderBody}</Typography>
          <Typography data-testid="admin-level-order-preview">
            {levels.map((level) => level.label).join(" → ")}
          </Typography>
          <ReasonInput
            testId="admin-level-order-reason"
            field={field}
            value={reason}
            onChange={setReason}
          />
        </>
      )}
    </SalesDialog>
  );
}
