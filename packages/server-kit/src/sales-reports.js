import { z } from "zod";

/**
 * Sales reports: what a report may read (datasets), how one is described (config)
 * and how a request becomes one parameterised SELECT. SQL text comes only from this
 * file; everything from a config or a request is a bound value or a key looked up here.
 */

const T = (en, hi) => ({ en, hi });
const yesNo = { yes: T("Yes", "हाँ"), no: T("No", "नहीं") };
const customerTypes = { agent: T("Agent", "एजेंट"), merchant: T("Merchant", "मर्चेंट") };

/** Columns that describe the employee `e` and their manager `mg`. */
const employeeColumns = {
  employee: {
    label: T("Employee", "कर्मचारी"),
    type: "text",
    expr: "e.full_name",
    key: "e.id",
    search: "e.full_name || ' ' || e.employee_code",
    option: "e.full_name || ' (' || e.employee_code || ')'",
    filter: "lookup",
  },
  employee_code: {
    label: T("Employee ID", "कर्मचारी आईडी"),
    type: "text",
    expr: "e.employee_code",
  },
  manager: {
    label: T("Manager", "प्रबंधक"),
    type: "text",
    expr: "mg.full_name",
    key: "mg.id",
    search: "mg.full_name || ' ' || mg.employee_code",
    option: "mg.full_name || ' (' || mg.employee_code || ')'",
    filter: "lookup",
  },
  zone: { label: T("Zone", "ज़ोन"), type: "text", expr: "e.zone", filter: "lookup" },
  employee_state: {
    label: T("Employee state", "कर्मचारी का राज्य"),
    type: "text",
    expr: "e.state",
    filter: "lookup",
  },
};
// A manager above the viewer stays unnamed, as in the team list.
const employeeJoin = (id) =>
  `join sales.employees e on e.id = ${id} left join sales.employees mg on mg.id = e.manager_id and mg.id in :visible`;
const count = { label: T("Count", "संख्या"), type: "number", rowCount: true };
const istDate = (at) => ({ type: "date", at, expr: `(${at} at time zone 'Asia/Kolkata')::date` });

