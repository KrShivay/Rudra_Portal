import { describe, expect, it } from "vitest";
import {
  compileLookup,
  compileReport,
  describeDatasets,
  describeReport,
  REPORT_DATASETS,
  reportConfigSchema,
  reportDateDefault,
  ReportInputError,
  reportRows,
} from "../src/sales-reports.js";

const scope = { visibleEmployeeIds: "<visible>", salesClientId: "client" };
const page = { limit: 20, offset: 0 };
const base = {
  dataset: "leads",
  levels: [
    {
      columns: [{ column: "employee" }, { column: "count", aggregate: "count" }],
      sort: [{ index: 1, direction: "desc" }],
    },
    { columns: [{ column: "shop_name" }, { column: "status" }] },
  ],
  filters: [{ column: "status" }, { column: "city", required: true }, { column: "shop_name" }],
  date: { column: "submitted_on", mode: "range", required: true, maxDays: 31, start: "this_month" },
};
const parse = (change: object = {}) => reportConfigSchema.parse({ ...base, ...change });
const problems = (change: object) => {
  const result = reportConfigSchema.safeParse({ ...base, ...change });
  return result.success ? [] : result.error.issues.map((i) => i.message);
};
const good = {
  filters: { city: { values: ["Pune"] } },
  date: { from: "2026-12-01", to: "2026-12-31" },
};
const problem = (config: ReturnType<typeof parse>, input: object) => {
  try {
    compileReport(config, input, scope, page);
  } catch (error) {
    if (error instanceof ReportInputError) return `${error.field}: ${error.problem}`;
    throw error;
  }
  return null;
};

describe("sales report config", () => {
  it("accepts a drill-down report and fills the defaults", () => {
    const config = parse();
    expect(config.output).toEqual({ table: true, download: false, background: false });
    expect(config.levels[1]!.sort).toEqual([]);
  });

  it.each([
    [
      "a column that is not listed",
      { levels: [{ columns: [{ column: "rmn" }] }] },
      "unknown_column",
    ],
    [
      "an inherited property",
      { levels: [{ columns: [{ column: "constructor" }] }] },
      "unknown_column",
    ],
    ["a data set that is not listed", { dataset: "employees" }, "unknown_dataset"],
    ["an inherited data set", { dataset: "constructor" }, "unknown_dataset"],
    [
      "an aggregate that does not fit",
      { levels: [{ columns: [{ column: "status", aggregate: "sum" }] }] },
      "aggregate_not_allowed",
    ],
    [
      "a count without its aggregate",
      { levels: [{ columns: [{ column: "count" }] }] },
      "aggregate_required",
    ],
    [
      "a drill-down without groups",
      { levels: [{ columns: [{ column: "shop_name" }] }, base.levels[1]] },
      "drill_needs_groups",
    ],
    [
      "a filter on a column without one",
      { filters: [{ column: "mobile_masked" }] },
      "filter_not_allowed",
    ],
    [
      "a fixed value that does not exist",
      { fixedFilters: [{ column: "status", value: { values: ["gone"] } }] },
      "unknown_value",
    ],
    [
      "a fixed filter of the wrong kind",
      { fixedFilters: [{ column: "status", value: { text: "new" } }] },
      "filter_not_allowed",
    ],
    ["a date on another column type", { date: { ...base.date, column: "status" } }, "not_a_date"],
    [
      "no output",
      { output: { table: false, download: false, background: false } },
      "output_required",
    ],
    [
      "a sort outside the columns",
      { levels: [{ columns: [{ column: "status" }], sort: [{ index: 1, direction: "asc" }] }] },
      "unknown_column",
    ],
  ])("refuses %s", (_, change, message) => {
    expect(problems(change)).toContain(message);
  });

  it("refuses SQL and unknown keys", () => {
    expect(problems({ levels: [{ columns: [{ column: "status) or (1=1" }] }] })).not.toEqual([]);
    expect(problems({ sql: "select 1" })).not.toEqual([]);
    expect(problems({ levels: [{ columns: [{ column: "status", expr: "l.rmn" }] }] })).not.toEqual(
      [],
    );
  });

  it("never offers SQL to the builder", () => {
    const text = JSON.stringify(describeDatasets());
    expect(text).not.toMatch(/expr|sales\.employees|l\.rmn|e\.full_name/);
    expect(describeDatasets().map((d) => d.key)).toEqual(Object.keys(REPORT_DATASETS));
  });
});

