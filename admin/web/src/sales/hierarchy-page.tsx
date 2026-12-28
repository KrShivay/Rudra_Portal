import { PageHeader, Stack } from "@rd/ui";
import type { GetAdminAuthV1MeApiResponse as Profile } from "../api/generated-api";
import { can } from "../roles/access";
import { useSalesMessages } from "./common";
import { LevelsPanel } from "./levels";
import { Organisation } from "./organisation";

export default function HierarchyPage({ profile }: { profile: Profile }) {
  const m = useSalesMessages();
  const canManage = can(profile, "admin.hierarchy.manage");
  return (
    <Stack spacing={2} data-testid="admin-hierarchy">
      <PageHeader title={m.hierarchy} />
      <LevelsPanel canManage={canManage} />
      <Organisation
        canManage={canManage}
        canFind={can(profile, "admin.employees.read")}
        // A move is an employee write in the API.
        canMove={can(profile, "admin.employees.manage")}
      />
    </Stack>
  );
}