export const REPORT_DATASETS = {
  leads: {
    label: T("Leads", "लीड"),
    permission: "sales.leads.read",
    from: `sales.leads l ${employeeJoin("l.owner_employee_id")}`,
    owner: "l.owner_employee_id",
    id: "l.id",
    columns: {
      count,
      ...employeeColumns,
      submitted_on: { label: T("Lead date", "लीड की तारीख"), ...istDate("l.form_submitted_at") },
      kyc_submitted_on: {
        label: T("KYC submitted on", "केवाईसी जमा होने की तारीख"),
        ...istDate("l.kyc_submitted_at"),
      },
      next_visit_on: {
        label: T("Next visit date", "अगली विज़िट की तारीख"),
        ...istDate("l.next_visit_at"),
      },
      status: {
        label: T("Status", "स्थिति"),
        type: "text",
        expr: "l.status",
        filter: "select",
        values: {
          new: T("New", "नई"),
          onboarding_in_progress: T("Onboarding in progress", "ऑनबोर्डिंग जारी है"),
          kyc_submitted: T("KYC submitted", "केवाईसी जमा हुई"),
          approved: T("Approved", "स्वीकृत"),
          rejected: T("Rejected", "अस्वीकृत"),
          not_interested: T("Not interested", "रुचि नहीं है"),
        },
      },
      customer_type: {
        label: T("Type", "प्रकार"),
        type: "text",
        expr: "l.customer_type",
        filter: "select",
        values: customerTypes,
      },
      customer_name: {
        label: T("Customer", "ग्राहक"),
        type: "text",
        expr: "l.customer_name",
        filter: "text",
      },
      shop_name: { label: T("Shop", "दुकान"), type: "text", expr: "l.shop_name", filter: "text" },
      mobile_masked: {
        label: T("Mobile", "मोबाइल"),
        type: "text",
        expr: "'******' || right(l.rmn, 4)",
      },
      business_type: {
        label: T("Business type", "व्यवसाय का प्रकार"),
        type: "text",
        expr: "l.business_type",
        filter: "select",
        list: "businessTypeData",
      },
      business_potential: {
        label: T("Business potential", "व्यवसाय की संभावना"),
        type: "text",
        expr: "l.business_potential",
        filter: "select",
        list: "businessPotentialData",
      },
      city: { label: T("City", "शहर"), type: "text", expr: "l.city", filter: "lookup" },
      district: {
        label: T("District", "ज़िला"),
        type: "text",
        expr: "l.district",
        filter: "lookup",
      },
      state: { label: T("State", "राज्य"), type: "text", expr: "l.state", filter: "lookup" },
      pincode: { label: T("Pincode", "पिनकोड"), type: "text", expr: "l.pincode", filter: "lookup" },
    },
  },
  visits: {
    label: T("Visits and calls", "विज़िट और कॉल"),
    permission: "sales.visits.read",
    from: `sales.visits v ${employeeJoin("v.employee_id")}`,
    owner: "v.employee_id",
    id: "v.id",
    columns: {
      count,
      ...employeeColumns,
      // The day the work was done, also for records sent later.
      worked_on: {
        label: T("Date", "तारीख"),
        ...istDate("coalesce(v.location_fix_at, v.created_at)"),
      },
      worked_at: {
        label: T("Time", "समय"),
        type: "datetime",
        expr: "coalesce(v.location_fix_at, v.created_at)",
      },
      kind: {
        label: T("Kind", "किस्म"),
        type: "text",
        expr: "case when v.subject_type = 'lead' then 'lead_visit' when v.subject_type = 'joiner' then 'agent_visit' when v.interaction_type = 'call' then 'overdue_call' else 'overdue_visit' end",
        filter: "select",
        values: {
          lead_visit: T("Lead visit", "लीड विज़िट"),
          agent_visit: T("Agent visit", "एजेंट विज़िट"),
          overdue_call: T("Overdue call", "बकाया लोन कॉल"),
          overdue_visit: T("Overdue visit", "बकाया लोन विज़िट"),
        },
      },
      visit_outcome: {
        label: T("Visit outcome", "विज़िट का नतीजा"),
        type: "text",
        expr: "case when v.subject_type <> 'overdue_loan' then v.outcome end",
        filter: "select",
        list: "visitOutcomeData",
      },
      overdue_outcome: {
        label: T("Overdue outcome", "बकाया लोन का नतीजा"),
        type: "text",
        expr: "case when v.subject_type = 'overdue_loan' then v.outcome end",
        filter: "select",
        list: "overdueCallOutcomeData",
      },
      non_payment_reason: {
        label: T("Reason for not paying", "भुगतान न करने का कारण"),
        type: "text",
        expr: "v.non_payment_reason",
        filter: "select",
        list: "nonPaymentReasonData",
      },
      distance_m: {
        label: T("Distance from shop (m)", "दुकान से दूरी (मीटर)"),
        type: "number",
        expr: "round(v.distance_m)",
        filter: "number",
      },
      next_visit_on: { label: T("Next date", "अगली तारीख"), ...istDate("v.next_visit_at") },
      reported_payment: {
        label: T("Payment reported by customer", "ग्राहक का बताया भुगतान"),
        type: "money",
        expr: "v.payment_amount_paise",
        filter: "number",
      },
    },
  },
  overdue_loans: {
    label: T("Overdue loans", "बकाया लोन"),
    permission: "sales.overdue.read",
    from: `sales.overdue_loans d ${employeeJoin("d.assigned_employee_id")}`,
    where: "d.listed",
    owner: "d.assigned_employee_id",
    id: "d.id",
    columns: {
      count,
      ...employeeColumns,
      loan_id: { label: T("Loan ID", "लोन आईडी"), type: "text", expr: "d.loan_id", filter: "text" },
      customer_name: {
        label: T("Customer", "ग्राहक"),
        type: "text",
        expr: "d.customer_name",
        filter: "text",
      },
      shop_name: { label: T("Shop", "दुकान"), type: "text", expr: "d.shop_name", filter: "text" },
      mobile_masked: {
        label: T("Mobile", "मोबाइल"),
        type: "text",
        expr: "'******' || right(d.customer_mobile, 4)",
      },
      customer_type: {
        label: T("Type", "प्रकार"),
        type: "text",
        expr: "d.customer_type",
        filter: "select",
        values: customerTypes,
      },
      overdue_amount: {
        label: T("Overdue amount", "बकाया राशि"),
        type: "money",
        expr: "d.overdue_amount_paise",
        filter: "number",
      },
      loan_amount: {
        label: T("Loan amount", "लोन की राशि"),
        type: "money",
        expr: "d.loan_amount_paise",
        filter: "number",
      },
      daily_instalment: {
        label: T("Daily instalment", "रोज़ की किस्त"),
        type: "money",
        expr: "d.edi_paise",
        filter: "number",
      },
      dpd: {
        label: T("Days past due", "बकाया दिन"),
        type: "number",
        expr: "d.dpd",
        filter: "number",
      },
      lender: { label: T("Lender", "ऋणदाता"), type: "text", expr: "d.lender", filter: "lookup" },
      pincode: { label: T("Pincode", "पिनकोड"), type: "text", expr: "d.pincode", filter: "lookup" },
      disbursed_on: {
        label: T("Disbursal date", "लोन मिलने की तारीख"),
        type: "date",
        expr: "d.disbursal_date",
      },
      as_of: { label: T("Figures as of", "आँकड़ों की तारीख"), type: "date", expr: "d.as_of_date" },
    },
  },
  attendance: {
    label: T("Attendance", "उपस्थिति"),
    // Same as the daily activity report, which already shows punches of the visible team.
    permission: "sales.dsr.read",
    from: `(select subject, event_date,
        min(created_at) filter (where event_type = 'check_in') as first_in,
        max(created_at) filter (where event_type = 'check_out') as last_out
      from public.attendance_events
      where client_id = :salesClientId and status in ('recorded', 'corrected')
      group by subject, event_date) a ${employeeJoin("a.subject::uuid")}`,
    owner: "e.id",
    id: "a.subject || a.event_date",
    columns: {
      count: { ...count, label: T("Days present", "उपस्थित दिन") },
      ...employeeColumns,
      day: { label: T("Date", "तारीख"), type: "date", expr: "a.event_date::date" },
      first_in: { label: T("First punch in", "पहला पंच इन"), type: "datetime", expr: "a.first_in" },
      last_out: {
        label: T("Last punch out", "आखिरी पंच आउट"),
        type: "datetime",
        expr: "a.last_out",
      },
      punched_out: {
        label: T("Punched out", "पंच आउट किया"),
        type: "text",
        expr: "case when a.last_out is null then 'no' else 'yes' end",
        filter: "select",
        values: yesNo,
      },
      minutes: {
        label: T("Minutes between punches", "पंच के बीच के मिनट"),
        type: "number",
        expr: "round(extract(epoch from a.last_out - a.first_in) / 60)",
        filter: "number",
      },
    },
  },
};

