import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../../platform/db.js";
import { ApplicationError } from "../../platform/errors.js";
import { type FieldMessage, userMessage } from "../../platform/messages/index.js";
import type { MessageLanguage } from "../../platform/messages/catalogue.js";
import { istDateString } from "../sdk/attendance.js";
import { SALES_CLIENT_ID } from "../sdk/schema.js";
import { visibleEmployeeIdsSubquery } from "./visibility.js";

type Tx = Parameters<Parameters<Database["db"]["transaction"]>[0]>[0];
type Range = { fromDate: string; toDate: string };
type Filter = { employeeId?: string; managerId?: string; cursor?: string; limit: number };
const dayMs = 86400000;

export function reportDates(input: Partial<Range> & { date?: string }): Range {
  const today = istDateString(Date.now());
  const fromDate = input.date ?? input.fromDate ?? today;
  const toDate = input.date ?? input.toDate ?? today;
  const fieldErrors: Record<string, FieldMessage> = {};
  for (const [key, value] of Object.entries(
    input.date !== undefined ? { date: input.date } : { fromDate, toDate },
  )) {
    if (!z.iso.date().safeParse(value).success || value < "0001-01-01" || value > today)
      fieldErrors[key] = "FIELD_DSR_DATE";
  }
  if (
    !Object.keys(fieldErrors).length &&
    (fromDate > toDate || Date.parse(toDate) - Date.parse(fromDate) >= 31 * dayMs)
  )
    fieldErrors.toDate = "FIELD_DSR_RANGE";
  if (Object.keys(fieldErrors).length)
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid report dates", {
      reason: "SALES_DSR_INVALID_DATES",
      fieldErrors,
    });
  return { fromDate, toDate };
}

export async function checkEmployees(tx: Tx, viewer: string, ...ids: (string | undefined)[]) {
  const requested = new Set(ids.filter((id): id is string => !!id).map((id) => id.toLowerCase()));
  if (!requested.size) return;
  const rows = await tx.execute(sql`select id from ${visibleEmployeeIdsSubquery(viewer)} visible
    where id in (${sql.join(
      [...requested].map((id) => sql`${id}::uuid`),
      sql`,`,
    )})`);
  if (rows.length !== requested.size)
    throw new ApplicationError(404, "SALES_DSR_NOT_FOUND", "Employee unavailable", {
      reason: "SALES_DSR_HIDDEN_OR_UNKNOWN",
    });
}

// One projection for both the timeline and the aggregates. Only creation inherits
// the lead's offline fix. Subsequent transitions have their own event clocks.
function facts(viewer: string, { fromDate, toDate }: Range, filter: Partial<Filter>) {
  const start = sql`${fromDate + "T00:00:00+05:30"}::timestamptz`;
  const end = sql`(${toDate + "T00:00:00+05:30"}::timestamptz + interval '24 hours')`;
  return sql`with visible as ${visibleEmployeeIdsSubquery(viewer)},
    candidates as (
      select e.id,e.full_name,e.employee_code,e.status,
        count(*) filter(where e.status='active') over(order by e.id) as active_count
      from sales.employees e join visible using(id)
      where true
        ${filter.employeeId ? sql`and e.id = ${filter.employeeId}` : sql``}
        ${filter.managerId ? sql`and e.manager_id = ${filter.managerId}` : sql``}
        ${filter.cursor ? sql`and e.id > ${filter.cursor}` : sql``}
    ),
    people as (
      -- Active rows always qualify. Include intervening inactive candidates until the page is full.
      select * from candidates ${filter.limit ? sql`where active_count <= ${filter.limit + 1}` : sql``}
    ),
    work(employee, id, at_time, kind, subject, outcome, distance, payment) as (
      select p.id,a.id,a.created_at,
        case a.event_type when 'check_in' then 'punch_in' else 'punch_out' end,
        null::uuid,null::text,null::float8,null::bigint
      from public.attendance_events a join people p on p.id::text=a.subject
      where a.client_id=${SALES_CLIENT_ID} and a.status in ('recorded','corrected')
        and a.event_date between ${fromDate} and ${toDate}
      union all
      select p.id,e.id,l.location_fix_at,'lead_created',e.lead_id,e.to_status,null,null
      from sales.leads l join sales.lead_events e on e.lead_id=l.id and e.event_type='created'
      join people p on p.id=e.actor_employee_id
      where l.location_fix_at >= ${start} and l.location_fix_at < ${end}
      union all
      select p.id,e.id,e.created_at,'lead_status_change',e.lead_id,e.to_status,null,null
      from sales.lead_events e
      join people p on p.id=coalesce(e.actor_employee_id, (
        select h.to_owner_id from sales.lead_events h
        where h.lead_id=e.lead_id and h.to_owner_id is not null and h.created_at <= e.created_at
        order by h.created_at desc,h.id desc limit 1
      ))
      where e.event_type in ('status_changed','reopened')
        and e.created_at >= ${start} and e.created_at < ${end}
      union all
      select p.id,v.id,coalesce(v.location_fix_at,v.created_at),
        case when v.subject_type='lead' then 'lead_visit'
             when v.subject_type='joiner' then 'agent_visit'
             when v.interaction_type='call' then 'overdue_call' else 'overdue_visit' end,
        v.subject_id,v.outcome,case when v.interaction_type='visit' then v.distance_m end,
        case when v.subject_type='overdue_loan' and v.payment_made then v.payment_amount_paise end
      from sales.visits v join people p on p.id=v.employee_id
      where coalesce(v.location_fix_at,v.created_at) >= ${start}
        and coalesce(v.location_fix_at,v.created_at) < ${end}
    )`;
}

