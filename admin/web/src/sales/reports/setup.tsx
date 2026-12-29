import { useState } from "react";
import { Panel, Stack, Typography } from "@rd/ui";
import { ActionDialog } from "../../forms";
import { Act, Actions, Grid, Input, Issue, Tick, useCopy } from "./fields";
import {
  allowed,
  columnsFor,
  emptyLevel,
  initial,
  reorder,
  type Column,
  type Draft,
  type Level,
  type Options,
} from "./model";
import { Values, type Fail } from "./values";

const replace = <T,>(list: T[], i: number, item: T) => list.map((x, j) => (j === i ? item : x));
const remove = <T,>(list: T[], i: number) => list.filter((_, j) => j !== i);
const choice = (value: string, label: string) => ({ value, label });

function Columns({
  level,
  index,
  columns,
  set,
  last,
  drop,
}: {
  level: Level;
  index: number;
  columns: Column[];
  set: (l: Level) => void;
  last: boolean;
  drop?: () => void;
}) {
  const m = useCopy();
  const root = "config.levels[" + index + "]";
  const names = columns.map((c) => choice(c.key, c.label[m.language]));
  const heading = (item: Level["columns"][number], i: number) =>
    i +
    1 +
    ". " +
    (item.label?.[m.language] || names.find((c) => c.value === item.column)?.label || m.column);
  return (
    <Panel testId={"report-level-" + index} title={m.level + " " + (index + 1)}>
      <Stack spacing={2}>
        <Issue path={root} />
        <Issue path={root + ".columns"} />
        {!last && <Typography>{m.drill}</Typography>}
        <Typography color="text.secondary">{m.optional}</Typography>
        {level.columns.map((item, i) => {
          const path = root + ".columns[" + i + "]";
          const column = columns.find((c) => c.key === item.column);
          const update = (next: typeof item) =>
            set({ ...level, columns: replace(level.columns, i, next) });
          const calc =
            column?.aggregates.map((key) =>
              choice(key, m[key as NonNullable<typeof item.aggregate>] ?? key),
            ) ?? [];
          if (column?.plain) calc.unshift(choice("", m.plain));
          return (
            <Stack
              spacing={1}
              key={i}
              data-testid={"report-column-" + index + "-" + i}
              sx={{ borderBottom: 1, borderColor: "divider", pb: 2 }}
            >
              <Typography variant="subtitle2">{heading(item, i)}</Typography>
              <Issue path={path} />
              <Grid>
                <Input
                  name={path + ".column"}
                  label={m.column}
                  required
                  choices={names}
                  value={item.column}
                  set={(key) => {
                    const c = columns.find((x) => x.key === key)!;
                    update({
                      ...item,
                      column: key,
                      aggregate: c.plain ? undefined : (c.aggregates[0] as typeof item.aggregate),
                    });
                  }}
                />
                <Input
                  name={path + ".aggregate"}
                  label={m.calculation}
                  choices={calc}
                  disabled={!column}
                  value={item.aggregate ?? ""}
                  set={(key) =>
                    update({ ...item, aggregate: (key || undefined) as typeof item.aggregate })
                  }
                />
                {(["en", "hi"] as const).map((lang) => (
                  <Input
                    key={lang}
                    name={path + ".label." + lang}
                    label={lang === "en" ? m.labelEn : m.labelHi}
                    limit={60}
                    value={item.label?.[lang] ?? ""}
                    set={(v) => {
                      const label = { en: "", hi: "", ...item.label, [lang]: v };
                      update({ ...item, label: label.en || label.hi ? label : undefined });
                    }}
                  />
                ))}
              </Grid>
              <Issue path={path + ".label"} />
              <Actions>
                <Act name={path + ".up"} disabled={!i} click={() => set(reorder(level, i, -1))}>
                  {m.up}
                </Act>
                <Act
                  name={path + ".down"}
                  disabled={i === level.columns.length - 1}
                  click={() => set(reorder(level, i, 1))}
                >
                  {m.down}
                </Act>
                <Act name={path + ".remove"} click={() => set(reorder(level, i, 0))}>
                  {m.remove}
                </Act>
              </Actions>
            </Stack>
          );
        })}
        <Issue path={root + ".sort"} />
        {level.sort.map((s, i) => {
          const path = root + ".sort[" + i + "]";
          const update = (item: typeof s) => set({ ...level, sort: replace(level.sort, i, item) });
          return (
            <Grid key={i}>
              <Input
                name={path + ".index"}
                label={m.sortBy + " " + (i + 1)}
                value={String(s.index)}
                choices={level.columns.map((c, j) => choice(String(j), heading(c, j)))}
                set={(v) => update({ ...s, index: Number(v) })}
              />
              <Input
                name={path + ".direction"}
                label={m.direction}
                value={s.direction}
                choices={[choice("asc", m.asc), choice("desc", m.desc)]}
                set={(v) => update({ ...s, direction: v as typeof s.direction })}
              />
              <Act
                name={path + ".remove"}
                click={() => set({ ...level, sort: remove(level.sort, i) })}
              >
                {m.remove}
              </Act>
              <Issue path={path} />
            </Grid>
          );
        })}
        <Actions>
          <Act
            name={root + ".addColumn"}
            disabled={level.columns.length >= 20}
            click={() => set({ ...level, columns: [...level.columns, { column: "" }] })}
          >
            {m.addColumn}
          </Act>
          <Act
            name={root + ".addSort"}
            disabled={!level.columns.length || level.sort.length >= 3}
            click={() => set({ ...level, sort: [...level.sort, { index: 0, direction: "asc" }] })}
          >
            {m.addSort}
          </Act>
          {drop && (
            <Act name={root + ".remove"} click={drop}>
              {m.removeLevel}
            </Act>
          )}
        </Actions>
      </Stack>
    </Panel>
  );
}

