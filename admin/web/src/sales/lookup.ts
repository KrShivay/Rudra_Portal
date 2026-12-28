import { salesApi } from "./api";
import { employeeName, type PickedEmployee } from "./common";

/**
 * Name of an employee id. The path read is used because it does not write a personal-data read to
 * the audit log, as the employee detail read does.
 */
export function useEmployee(id: string | null | undefined, canReadHierarchy: boolean) {
  const path = salesApi.useGetHierarchyPathQuery(
    { employeeId: id! },
    { skip: !id || !canReadHierarchy },
  );
  const node = id ? path.currentData?.items.at(-1) : undefined;
  const picked: PickedEmployee | null = node ?? null;
  return { picked, label: node ? employeeName(node) : (id ?? "") };
}
