import { api } from "../api/generated-api";

// Employee and hierarchy screens show the same people, so any successful write refreshes all of
// them. A refused write does not: an open dialog keeps the version it was opened with.
const reads = { providesTags: ["Sales" as const] };
const writes = {
  invalidatesTags: (_result: unknown, error: unknown) => (error ? [] : ["Sales" as const]),
};

export const salesApi = api.enhanceEndpoints({
  addTagTypes: ["Sales"],
  endpoints: {
    downloadAdminOverdueImportTemplate: {
      query: () => ({ url: "/admin/overdue/v1/import/template", responseHandler: "content-type" }),
    },
    listAdminEmployees: reads,
    getAdminEmployee: reads,
    listAdminEmployeeHistory: reads,
    listHierarchyLevels: reads,
    getHierarchyTree: reads,
    getHierarchyPath: reads,
    listHierarchyTailMappings: reads,
    commitAdminEmployeeImport: writes,
    downloadAdminEmployeeImportTemplate: {
      // The generated endpoint describes a CSV download; keep the text serializable in Redux.
      query: () => ({
        url: "/admin/employees/v1/import/template",
        responseHandler: "content-type",
      }),
    },
    createAdminEmployee: writes,
    updateAdminEmployee: writes,
    moveAdminEmployee: writes,
    deactivateAdminEmployee: writes,
    reactivateAdminEmployee: writes,
    createHierarchyLevel: writes,
    updateHierarchyLevel: writes,
    reorderHierarchyLevels: writes,
    retireHierarchyLevel: writes,
    addHierarchyTailMapping: writes,
    removeHierarchyTailMapping: writes,
  },
});