const AGGREGATES = ["count", "count_distinct", "sum", "avg", "min", "max"];
const allowedAggregates = (column) => {
  if (column.rowCount) return ["count"];
  if (column.type === "number" || column.type === "money") return ["sum", "avg", "min", "max"];
  if (column.type === "text") return ["count_distinct"];
  return ["min", "max", "count_distinct"];
};

/** The allow-list for the admin builder: no SQL, only keys, labels and what each may be used for. */
export function describeDatasets() {
  return Object.entries(REPORT_DATASETS).map(([key, dataset]) => ({
    key,
    label: dataset.label,
    permission: dataset.permission,
    columns: Object.entries(dataset.columns).map(([columnKey, column]) => ({
      key: columnKey,
      label: column.label,
      type: column.type,
      plain: !column.rowCount,
      aggregates: allowedAggregates(column),
      filter: column.filter ?? null,
    })),
  }));
}

const own = (object, key) => (Object.hasOwn(object, key) ? object[key] : undefined);

// ---- Config ----
const text = (max) => z.string().trim().min(1).max(max);
const bilingual = z.strictObject({ en: text(60), hi: text(60) });
const key = z.string().regex(/^[a-z][a-z_]{0,39}$/);
const amount = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
/** One shape for fixed and typed-in filters; which parts are allowed depends on the column. */
export const reportFilterValueSchema = z.strictObject({
  values: z.array(z.string().min(1).max(100)).min(1).max(50).optional(),
  text: text(100).optional(),
  min: amount.optional(),
  max: amount.optional(),
});
const levelSchema = z.strictObject({
  columns: z
    .array(
      z.strictObject({
        column: key,
        aggregate: z.enum(/** @type {[string, ...string[]]} */ (AGGREGATES)).optional(),
        label: bilingual.optional(),
      }),
    )
    .min(1)
    .max(20),
  sort: z
    .array(
      z.strictObject({
        index: z.number().int().min(0).max(19),
        direction: z.enum(["asc", "desc"]),
      }),
    )
    .max(3)
    .default([]),
});