type SetupProps = {
  draft: Draft;
  options: Options;
  edit: (patch: Partial<Draft>) => void;
  employeeId?: string;
  fail: Fail;
  readOnly: boolean;
};
export function Setup({ draft, options, edit, employeeId, fail, readOnly }: SetupProps) {
  const m = useCopy();
  const [pending, setPending] = useState("");
  const { config, roleIds } = draft;
  const { dataset, levels, filters, fixedFilters, date } = config;
  const columns = columnsFor(options, dataset);
  const available = allowed(options, dataset, roleIds);
  const update = (patch: Partial<typeof config>) => edit({ config: { ...config, ...patch } });
  const change = (key: string) => {
    edit({ config: initial(key), roleIds: allowed(options, key, roleIds) });
    setPending("");
  };
  const dates = columns.filter((c) => c.type === "date");
  const filterable = columns.filter((c) => c.filter).map((c) => choice(c.key, c.label[m.language]));
  const datePatch = (patch: Partial<NonNullable<typeof date>>) =>
    update({ date: { ...date!, ...patch } });
  return (
    <>
      <Panel title={m.details} testId="report-details">
        <Stack spacing={2}>
          <Issue path="config" />
          <Grid>
            {(["nameEn", "nameHi", "groupEn", "groupHi"] as const).map((k) => (
              <Input
                key={k}
                name={k}
                required
                label={m[k]}
                value={draft[k]}
                limit={80}
                set={(v) => edit({ [k]: v })}
              />
            ))}
            <Input
              name="sort"
              type="number"
              label={m.order}
              value={draft.sort}
              set={(sort) => edit({ sort })}
            />
            <Input
              name="config.dataset"
              required
              label={m.dataset}
              value={dataset}
              choices={options.datasets.map((d) => choice(d.key, d.label[m.language]))}
              set={(key) => (dataset ? setPending(key) : change(key))}
            />
          </Grid>
        </Stack>
      </Panel>
      {pending && (
        <ActionDialog
          testId="report-change"
          title={m.switchData}
          label={m.change}
          destructive
          cancelLabel={m.cancelPickUp}
          close={() => setPending("")}
          submit={async () => change(pending)}
        >
          {() => <Typography>{m.clear}</Typography>}
        </ActionDialog>
      )}
      {dataset && (
        <>
          <Issue path="config.levels" />
          {levels.map((level, i) => (
            <Columns
              key={i}
              level={level}
              index={i}
              columns={columns}
              set={(next) => update({ levels: replace(levels, i, next) })}
              last={i === levels.length - 1}
              drop={levels.length > 1 ? () => update({ levels: remove(levels, i) }) : undefined}
            />
          ))}
          <Actions>
            <Act
              name="addLevel"
              disabled={levels.length >= 3}
              click={() => update({ levels: [...levels, emptyLevel()] })}
            >
              {m.moreLevel}
            </Act>
          </Actions>
          {(["fixedFilters", "filters"] as const).map((kind) => {
            const fixed = kind === "fixedFilters";
            const root = "config." + kind;
            return (
              <Panel
                key={kind}
                title={fixed ? m.fixed : m.asked}
                testId={fixed ? "report-fixed" : "report-asked"}
              >
                <Stack spacing={2}>
                  <Issue path={root} />
                  {config[kind].map(({ column }, i) => {
                    const path = root + "[" + i + "]";
                    const source = columns.find((c) => c.key === column);
                    // A temporary valid definition lets the employee choose values before the draft is complete.
                    const probe = {
                      ...initial(dataset),
                      levels: [
                        {
                          ...emptyLevel(),
                          columns: [
                            {
                              column,
                              aggregate: source?.plain
                                ? undefined
                                : (source?.aggregates[0] as Level["columns"][number]["aggregate"]),
                            },
                          ],
                        },
                      ],
                      filters: [{ column, required: false }],
                      fixedFilters: [],
                      date: null,
                    };
                    return (
                      <Stack
                        key={i}
                        spacing={1}
                        data-testid={"report-filter-" + (fixed ? "fixed" : "asked") + "-" + i}
                      >
                        <Grid>
                          <Input
                            name={path + ".column"}
                            label={m.column}
                            value={column}
                            choices={filterable}
                            required
                            set={(next) =>
                              fixed
                                ? update({
                                    fixedFilters: replace(fixedFilters, i, {
                                      column: next,
                                      value: {},
                                    }),
                                  })
                                : update({
                                    filters: replace(filters, i, { ...filters[i], column: next }),
                                  })
                            }
                          />
                          {!fixed && (
                            <Tick
                              name={path + ".required"}
                              label={m.required}
                              checked={filters[i].required}
                              set={(required) =>
                                update({ filters: replace(filters, i, { column, required }) })
                              }
                            />
                          )}
                          <Act
                            name={path + ".remove"}
                            click={() =>
                              fixed
                                ? update({ fixedFilters: remove(fixedFilters, i) })
                                : update({ filters: remove(filters, i) })
                            }
                          >
                            {m.remove}
                          </Act>
                        </Grid>
                        {fixed && source && (
                          <Values
                            key={[employeeId, column, m.language].join(":")}
                            readOnly={readOnly}
                            path={path + ".value"}
                            column={column}
                            kind={source.filter}
                            money={source.type === "money"}
                            value={fixedFilters[i].value}
                            set={(value) =>
                              update({ fixedFilters: replace(fixedFilters, i, { column, value }) })
                            }
                            target={
                              employeeId
                                ? { config: probe, employeeId, language: m.language }
                                : undefined
                            }
                            fail={(errors) =>
                              fail(
                                Object.fromEntries(
                                  Object.entries(errors).map(([key, code]) => [
                                    key === "employeeId" ? key : path,
                                    code,
                                  ]),
                                ),
                              )
                            }
                          />
                        )}
                        <Issue path={path + ".value"} />
                        <Issue path={path} />
                      </Stack>
                    );
                  })}
                  <Actions>
                    <Act
                      name={root + ".add"}
                      disabled={!filterable.length || config[kind].length >= 10}
                      click={() =>
                        fixed
                          ? update({ fixedFilters: [...fixedFilters, { column: "", value: {} }] })
                          : update({ filters: [...filters, { column: "", required: false }] })
                      }
                    >
                      {m.addFilter}
                    </Act>
                  </Actions>
                </Stack>
              </Panel>
            );
          })}
          <Panel title={m.dateRule} testId="report-date-rule">
            <Issue path="config.date" />
            <Grid>
              <Input
                name="config.date.column"
                label={m.dateColumn}
                choices={[
                  choice("", m.none),
                  ...dates.map((c) => choice(c.key, c.label[m.language])),
                ]}
                value={date?.column ?? ""}
                set={(column) =>
                  update({
                    date: column
                      ? {
                          ...(date ?? {
                            mode: "range",
                            required: false,
                            maxDays: "31",
                            start: null,
                          }),
                          column,
                        }
                      : null,
                  })
                }
              />
              {date && (
                <>
                  <Input
                    name="config.date.mode"
                    label={m.mode}
                    choices={[choice("range", m.range), choice("month", m.month)]}
                    value={date.mode}
                    set={(mode) =>
                      datePatch({
                        mode: mode as typeof date.mode,
                        start: mode === "month" && date.start !== "this_month" ? null : date.start,
                      })
                    }
                  />
                  <Input
                    name="config.date.maxDays"
                    label={m.days}
                    type="number"
                    value={date.maxDays}
                    set={(maxDays) => datePatch({ maxDays })}
                  />
                  <Input
                    name="config.date.start"
                    label={m.start}
                    choices={[
                      choice("", m.none),
                      ...(date.mode === "range"
                        ? [choice("today", m.today), choice("last_7_days", m.last_7_days)]
                        : []),
                      choice("this_month", m.this_month),
                    ]}
                    value={date.start ?? ""}
                    set={(v) => datePatch({ start: (v || null) as typeof date.start })}
                  />
                  <Tick
                    name="config.date.required"
                    label={m.required}
                    checked={date.required}
                    set={(required) => datePatch({ required })}
                  />
                </>
              )}
            </Grid>
          </Panel>
          <Panel title={m.output} testId="report-output">
            <Issue path="config.output" />
            <Actions>
              {(["table", "download", "background"] as const).map((k) => (
                <Tick
                  key={k}
                  name={"config.output." + k}
                  checked={config.output[k]}
                  label={m[k]}
                  set={(on) => update({ output: { ...config.output, [k]: on } })}
                />
              ))}
            </Actions>
          </Panel>
          <Panel title={m.roles} testId="report-roles">
            <Issue path="roleIds" children />
            <Grid>
              {options.roles.map((role, i) => {
                const blocked = !role.datasets.includes(dataset);
                return (
                  <Tick
                    key={role.id}
                    name={"role[" + i + "]"}
                    label={role.name + (blocked ? " · " + m.blocked : "")}
                    checked={roleIds.includes(role.id)}
                    disabled={blocked}
                    set={(on) =>
                      edit({
                        roleIds: on
                          ? [...roleIds, role.id]
                          : roleIds.filter((id) => id !== role.id),
                      })
                    }
                  />
                );
              })}
              {roleIds.some((id) => !options.roles.some((r) => r.id === id)) && (
                <Typography>{m.inactive}</Typography>
              )}
              {available.length !== roleIds.length && (
                <Act name="removeUnavailable" click={() => edit({ roleIds: available })}>
                  {m.removeUnavailable}
                </Act>
              )}
            </Grid>
          </Panel>
        </>
      )}
    </>
  );
}
