import { sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

function ownSubtreeCte(viewerEmployeeId: string): SQL {
  return sql`own_subtree AS (
    SELECT e.id
    FROM sales.employees e
    WHERE e.id = ${viewerEmployeeId}::uuid
    UNION
    SELECT child.id
    FROM sales.employees child
    JOIN own_subtree parent ON child.manager_id = parent.id
  )`;
}

/**
 * Returns a SQL subquery yielding employee IDs in the viewer's own reporting line
 * (the viewer and their reporting subtree, excluding tail mappings).
 * Used for write operations (edit, mark not interested, reopen, remap).
 */
function ownLineEmployeeIdsSubquery(viewerEmployeeId: string): SQL<string> {
  return sql<string>`(
    WITH RECURSIVE ${ownSubtreeCte(viewerEmployeeId)}
    SELECT id FROM own_subtree
  )`;
}

/**
 * Returns a SQL predicate `column IN (<ownLineEmployeeIdsSubquery>)`.
 * Every sales lead write must use this helper (tail mapping grants view-only access).
 */
export function ownLineEmployeePredicate(
  column: AnyPgColumn,
  viewerEmployeeId: string,
): SQL<boolean> {
  return sql<boolean>`${column} IN ${ownLineEmployeeIdsSubquery(viewerEmployeeId)}`;
}

/**
 * Returns a SQL subquery yielding all employee IDs visible to `viewerEmployeeId`:
 * - the viewer themselves
 * - the viewer's own reporting subtree (including inactive employees so their past activity stays visible)
 * - for each active tail mapping owned by the viewer, the target employee and their reporting subtree
 *   (tail mappings do not chain).
 */
export function visibleEmployeeIdsSubquery(viewerEmployeeId: string): SQL<string> {
  return sql<string>`(
    WITH RECURSIVE
      ${ownSubtreeCte(viewerEmployeeId)},
      tail_roots AS (
        SELECT tm.target_employee_id AS id
        FROM sales.tail_mappings tm
        WHERE tm.viewer_employee_id = ${viewerEmployeeId}::uuid
          AND tm.status = 'active'
      ),
      tail_subtree AS (
        SELECT tr.id
        FROM tail_roots tr
        UNION
        SELECT child.id
        FROM sales.employees child
        JOIN tail_subtree parent ON child.manager_id = parent.id
      )
    SELECT id FROM own_subtree
    UNION
    SELECT id FROM tail_subtree
  )`;
}

/**
 * Returns a SQL predicate `column IN (<visibleEmployeeIdsSubquery>)`.
 * Every sales team, lead, attendance, DSR, and report read query must use this helper.
 */
export function visibleEmployeePredicate(column: AnyPgColumn, viewerEmployeeId: string): SQL {
  return sql`${column} IN ${visibleEmployeeIdsSubquery(viewerEmployeeId)}`;
}