function filterProblem(column, value) {
  const parts = Object.keys(value).filter((part) => value[part] !== undefined);
  const allowed = {
    select: ["values"],
    lookup: ["values"],
    text: ["text"],
    number: ["min", "max"],
  };
  if (!column.filter || !parts.length) return "filter_not_allowed";
  if (parts.some((part) => !allowed[column.filter].includes(part))) return "filter_not_allowed";
  if (column.values && value.values.some((v) => !Object.hasOwn(column.values, v)))
    return "unknown_value";
  if (value.min !== undefined && value.max !== undefined && value.min > value.max)
    return "reversed_range";
  return null;
}

export const reportConfigSchema = z
  .strictObject({
    dataset: key,
    /** The first is the list; opening a row loads the next one. */
    levels: z.array(levelSchema).min(1).max(3),
    fixedFilters: z
      .array(z.strictObject({ column: key, value: reportFilterValueSchema }))
      .max(10)
      .default([]),
    filters: z
      .array(z.strictObject({ column: key, required: z.boolean().default(false) }))
      .max(10)
      .default([]),
    date: z
      .strictObject({
        column: key,
        mode: z.enum(["range", "month"]),
        required: z.boolean(),
        maxDays: z.number().int().min(1).max(366),
        start: z.enum(["today", "last_7_days", "this_month"]).nullable().default(null),
      })
      .nullable()
      .default(null),
    output: z
      .strictObject({ table: z.boolean(), download: z.boolean(), background: z.boolean() })
      .default({ table: true, download: false, background: false }),
  })
  .superRefine((config, ctx) => {
    const fail = (message, ...path) => ctx.addIssue({ code: "custom", message, path });
    const dataset = own(REPORT_DATASETS, config.dataset);
    if (!dataset) return fail("unknown_dataset", "dataset");
    config.levels.forEach((level, l) => {
      const seen = new Set();
      level.columns.forEach((item, c) => {
        const path = ["levels", l, "columns", c];
        const column = own(dataset.columns, item.column);
        if (!column) return fail("unknown_column", ...path, "column");
        if (item.aggregate && !allowedAggregates(column).includes(item.aggregate))
          fail("aggregate_not_allowed", ...path, "aggregate");
        if (column.rowCount && !item.aggregate) fail("aggregate_required", ...path, "aggregate");
        const id = `${item.column}:${item.aggregate ?? ""}`;
        if (seen.has(id)) fail("duplicate_column", ...path, "column");
        seen.add(id);
      });
      const grouped = level.columns.some((item) => item.aggregate);
      const drills = l < config.levels.length - 1;
      if (drills && !(grouped && level.columns.some((item) => !item.aggregate)))
        fail("drill_needs_groups", "levels", l);
      level.sort.forEach((item, s) => {
        if (item.index >= level.columns.length)
          fail("unknown_column", "levels", l, "sort", s, "index");
      });
    });
    config.fixedFilters.forEach((item, i) => {
      const column = own(dataset.columns, item.column);
      const problem = column ? filterProblem(column, item.value) : "unknown_column";
      if (problem) fail(problem, "fixedFilters", i);
    });
    const asked = new Set();
    config.filters.forEach((item, i) => {
      const column = own(dataset.columns, item.column);
      if (!column) fail("unknown_column", "filters", i, "column");
      else if (!column.filter) fail("filter_not_allowed", "filters", i, "column");
      if (asked.has(item.column)) fail("duplicate_column", "filters", i, "column");
      asked.add(item.column);
    });
    if (config.date) {
      const column = own(dataset.columns, config.date.column);
      if (!column) fail("unknown_column", "date", "column");
      else if (column.type !== "date") fail("not_a_date", "date", "column");
      if (config.date.mode === "month" && config.date.start && config.date.start !== "this_month")
        fail("start_not_allowed", "date", "start");
    }
    if (!config.output.table && !config.output.download && !config.output.background)
      fail("output_required", "output");
  });

