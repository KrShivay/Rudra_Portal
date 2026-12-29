/** The sdk_clients row that owns the sales attendance records. */
export const SALES_CLIENT_ID = "cf7006b3-bc17-4ac5-a872-bcc9cdb5e5eb";

/**
 * Who a sales employee may see, as one parameterised SQL subquery. The BFF uses it for
 * every read and the admin report preview runs as a chosen employee with the same text.
 *
 * - the viewer and their reporting subtree (inactive employees too, so past work stays visible)
 * - for each active tail mapping of the viewer, the target employee and their subtree
 *   (tail mappings do not chain)
 */
export function visibleEmployeeIdsSql(viewerEmployeeId) {
  return {
    strings: [
      `(
    WITH RECURSIVE
      own_subtree AS (
        SELECT e.id
        FROM sales.employees e
        WHERE e.id = `,
      `::uuid
        UNION
        SELECT child.id
        FROM sales.employees child
        JOIN own_subtree parent ON child.manager_id = parent.id
      ),
      tail_roots AS (
        SELECT tm.target_employee_id AS id
        FROM sales.tail_mappings tm
        WHERE tm.viewer_employee_id = `,
      `::uuid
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
  )`,
    ],
    values: [viewerEmployeeId, viewerEmployeeId],
  };
}