const count = z.number().int().nonnegative();
export const totals = z.object({
  daysPresent: count,
  firstInAt: z.iso.datetime().nullable(),
  lastOutAt: z.iso.datetime().nullable(),
  leadsCreated: count,
  leadsMovedToOnboarding: count,
  kycSubmitted: count,
  approved: count,
  rejected: count,
  leadVisits: count,
  agentVisits: count,
  overdueCalls: count,
  overdueVisits: count,
  customerReportedPaymentCount: count,
  customerReportedPaymentPaise: count,
});
export const employee = z.object({
  employeeId: z.uuid(),
  employeeCode: z.string(),
  name: z.string(),
  status: z.enum(["active", "inactive"]),
  totals,
});

export async function summaries(
  tx: Tx,
  viewer: string,
  range: Range,
  filter: Filter,
  daily = false,
) {
  // Group the range independently so repeated KYC attempts on different days count once.
  const showPunches = daily
    ? sql`grouping(day)=0 or ${range.fromDate === range.toDate}`
    : sql`${range.fromDate === range.toDate}`;
  const rows = await tx.execute<z.infer<typeof employee> & { date: string | null }>(sql`
    ${facts(viewer, range, filter)},
    dated as (select *, (at_time at time zone 'Asia/Kolkata')::date as day from work),
    grouped as (
      select employee,${daily ? sql`day::text` : sql`null::text`} as date,
        count(distinct day) filter(where kind='punch_in') as "daysPresent",
        case when ${showPunches}
          then min(at_time) filter(where kind='punch_in') end as "firstInAt",
        case when ${showPunches}
          then max(at_time) filter(where kind='punch_out') end as "lastOutAt",
        count(distinct subject) filter(where kind='lead_created') as "leadsCreated",
        count(distinct subject) filter(where kind='lead_status_change' and outcome='onboarding_in_progress') as "leadsMovedToOnboarding",
        count(distinct subject) filter(where kind='lead_status_change' and outcome='kyc_submitted') as "kycSubmitted",
        count(distinct subject) filter(where kind='lead_status_change' and outcome='approved') as approved,
        count(distinct subject) filter(where kind='lead_status_change' and outcome='rejected') as rejected,
        count(*) filter(where kind='lead_visit') as "leadVisits",
        count(*) filter(where kind='agent_visit') as "agentVisits",
        count(*) filter(where kind='overdue_call') as "overdueCalls",
        count(*) filter(where kind='overdue_visit') as "overdueVisits",
        count(payment) as "customerReportedPaymentCount",
        coalesce(sum(payment),0) as "customerReportedPaymentPaise"
      from dated group by ${daily ? sql`grouping sets ((employee), (employee,day))` : sql`employee`}
    )
    select p.id as "employeeId",p.full_name as name,p.employee_code as "employeeCode",p.status,
      g.date, to_jsonb(g)-'employee'-'date' as totals
    from people p left join grouped g on g.employee=p.id
    where p.status='active' or g.employee is not null or ${daily}
    order by p.id,g.date nulls first limit ${daily ? 32 : filter.limit + 1}
  `);
  return rows.map(({ date, totals: values, ...person }) => ({
    ...person,
    date,
    totals: values
      ? {
          ...values,
          firstInAt: values.firstInAt && new Date(values.firstInAt).toISOString(),
          lastOutAt: values.lastOutAt && new Date(values.lastOutAt).toISOString(),
        }
      : emptyTotals(),
  }));
}

function emptyTotals() {
  return totals.parse(
    Object.fromEntries(
      Object.keys(totals.shape).map((key) => [key, key.endsWith("At") ? null : 0]),
    ),
  );
}