describe("sales report SQL", () => {
  it("starts every data set with the visibility rule and binds every value", () => {
    for (const [dataset, { columns }] of Object.entries(REPORT_DATASETS)) {
      const names = Object.keys(columns).filter((c) => c !== "count");
      const config = reportConfigSchema.parse({
        dataset,
        levels: [{ columns: names.map((column) => ({ column })) }],
      });
      const { strings, values } = compileReport(config, {}, scope, page);
      expect(strings).toHaveLength(values.length + 1);
      const text = strings.join("?");
      expect(text).toMatch(/ where [a-z._]*id in \?/);
      // Once for the rows and once so a manager above the viewer stays unnamed.
      expect(values.filter((v) => v === "<visible>")).toHaveLength(2);
      expect(text).not.toContain(":visible");
      expect(text).not.toContain(":salesClientId");
    }
  });

  it("keeps request text out of the statement", () => {
    const evil = "x' or 1=1 --";
    const { strings, values } = compileReport(
      parse(),
      {
        ...good,
        filters: { city: { values: [evil] }, shop_name: { text: "50%_\\" } },
        path: [JSON.stringify([evil])],
      },
      scope,
      page,
    );
    expect(strings.join("")).not.toContain("1=1");
    expect(values.filter((v) => v === evil)).toHaveLength(2);
    expect(values).toContain("%50\\%\\_\\\\%");
    expect(values).toEqual(
      expect.arrayContaining(["2026-12-01T00:00:00+05:30", "2027-01-01T00:00:00+05:30"]),
    );
  });

  it("groups people by ID, not by name, and orders pages completely", () => {
    const text = compileReport(parse(), good, scope, page).strings.join("?");
    expect(text).toContain("group by e.id, e.full_name");
    expect(text).toContain("order by 2 desc nulls last, (e.id)::text");
    const detail = compileReport(parse(), { ...good, path: ['["a"]'] }, scope, page).strings.join(
      "?",
    );
    expect(detail).toContain("(e.id)::text is not distinct from ?::text");
    expect(detail).toContain("order by l.id");
  });

  it.each([
    ["a missing required filter", { date: good.date }, "filters.city: required"],
    [
      "a filter the report does not have",
      { ...good, filters: { zone: { values: ["North"] } } },
      "filters.zone: not_allowed",
    ],
    [
      "a value outside the list",
      { ...good, filters: { ...good.filters, status: { values: ["gone"] } } },
      "filters.status: unknown_value",
    ],
    ["a missing date", { filters: good.filters }, "date: required"],
    ["32 days", { ...good, date: { from: "2026-12-01", to: "2027-01-01" } }, "date: too_long"],
    [
      "reversed dates",
      { ...good, date: { from: "2026-12-02", to: "2026-12-01" } },
      "date: reversed_range",
    ],
    ["a month in a range report", { ...good, date: { month: "2026-12" } }, "date: invalid_date"],
    ["a broken row key", { ...good, path: ["{}"] }, "path: invalid_key"],
    ["a row key of another size", { ...good, path: ['["a","b"]'] }, "path: invalid_key"],
    ["a level that does not exist", { ...good, path: ['["a"]', '["b"]'] }, "path: too_deep"],
  ])("refuses %s", (_, input, expected) => {
    expect(problem(parse(), input)).toBe(expected);
  });

  it("covers a whole month and allows 31 days", () => {
    const month = parse({ date: { ...base.date, mode: "month" } });
    const { values } = compileReport(month, { ...good, date: { month: "2026-12" } }, scope, page);
    expect(values).toContain("2027-01-01T00:00:00+05:30");
    expect(problem(parse(), good)).toBeNull();
  });

  it("looks up only filters of that kind", () => {
    const { strings, values } = compileLookup(parse(), "city", "pu", scope);
    expect(strings.join("?")).toContain("select distinct (l.city)::text as value");
    expect(values).toContain("%pu%");
    expect(() => compileLookup(parse(), "status", undefined, scope)).toThrow(ReportInputError);
    expect(() => compileLookup(parse(), "zone", undefined, scope)).toThrow(ReportInputError);
  });
});

describe("sales report answers", () => {
  it("describes the screen in the asked language", () => {
    const view = describeReport(parse(), "hi", {}, "2026-12-29");
    expect(view.levels[0]!.columns).toEqual([
      { label: "कर्मचारी", type: "text" },
      { label: "संख्या", type: "number" },
    ]);
    expect(view.filters.map((f) => [f.key, f.kind, f.required, f.options.length])).toEqual([
      ["status", "select", false, 6],
      ["city", "lookup", true, 0],
      ["shop_name", "text", false, 0],
    ]);
    expect(view.date?.start).toEqual({ from: "2026-12-01", to: "2026-12-29" });
  });

  it("shortens the default range to what the report allows", () => {
    const date = { ...parse().date!, maxDays: 7 };
    expect(reportDateDefault(date, "2026-12-29")).toEqual({ from: "2026-12-23", to: "2026-12-29" });
  });

  it("names coded values, keeps unknown ones and gives a key only where a row opens", () => {
    const [first] = reportRows(parse(), 0, [{ c0: "Asha", c1: 3, k0: "id-1" }], "en", {});
    expect(first).toEqual({ cells: ["Asha", "3"], key: '["id-1"]' });
    const rows = reportRows(
      parse(),
      1,
      [
        { c0: null, c1: "new" },
        { c0: "S", c1: "later" },
      ],
      "en",
      {},
    );
    expect(rows).toEqual([
      { cells: [null, "New"], key: null },
      { cells: ["S", "later"], key: null },
    ]);
  });
});
