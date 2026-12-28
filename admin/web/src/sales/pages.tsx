import type { GetAdminAuthV1MeApiResponse as Profile } from "../api/generated-api";
import EmployeeDetailPage from "./employee-detail";
import EmployeeImportPage from "./employee-import-page";
import EmployeesPage from "./employees-page";
import HierarchyPage from "./hierarchy-page";

const pages = {
  employees: EmployeesPage,
  import: EmployeeImportPage,
  employee: EmployeeDetailPage,
  hierarchy: HierarchyPage,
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