/** Option lists whose labels the report needs. */
export function reportLists(config) {
  const { columns } = REPORT_DATASETS[config.dataset];
  const keys = [...config.levels.flatMap((l) => l.columns), ...config.filters].map((c) => c.column);
  return [...new Set(keys.map((k) => columns[k].list).filter(Boolean))];
}

// ---- Dates (IST calendar days as YYYY-MM-DD) ----
const DAY = 86400000;
const addDays = (date, days) => new Date(Date.parse(date) + days * DAY).toISOString().slice(0, 10);
const isDate = (value) => z.iso.date().safeParse(value).success && value >= "1900-01-01";

export function reportDateDefault(date, today) {
  if (!date?.start) return null;
  if (date.mode === "month") return { month: today.slice(0, 7) };
  if (date.start === "today") return { from: today, to: today };
  const from = date.start === "last_7_days" ? addDays(today, -6) : today.slice(0, 8) + "01";
  const first = addDays(today, 1 - date.maxDays);
  return { from: from < first ? first : from, to: today };
}

/** A request that does not fit the report. `field` is a config path, never a value. */
export class ReportInputError extends Error {
  /** @param {string} field @param {string} problem */
  constructor(field, problem) {
    super(problem);
    this.field = field;
    this.problem = problem;
  }
}

function dateRange(date, input) {
  if (!input) {
    if (date?.required) throw new ReportInputError("date", "required");
    return null;
  }
  if (!date) throw new ReportInputError("date", "not_allowed");
  if (date.mode === "month") {
    if (input.from !== undefined || input.to !== undefined || !isDate(`${input.month}-01`))
      throw new ReportInputError("date", "invalid_month");
    const from = `${input.month}-01`;
    return { from, end: addDays(from, 32).slice(0, 8) + "01" };
  }
  if (input.month !== undefined || !isDate(input.from) || !isDate(input.to))
    throw new ReportInputError("date", "invalid_date");
  if (input.from > input.to) throw new ReportInputError("date", "reversed_range");
  const end = addDays(input.to, 1);
  if ((Date.parse(end) - Date.parse(input.from)) / DAY > date.maxDays)
    throw new ReportInputError("date", "too_long");
  return { from: input.from, end };
}

// ---- SQL ----
/** SQL text with bound values: strings[0] value[0] strings[1] … like a template. */
class Fragment {
  /** @param {string[]} strings @param {unknown[]} values */
  constructor(strings, values) {
    this.strings = strings;
    this.values = values;
  }
}
const raw = (sql) => new Fragment([sql], []);
function sql(strings, ...parts) {
  const out = [strings[0]];
  const values = [];
  parts.forEach((part, i) => {
    if (part instanceof Fragment) {
      out[out.length - 1] += part.strings[0];
      out.push(...part.strings.slice(1));
      values.push(...part.values);
    } else {
      values.push(part);
      out.push("");
    }
    out[out.length - 1] += strings[i + 1];
  });
  return new Fragment(out, values);
}
const join = (parts, separator) => parts.reduce((all, part) => sql`${all}${raw(separator)}${part}`);

function aggregateSql(column, aggregate) {
  if (column.rowCount) return "count(*)::int";
  const { expr } = column;
  if (aggregate === "count_distinct") return `count(distinct ${column.key ?? expr})::int`;
  if (aggregate === "sum") return `coalesce(sum(${expr}), 0)::float8`;
  if (aggregate === "avg")
    return `round(avg(${expr})::numeric, ${column.type === "money" ? 0 : 1})::float8`;
  return cellSql(column, `${aggregate}(${expr})`);
}
function cellSql(column, expr) {
  if (column.type === "date") return `(${expr})::text`;
  if (column.type === "datetime")
    return `to_char((${expr}) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`;
  return column.type === "text" ? `(${expr})::text` : `(${expr})::float8`;
}
const keySql = (column) => `(${column.key ?? column.expr})::text`;

