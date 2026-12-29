import { lazy } from "react";
import type { GetAdminAuthV1MeApiResponse as Profile } from "../api/generated-api";
import EmployeeDetailPage from "./employee-detail";
import EmployeeImportPage from "./employee-import-page";
import EmployeesPage from "./employees-page";
import HierarchyPage from "./hierarchy-page";
import LeadOptionsPage from "./lead-options-page";

const pages = {
  reports: lazy(() => import("./reports/page")),
  overdue: lazy(() => import("./overdue-page")),
  employees: EmployeesPage,
  import: EmployeeImportPage,
  employee: EmployeeDetailPage,
  hierarchy: HierarchyPage,
  leadOptions: LeadOptionsPage,
};

/** One lazy chunk for the sales screens, so their shared code is downloaded and counted once. */
export default function SalesPages({
  page,
  profile,
}: {
  page: keyof typeof pages;
  profile: Profile;
}) {
  const Page = pages[page];
  return <Page key={page} profile={profile} />;
}