export function calendar(range: Range, rows: Awaited<ReturnType<typeof summaries>>) {
  const byDate = new Map(rows.map((row) => [row.date, row.totals]));
  const days = [];
  for (let t = Date.parse(range.fromDate); t <= Date.parse(range.toDate); t += dayMs) {
    const date = new Date(t).toISOString().slice(0, 10);
    days.push({ date, totals: byDate.get(date) ?? emptyTotals() });
  }
  return days;
}

const kind = z.enum([
  "punch_in",
  "punch_out",
  "lead_created",
  "lead_status_change",
  "lead_visit",
  "agent_visit",
  "overdue_call",
  "overdue_visit",
]);
export const activity = z.object({
  time: z.iso.datetime(),
  kind,
  label: z.string(),
  outcomeLabel: z.string().nullable(),
  subjectHidden: z.boolean(),
  subjectId: z.uuid().optional(),
  subjectName: z.string().optional(),
  distanceM: z.number().nullable(),
});

function afterCursor(cursor?: string) {
  if (!cursor) return sql``;
  const result = z
    .tuple([z.iso.datetime(), kind, z.uuid()])
    .safeParse(Buffer.from(cursor, "base64url").toString().split("|"));
  if (!result.success)
    throw new ApplicationError(422, "VALIDATION_ERROR", "Invalid activity cursor", {
      reason: "SALES_DSR_INVALID_CURSOR",
      fieldErrors: { cursor: "FIELD_VISIT_CURSOR" },
    });
  const [at, type, id] = result.data;
  return sql`where (at_time,kind,id)<(${at}::timestamptz,${type},${id}::uuid)`;
}

export async function activities(
  tx: Tx,
  viewer: string,
  employeeId: string,
  range: Range,
  page: Pick<Filter, "cursor" | "limit">,
  permissions: readonly string[],
  language: MessageLanguage,
) {
  // Page before resolving subjects. A cursor carries the event key only, never a subject.
  const rows = await tx.execute<{
    time: string;
    kind: z.infer<typeof kind>;
    id: string;
    subjectHidden: boolean;
    subjectId: string | null;
    subjectName: string | null;
    distanceM: number | null;
    outcome: string | null;
    optionLabel: string | null;
  }>(sql`
    ${facts(viewer, range, { employeeId })},
    page as (
      select * from work ${afterCursor(page.cursor)}
      order by at_time desc,kind desc,id desc limit ${page.limit + 1}
    )
    select to_char(w.at_time at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as time,
      w.kind,w.id,w.distance as "distanceM",w.outcome,
      coalesce(case when ${language}='hi' then nullif(o.label_hi,'') end,o.label_en) as "optionLabel",
      w.subject is not null and l.id is null and j.agent_id is null and d.id is null as "subjectHidden",
      coalesce(l.id,j.agent_id,d.id) as "subjectId",
      coalesce(l.shop_name,j.shop_name,d.customer_name) as "subjectName"
    from page w
    left join sales.leads l on ${permissions.includes("sales.leads.read")} and w.kind in ('lead_created','lead_status_change','lead_visit')
      and l.id=w.subject and l.owner_employee_id in (select id from visible)
    -- agent_id is not unique on leads: a second approved lead must not repeat the event.
    left join lateral (
      select a.agent_id,a.shop_name from sales.leads a
      where ${permissions.includes("sales.joiners.read")} and w.kind='agent_visit' and a.agent_id=w.subject and a.status='approved'
        and a.owner_employee_id in (select id from visible)
      order by a.updated_at desc,a.id limit 1
    ) j on true
    left join sales.overdue_loans d on ${permissions.includes("sales.overdue.read")} and w.kind in ('overdue_visit','overdue_call') and d.id=w.subject
      and d.assigned_employee_id in (select id from visible)
    left join public.sdk_option_items o on o.value=w.outcome and o.list_key=case
      when w.kind in ('lead_visit','agent_visit') then 'visitOutcomeData'
      when w.kind in ('overdue_visit','overdue_call') then 'overdueCallOutcomeData' end
    order by w.at_time desc,w.kind desc,w.id desc
  `);
  const last = rows[page.limit - 1];
  return {
    nextCursor:
      last && rows.length > page.limit
        ? Buffer.from([last.time, last.kind, last.id].join("|")).toString("base64url")
        : null,
    items: rows
      .slice(0, page.limit)
      .map(
        ({
          time,
          kind,
          subjectHidden,
          subjectId,
          subjectName,
          distanceM,
          outcome,
          optionLabel,
        }) => ({
          time,
          kind,
          subjectHidden,
          distanceM,
          ...(subjectId && subjectName !== null ? { subjectId, subjectName } : {}),
          label: userMessage("DSR_" + kind.toUpperCase(), language),
          outcomeLabel:
            outcome && (kind === "lead_created" || kind === "lead_status_change")
              ? userMessage("DSR_" + outcome.toUpperCase(), language)
              : optionLabel,
        }),
      ),
  };
}
