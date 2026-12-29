import type {
  GetAdminReportApiResponse,
  GetAdminReportOptionsApiResponse,
} from "../../api/generated-api";

export type Detail = GetAdminReportApiResponse;
export type Version = Detail["latest"];
export type Options = GetAdminReportOptionsApiResponse;
export type Column = Options["datasets"][number]["columns"][number];
export type Config = NonNullable<Version["config"]>;
export type Level = Config["levels"][number];
export type Errors = Record<string, string>;
type Value = Config["fixedFilters"][number]["value"];
export type Entry = { text?: string; min?: string; max?: string; values?: string[] };
export type Draft = Pick<Version, "nameEn" | "nameHi" | "groupEn" | "groupHi" | "roleIds"> & {
  sort: string;
  config: Omit<Config, "fixedFilters" | "date"> & {
    fixedFilters: { column: string; value: Entry }[];
    date: (Omit<NonNullable<Config["date"]>, "maxDays"> & { maxDays: string }) | null;
  };
};

export const emptyLevel = (): Level => ({ columns: [], sort: [] });
export const initial = (dataset: string): Draft["config"] => ({
  dataset,
  levels: [emptyLevel()],
  filters: [],
  fixedFilters: [],
  date: null,
  output: { table: true, download: false, background: false },
});
export const columnsFor = (options: Options, dataset: string) =>
  options.datasets.find((d) => d.key === dataset)?.columns ?? [];
export const allowed = (options: Options, dataset: string, ids: string[]) =>
  ids.filter((id) => options.roles.some((r) => r.id === id && r.datasets.includes(dataset)));

export function rupees(paise: string) {
  const digits = paise.replace(/^-/, "").padStart(3, "0");
  return (paise.startsWith("-") ? "-" : "") + digits.slice(0, -2) + "." + digits.slice(-2);
}

export function draftOf(options: Options, version?: Version): Draft {
  const config = version?.config;
  const columns = columnsFor(options, config?.dataset ?? "");
  return {
    nameEn: version?.nameEn ?? "",
    nameHi: version?.nameHi ?? "",
    groupEn: version?.groupEn ?? "",
    groupHi: version?.groupHi ?? "",
    sort: String(version?.sort ?? 0),
    roleIds: version?.roleIds ?? [],
    config: config
      ? {
          ...config,
          date: config.date ? { ...config.date, maxDays: String(config.date.maxDays) } : null,
          fixedFilters: config.fixedFilters.map(({ column, value }) => {
            const money = columns.find((c) => c.key === column)?.type === "money";
            const display = (n?: number) =>
              n === undefined ? undefined : money ? rupees(String(n)) : String(n);
            return {
              column,
              value: { ...value, min: display(value.min), max: display(value.max) },
            };
          }),
        }
      : initial(""),
  };
}

export function parseValue(entry: Entry, money: boolean, path: string, errors: Errors): Value {
  const value: Value = {};
  if (entry.text?.trim()) value.text = entry.text.trim();
  if (entry.values?.length) value.values = entry.values;
  for (const key of ["min", "max"] as const) {
    const input = entry[key]?.trim();
    if (!input) continue;
    const [whole, fraction = ""] = input.split(".");
    const amount = Number(money ? whole + fraction.padEnd(2, "0") : whole);
    if (!(money ? /^\d+(?:\.\d{1,2})?$/ : /^\d+$/).test(input) || !Number.isSafeInteger(amount))
      errors[path + "." + key] = money ? "amountError" : "FIELD_WHOLE_NUMBER";
    else value[key] = amount;
  }
  return value;
}

export function prepare(draft: Draft, options: Options, errors: Errors): Config {
  const { config } = draft;
  const columns = columnsFor(options, config.dataset);
  if (!config.dataset) errors["config.dataset"] = "FIELD_REQUIRED";
  config.levels.forEach(({ columns }, i) => {
    const root = "config.levels[" + i + "].columns";
    if (!columns.length) errors[root] = "FIELD_REQUIRED";
    columns.forEach(({ label, column }, j) => {
      const path = root + "[" + j + "]";
      if (!column) errors[path + ".column"] = "FIELD_REQUIRED";
      if (label)
        for (const lang of ["en", "hi"] as const)
          if (!label[lang].trim()) errors[path + ".label." + lang] = "FIELD_REQUIRED";
    });
  });
  const days = Number(config.date?.maxDays);
  if (config.date && (!Number.isInteger(days) || days < 1 || days > 366))
    errors["config.date.maxDays"] = "FIELD_OUT_OF_RANGE";
  config.filters.forEach(({ column }, i) => {
    if (!column) errors["config.filters[" + i + "].column"] = "FIELD_REQUIRED";
  });
  if (!Object.values(config.output).some(Boolean))
    errors["config.output"] = "FIELD_REPORT_OUTPUT_REQUIRED";
  return {
    ...config,
    date: config.date ? { ...config.date, maxDays: days } : null,
    fixedFilters: config.fixedFilters.map(({ column, value }, i) => {
      const path = "config.fixedFilters[" + i + "]";
      const parsed = parseValue(
        value,
        columns.find((c) => c.key === column)?.type === "money",
        path + ".value",
        errors,
      );
      if (!column) errors[path + ".column"] = "FIELD_REQUIRED";
      else if (
        !Object.keys(parsed).length &&
        !errors[path + ".value.min"] &&
        !errors[path + ".value.max"]
      )
        errors[path] = "FIELD_REPORT_FILTER_NOT_ALLOWED";
      return { column, value: parsed };
    }),
  };
}

// Sorts refer to positions. Keep them attached to the same column when it moves.
export function reorder(level: Level, index: number, delta: number): Level {
  const columns = [...level.columns];
  const [item] = columns.splice(index, 1);
  if (delta) columns.splice(index + delta, 0, item);
  return {
    columns,
    sort: level.sort
      .map((s) => ({ ...s, index: columns.indexOf(level.columns[s.index]) }))
      .filter((s) => s.index >= 0),
  };
}
