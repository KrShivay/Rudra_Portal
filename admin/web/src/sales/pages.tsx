import type { GetAdminAuthV1MeApiResponse as Profile } from "../api/generated-api";
import EmployeeDetailPage from "./employee-detail";
import EmployeesPage from "./employees-page";
import HierarchyPage from "./hierarchy-page";

const pages = {
  employees: EmployeesPage,
  employee: EmployeeDetailPage,
  hierarchy: HierarchyPage,
};

/** One lazy chunk for the three screens, so their shared code is downloaded and counted once. */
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