function filterSql(column, value) {
  if (value.values)
    return sql`${raw(keySql(column))} in (${join(
      value.values.map((v) => sql`${v}`),
      ", ",
    )})`;
  if (value.text !== undefined)
    return sql`${raw(column.expr)} ilike ${"%" + value.text.replace(/[\\%_]/g, "\\$&") + "%"}`;
  const parts = [];
  if (value.min !== undefined) parts.push(sql`${raw(column.expr)} >= ${value.min}::numeric`);
  if (value.max !== undefined) parts.push(sql`${raw(column.expr)} <= ${value.max}::numeric`);
  return join(parts, " and ");
}

function dateSql(column, { from, end }) {
  // Comparing the timestamp itself keeps its index usable.
  if (column.at)
    return sql`${raw(column.at)} >= ${from + "T00:00:00+05:30"}::timestamptz and ${raw(column.at)} < ${end + "T00:00:00+05:30"}::timestamptz`;
  return sql`${raw(column.expr)} >= ${from}::date and ${raw(column.expr)} < ${end}::date`;
}

/** FROM and WHERE. The visibility rule is always the first condition. */
function sourceSql(config, input, scope) {
  const dataset = REPORT_DATASETS[config.dataset];
  const bound = {
    ":salesClientId": sql`${scope.salesClientId}::uuid`,
    ":visible": sql`${scope.visibleEmployeeIds}`,
  };
  const from = join(
    dataset.from.split(/(:salesClientId|:visible)/).map((part) => own(bound, part) ?? raw(part)),
    "",
  );
  const where = [sql`${raw(dataset.owner)} in ${scope.visibleEmployeeIds}`];
  if (dataset.where) where.push(raw(dataset.where));
  for (const item of config.fixedFilters)
    where.push(filterSql(dataset.columns[item.column], item.value));

  const given = input.filters ?? {};
  for (const name of Object.keys(given))
    if (!config.filters.some((f) => f.column === name))
      throw new ReportInputError(`filters.${name}`, "not_allowed");
  for (const { column: name, required } of config.filters) {
    const value = own(given, name);
    if (value === undefined) {
      if (required) throw new ReportInputError(`filters.${name}`, "required");
      continue;
    }
    const column = dataset.columns[name];
    const problem = filterProblem(column, value);
    if (problem) throw new ReportInputError(`filters.${name}`, problem);
    where.push(filterSql(column, value));
  }
  const range = dateRange(config.date, input.date);
  if (range) where.push(dateSql(dataset.columns[config.date.column], range));
  return { dataset, from, where };
}

const rowKeySchema = z.array(z.string().max(200).nullable()).min(1).max(20);
function parseRowKey(value) {
  try {
    return rowKeySchema.parse(JSON.parse(value));
  } catch {
    throw new ReportInputError("path", "invalid_key");
  }
}

/**
 * One page of one level. `input.path` holds the keys of the rows that were opened,
 * outermost first; its length picks the level.
 */
export function compileReport(config, input, scope, page) {
  const path = (input.path ?? []).map(parseRowKey);
  const level = config.levels[path.length];
  if (!level) throw new ReportInputError("path", "too_deep");
  const { dataset, from, where } = sourceSql(config, input, scope);
  const groupsOf = (l) =>
    l.columns.filter((item) => !item.aggregate).map((item) => dataset.columns[item.column]);
  path.forEach((keys, i) => {
    const groups = groupsOf(config.levels[i]);
    if (keys.length !== groups.length) throw new ReportInputError("path", "invalid_key");
    groups.forEach((column, g) =>
      where.push(sql`${raw(keySql(column))} is not distinct from ${keys[g]}::text`),
    );
  });

  const grouped = level.columns.some((item) => item.aggregate);
  const groups = groupsOf(level);
  const drills = path.length < config.levels.length - 1;
  const cells = level.columns.map((item, i) => {
    const column = dataset.columns[item.column];
    const expr = item.aggregate
      ? aggregateSql(column, item.aggregate)
      : cellSql(column, column.expr);
    return `${expr} as c${i}`;
  });
  const keys = drills ? groups.map((column, i) => `${keySql(column)} as k${i}`) : [];
  const select = raw([...cells, ...keys].join(", "));
  const groupBy = grouped
    ? [...new Set(groups.flatMap((column) => [column.key ?? column.expr, column.expr]))]
    : [];
  const order = level.sort.map(
    ({ index, direction }) => `${index + 1} ${direction === "desc" ? "desc" : "asc"} nulls last`,
  );
  // A last unique key keeps pages from repeating or skipping rows with equal values.
  order.push(...(grouped ? groups.map(keySql) : [dataset.id]));
  return sql`select ${select} from ${from} where ${join(where, " and ")}${raw(
    (groupBy.length ? ` group by ${groupBy.join(", ")}` : "") +
      (order.length ? ` order by ${order.join(", ")}` : ""),
  )} limit ${page.limit + 1} offset ${page.offset}`;
}

