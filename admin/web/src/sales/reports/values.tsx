import { useEffect, useRef, useState } from "react";
import { SearchSelect, Stack, Typography } from "@rd/ui";
import { api } from "../../api/generated-api";
import { useAdminDispatch } from "../../store";
import { problem } from "../common";
import { Act, Actions, Grid, Input, Issue, Tick, id, useCopy, type Choice } from "./fields";
import type { Column, Config, Entry, Errors } from "./model";

export type Target = { config: Config; employeeId: string; language: "hi" | "en" };
export type Fail = (errors: Errors) => void;

// A preview belongs to one mounted setup. Do not keep responses in the API cache.
export function usePreviewRequest(fail: Fail) {
  const [busy, setBusy] = useState(false);
  const active = useRef<{ abort: () => void }>();
  useEffect(
    () => () => {
      active.current?.abort();
      active.current = undefined;
    },
    [],
  );
  async function request<T>(
    start: () => { abort: () => void; unwrap: () => Promise<T> },
    done: (data: T) => void,
    replace = false,
  ) {
    if (active.current && !replace) return;
    active.current?.abort();
    setBusy(true);
    const task = start();
    active.current = task;
    try {
      const data = await task.unwrap();
      if (active.current === task) done(data);
    } catch (error) {
      if (active.current === task) fail(problem(error).fieldErrors);
    } finally {
      if (active.current === task) {
        active.current = undefined;
        setBusy(false);
      }
    }
  }
  return { busy, request };
}

type Props = {
  path: string;
  kind: Column["filter"];
  money: boolean;
  value: Entry;
  set: (entry: Entry) => void;
  target?: Target;
  column: string;
  options?: Choice[];
  fail: Fail;
  readOnly?: boolean;
};
export function Values({
  path,
  kind,
  money,
  value,
  set,
  target,
  column,
  options,
  fail,
  readOnly,
}: Props) {
  const m = useCopy();
  const dispatch = useAdminDispatch();
  const [choices, setChoices] = useState<Choice[]>();
  const [labels, setLabels] = useState<Choice[]>([]);
  const { busy, request } = usePreviewRequest(fail);
  if (kind === "text")
    return (
      <Input
        name={path + ".text"}
        label={m.value}
        limit={100}
        value={value.text ?? ""}
        set={(text) => set({ text })}
      />
    );
  if (kind === "number")
    return (
      <Grid>
        {(["min", "max"] as const).map((key) => (
          <Input
            key={key}
            name={path + "." + key}
            label={m[key] + (money ? " (₹)" : "")}
            value={value[key] ?? ""}
            set={(v) => set({ ...value, [key]: v })}
          />
        ))}
      </Grid>
    );
  const selected = value.values ?? [];
  const items = kind === "lookup" ? choices : (options ?? choices);
  const change = (v: string, on: boolean) =>
    set({ values: on ? [...selected, v] : selected.filter((k) => k !== v) });
  const lookup = (search: string) => {
    if (target)
      void request(
        () =>
          dispatch(
            api.endpoints.previewAdminReportLookup.initiate(
              {
                body: {
                  config: target.config,
                  employeeId: target.employeeId,
                  filter: column,
                  search,
                },
              },
              { track: false },
            ),
          ),
        (result) => setChoices(result.items),
        true,
      );
  };
  const load = () => {
    if (target)
      void request(
        () =>
          dispatch(
            api.endpoints.previewAdminReportDefinition.initiate({ body: target }, { track: false }),
          ),
        (view) => setChoices(view.filters.find((f) => f.key === column)?.options ?? []),
      );
  };
  return (
    <Stack spacing={1}>
      {!readOnly &&
        (!target ? (
          <Typography data-testid={id(path + ".hint")}>{m.pickFirst}</Typography>
        ) : kind === "lookup" ? (
          <SearchSelect<Choice>
            testId={id(path + ".lookup")}
            label={m.searchValue}
            value={null}
            options={(choices ?? []).filter((x) => !selected.includes(x.value))}
            getOptionKey={(x) => x.value}
            getOptionLabel={(x) => x.label}
            onSearch={lookup}
            loading={busy}
            noOptionsText={m.noChoices}
            disabled={selected.length >= 50}
            maxLength={100}
            onChange={(item) => {
              if (item) {
                setLabels([...labels, item]);
                change(item.value, true);
              }
            }}
          />
        ) : !items ? (
          <Actions>
            <Act name={path + ".choices"} disabled={busy} click={load}>
              {busy ? m.loading : m.options}
            </Act>
          </Actions>
        ) : items.length === 0 ? (
          <Typography data-testid={id(path + ".empty")}>{m.noChoices}</Typography>
        ) : null)}
      <Actions>
        {selected.map((v, i) => (
          <Tick
            key={v}
            name={path + ".selected[" + i + "]"}
            label={[...labels, ...(items ?? [])].find((x) => x.value === v)?.label ?? v}
            checked
            set={() => change(v, false)}
          />
        ))}
        {kind === "select" &&
          items?.map(
            (item, i) =>
              !selected.includes(item.value) && (
                <Tick
                  key={item.value}
                  name={path + ".option[" + i + "]"}
                  label={item.label}
                  checked={false}
                  disabled={selected.length >= 50}
                  set={() => change(item.value, true)}
                />
              ),
          )}
      </Actions>
      <Issue path={path + ".values"} children />
    </Stack>
  );
}