/** Values for one lookup filter, only from rows the viewer may see. */
export function compileLookup(config, name, search, scope, limit = 50) {
  const column = config.filters.some((f) => f.column === name)
    ? REPORT_DATASETS[config.dataset].columns[name]
    : undefined;
  if (column?.filter !== "lookup") throw new ReportInputError(`filters.${name}`, "not_allowed");
  const { from, where } = sourceSql({ ...config, filters: [], date: null }, {}, scope);
  const label = column.option ?? column.expr;
  where.push(raw(`${column.expr} is not null`));
  if (search) where.push(filterSql({ expr: column.search ?? column.expr }, { text: search }));
  return sql`select distinct ${raw(keySql(column))} as value, ${raw(`(${label})::text`)} as label from ${from} where ${join(where, " and ")} order by 2, 1 limit ${limit}`;
}

// ---- What the client is told ----
const labelIn = (label, language) => (language === "hi" && label.hi ? label.hi : label.en);
const labelsOf = (column, lists) => column.values ?? (column.list && lists[column.list]) ?? null;

const aggregateLabels = {
  sum: T("total", "कुल"),
  avg: T("average", "औसत"),
  min: T("lowest", "न्यूनतम"),
  max: T("highest", "अधिकतम"),
  count_distinct: T("different", "अलग-अलग"),
};

function columnView(dataset, item, language) {
  const column = dataset.columns[item.column];
  const base = labelIn(column.label, language);
  const suffix = item.aggregate && own(aggregateLabels, item.aggregate);
  return {
    label: item.label
      ? labelIn(item.label, language)
      : suffix
        ? `${base} (${labelIn(suffix, language)})`
        : base,
    type:
      item.aggregate === "count" || item.aggregate === "count_distinct" ? "number" : column.type,
  };
}

/** Screen description of a report. `lists` maps an option list key to { value: {en, hi} }. */
export function describeReport(config, language, lists, today) {
  const dataset = REPORT_DATASETS[config.dataset];
  return {
    levels: config.levels.map((level) => ({
      columns: level.columns.map((item) => columnView(dataset, item, language)),
    })),
    filters: config.filters.map(({ column: name, required }) => {
      const column = dataset.columns[name];
      const labels = column.filter === "select" ? labelsOf(column, lists) : null;
      return {
        key: name,
        label: labelIn(column.label, language),
        kind: column.filter,
        valueType: column.type,
        required,
        options: labels
          ? Object.entries(labels).map(([value, label]) => ({
              value,
              label: labelIn(label, language),
            }))
          : [],
      };
    }),
    date: config.date && {
      label: labelIn(dataset.columns[config.date.column].label, language),
      mode: config.date.mode,
      required: config.date.required,
      maxDays: config.date.maxDays,
      start: reportDateDefault(config.date, today),
    },
    output: config.output,
  };
}

/**
 * Database rows of {@link compileReport} as cells in column order, with coded values named.
 * Numbers stay plain decimal text (money in paise); the column type says how to show them.
 */
export function reportRows(config, depth, rows, language, lists) {
  const dataset = REPORT_DATASETS[config.dataset];
  const level = config.levels[depth];
  const drills = depth < config.levels.length - 1;
  const groups = level.columns.filter((item) => !item.aggregate).length;
  return rows.map((row) => ({
    cells: level.columns.map((item, i) => {
      const value = row[`c${i}`] ?? null;
      const labels = item.aggregate ? null : labelsOf(dataset.columns[item.column], lists);
      const label = labels && value !== null ? own(labels, value) : undefined;
      return label ? labelIn(label, language) : value === null ? null : String(value);
    }),
    key: drills
      ? JSON.stringify(Array.from({ length: groups }, (_, i) => row[`k${i}`] ?? null))
      : null,
  }));
}
