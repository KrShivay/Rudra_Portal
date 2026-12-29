// Generated from contracts/admin-api/openapi.json. Do not edit.
import { emptyApi as api } from "./base-api";
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
    getAdminAgentsV1: build.query<GetAdminAgentsV1ApiResponse, GetAdminAgentsV1ApiArg>({
      query: (queryArg) => ({
        url: `/admin/agents/v1`,
        params: {
          mobile: queryArg.mobile,
        },
      }),
    }),
    postAdminAgentsV1: build.mutation<PostAdminAgentsV1ApiResponse, PostAdminAgentsV1ApiArg>({
      query: (queryArg) => ({
        url: `/admin/agents/v1`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getAdminAgentsV1ById: build.query<GetAdminAgentsV1ByIdApiResponse, GetAdminAgentsV1ByIdApiArg>({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    postAdminAgentsV1ByIdActivate: build.mutation<
      PostAdminAgentsV1ByIdActivateApiResponse,
      PostAdminAgentsV1ByIdActivateApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/activate`,
        method: "POST",
      }),
    }),
    getAdminAgentsV1ByIdAppDevice: build.query<
      GetAdminAgentsV1ByIdAppDeviceApiResponse,
      GetAdminAgentsV1ByIdAppDeviceApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/app-device`,
      }),
    }),
    postAdminAgentsV1ByIdAppDeviceRevoke: build.mutation<
      PostAdminAgentsV1ByIdAppDeviceRevokeApiResponse,
      PostAdminAgentsV1ByIdAppDeviceRevokeApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/app-device/revoke`,
        method: "POST",
      }),
    }),
    putAdminAgentsV1ByIdEntitlements: build.mutation<
      PutAdminAgentsV1ByIdEntitlementsApiResponse,
      PutAdminAgentsV1ByIdEntitlementsApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/entitlements`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    postAdminAgentsV1ByIdFactorsPinReset: build.mutation<
      PostAdminAgentsV1ByIdFactorsPinResetApiResponse,
      PostAdminAgentsV1ByIdFactorsPinResetApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/factors/pin/reset`,
        method: "POST",
      }),
    }),
    postAdminAgentsV1ByIdFactorsTpinReset: build.mutation<
      PostAdminAgentsV1ByIdFactorsTpinResetApiResponse,
      PostAdminAgentsV1ByIdFactorsTpinResetApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/factors/tpin/reset`,
        method: "POST",
      }),
    }),
    postAdminAgentsV1ByIdIntegrityExemption: build.mutation<
      PostAdminAgentsV1ByIdIntegrityExemptionApiResponse,
      PostAdminAgentsV1ByIdIntegrityExemptionApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/integrity-exemption`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postAdminAgentsV1ByIdIntegrityExemptionRevoke: build.mutation<
      PostAdminAgentsV1ByIdIntegrityExemptionRevokeApiResponse,
      PostAdminAgentsV1ByIdIntegrityExemptionRevokeApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/integrity-exemption/revoke`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getAdminAgentsV1ByIdKyc: build.query<
      GetAdminAgentsV1ByIdKycApiResponse,
      GetAdminAgentsV1ByIdKycApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/kyc`,
      }),
    }),
    getAdminAgentsV1ByIdKycDocumentsAndDocumentId: build.query<
      GetAdminAgentsV1ByIdKycDocumentsAndDocumentIdApiResponse,
      GetAdminAgentsV1ByIdKycDocumentsAndDocumentIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/kyc/documents/${encodeURIComponent(String(queryArg.documentId))}`,
      }),
    }),
    postAdminAgentsV1ByIdMoneyCooldownClear: build.mutation<
      PostAdminAgentsV1ByIdMoneyCooldownClearApiResponse,
      PostAdminAgentsV1ByIdMoneyCooldownClearApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/money-cooldown/clear`,
        method: "POST",
      }),
    }),
    getAdminAgentsV1ByIdMoneySubmissions: build.query<
      GetAdminAgentsV1ByIdMoneySubmissionsApiResponse,
      GetAdminAgentsV1ByIdMoneySubmissionsApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/money-submissions`,
      }),
    }),
    postAdminAgentsV1ByIdPasswordReset: build.mutation<
      PostAdminAgentsV1ByIdPasswordResetApiResponse,
      PostAdminAgentsV1ByIdPasswordResetApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/password/reset`,
        method: "POST",
      }),
    }),
    putAdminAgentsV1ByIdProofs: build.mutation<
      PutAdminAgentsV1ByIdProofsApiResponse,
      PutAdminAgentsV1ByIdProofsApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/proofs`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    restoreAdminAgent: build.mutation<RestoreAdminAgentApiResponse, RestoreAdminAgentApiArg>({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/restore`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    suspendAdminAgent: build.mutation<SuspendAdminAgentApiResponse, SuspendAdminAgentApiArg>({
      query: (queryArg) => ({
        url: `/admin/agents/v1/${encodeURIComponent(String(queryArg.id))}/suspend`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listAdminAttendanceEvents: build.query<
      ListAdminAttendanceEventsApiResponse,
      ListAdminAttendanceEventsApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/attendance/v1/events`,
        params: {
          from: queryArg["from"],
          to: queryArg.to,
          subject: queryArg.subject,
          status: queryArg.status,
          flagged: queryArg.flagged,
          eventType: queryArg.eventType,
          limit: queryArg.limit,
          offset: queryArg.offset,
        },
      }),
    }),
    getAdminAttendanceEvent: build.query<
      GetAdminAttendanceEventApiResponse,
      GetAdminAttendanceEventApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/attendance/v1/events/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    correctAdminAttendanceEvent: build.mutation<
      CorrectAdminAttendanceEventApiResponse,
      CorrectAdminAttendanceEventApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/attendance/v1/events/${encodeURIComponent(String(queryArg.id))}/correct`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listAdminAttendanceGeofencePoints: build.query<
      ListAdminAttendanceGeofencePointsApiResponse,
      ListAdminAttendanceGeofencePointsApiArg
    >({
      query: () => ({ url: `/admin/attendance/v1/geofence/points` }),
    }),
    createAdminAttendanceGeofencePoint: build.mutation<
      CreateAdminAttendanceGeofencePointApiResponse,
      CreateAdminAttendanceGeofencePointApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/attendance/v1/geofence/points`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    updateAdminAttendanceGeofencePoint: build.mutation<
      UpdateAdminAttendanceGeofencePointApiResponse,
      UpdateAdminAttendanceGeofencePointApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/attendance/v1/geofence/points/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    getAdminAttendanceGeofenceSettings: build.query<
      GetAdminAttendanceGeofenceSettingsApiResponse,
      GetAdminAttendanceGeofenceSettingsApiArg
    >({
      query: () => ({ url: `/admin/attendance/v1/geofence/settings` }),
    }),
    updateAdminAttendanceGeofenceSettings: build.mutation<
      UpdateAdminAttendanceGeofenceSettingsApiResponse,
      UpdateAdminAttendanceGeofenceSettingsApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/attendance/v1/geofence/settings`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    getAdminAttendanceTrackingSettings: build.query<
      GetAdminAttendanceTrackingSettingsApiResponse,
      GetAdminAttendanceTrackingSettingsApiArg
    >({
      query: () => ({ url: `/admin/attendance/v1/tracking/settings` }),
    }),
    updateAdminAttendanceTrackingSettings: build.mutation<
      UpdateAdminAttendanceTrackingSettingsApiResponse,
      UpdateAdminAttendanceTrackingSettingsApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/attendance/v1/tracking/settings`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    bootstrapAdmin: build.mutation<BootstrapAdminApiResponse, BootstrapAdminApiArg>({
      query: (queryArg) => ({
        url: `/admin/auth/v1/bootstrap`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postAdminAuthV1Login: build.mutation<
      PostAdminAuthV1LoginApiResponse,
      PostAdminAuthV1LoginApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/auth/v1/login`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postAdminAuthV1Logout: build.mutation<
      PostAdminAuthV1LogoutApiResponse,
      PostAdminAuthV1LogoutApiArg
    >({
      query: () => ({ url: `/admin/auth/v1/logout`, method: "POST" }),
    }),
    getAdminAuthV1Me: build.query<GetAdminAuthV1MeApiResponse, GetAdminAuthV1MeApiArg>({
      query: () => ({ url: `/admin/auth/v1/me` }),
    }),
    postAdminAuthV1PasswordChange: build.mutation<
      PostAdminAuthV1PasswordChangeApiResponse,
      PostAdminAuthV1PasswordChangeApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/auth/v1/password/change`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getAdminBannersV1: build.query<GetAdminBannersV1ApiResponse, GetAdminBannersV1ApiArg>({
      query: () => ({ url: `/admin/banners/v1` }),
    }),
    postAdminBannersV1: build.mutation<PostAdminBannersV1ApiResponse, PostAdminBannersV1ApiArg>({
      query: (queryArg) => ({
        url: `/admin/banners/v1`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    deleteAdminBannersV1ById: build.mutation<
      DeleteAdminBannersV1ByIdApiResponse,
      DeleteAdminBannersV1ByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/banners/v1/${encodeURIComponent(String(queryArg.id))}`,
        method: "DELETE",
      }),
    }),
    patchAdminBannersV1ById: build.mutation<
      PatchAdminBannersV1ByIdApiResponse,
      PatchAdminBannersV1ByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/banners/v1/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    getPublicBrandConfig: build.query<GetPublicBrandConfigApiResponse, GetPublicBrandConfigApiArg>({
      query: () => ({ url: `/admin/config/v1/brand` }),
    }),
    getAdminCreditV1Accounts: build.query<
      GetAdminCreditV1AccountsApiResponse,
      GetAdminCreditV1AccountsApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/credit/v1/accounts`,
        params: {
          search: queryArg.search,
          active: queryArg.active,
          pageSize: queryArg.pageSize,
          cursor: queryArg.cursor,
        },
      }),
    }),
    postAdminCreditV1Accounts: build.mutation<
      PostAdminCreditV1AccountsApiResponse,
      PostAdminCreditV1AccountsApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/credit/v1/accounts`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    patchAdminCreditV1AccountsById: build.mutation<
      PatchAdminCreditV1AccountsByIdApiResponse,
      PatchAdminCreditV1AccountsByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/credit/v1/accounts/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    getAdminCreditV1Requests: build.query<
      GetAdminCreditV1RequestsApiResponse,
      GetAdminCreditV1RequestsApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/credit/v1/requests`,
        params: {
          state: queryArg.state,
          from: queryArg["from"],
          to: queryArg.to,
          agent: queryArg.agent,
          cursor: queryArg.cursor,
        },
      }),
    }),
    getAdminCreditV1RequestsById: build.query<
      GetAdminCreditV1RequestsByIdApiResponse,
      GetAdminCreditV1RequestsByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/credit/v1/requests/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    postAdminCreditV1RequestsByIdDecision: build.mutation<
      PostAdminCreditV1RequestsByIdDecisionApiResponse,
      PostAdminCreditV1RequestsByIdDecisionApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/credit/v1/requests/${encodeURIComponent(String(queryArg.id))}/decision`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postAdminCreditV1RequestsByIdSlipUrl: build.mutation<
      PostAdminCreditV1RequestsByIdSlipUrlApiResponse,
      PostAdminCreditV1RequestsByIdSlipUrlApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/credit/v1/requests/${encodeURIComponent(String(queryArg.id))}/slip-url`,
        method: "POST",
      }),
    }),
    getAdminDownloadsV1: build.query<GetAdminDownloadsV1ApiResponse, GetAdminDownloadsV1ApiArg>({
      query: () => ({ url: `/admin/downloads/v1` }),
    }),
    postAdminDownloadsV1: build.mutation<
      PostAdminDownloadsV1ApiResponse,
      PostAdminDownloadsV1ApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/downloads/v1`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    deleteAdminDownloadsV1ById: build.mutation<
      DeleteAdminDownloadsV1ByIdApiResponse,
      DeleteAdminDownloadsV1ByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/downloads/v1/${encodeURIComponent(String(queryArg.id))}`,
        method: "DELETE",
      }),
    }),
    patchAdminDownloadsV1ById: build.mutation<
      PatchAdminDownloadsV1ByIdApiResponse,
      PatchAdminDownloadsV1ByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/downloads/v1/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    listAdminEmployees: build.query<ListAdminEmployeesApiResponse, ListAdminEmployeesApiArg>({
      query: (queryArg) => ({
        url: `/admin/employees/v1`,
        params: {
          search: queryArg.search,
          status: queryArg.status,
          levelId: queryArg.levelId,
          zone: queryArg.zone,
          managerId: queryArg.managerId,
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    createAdminEmployee: build.mutation<CreateAdminEmployeeApiResponse, CreateAdminEmployeeApiArg>({
      query: (queryArg) => ({
        url: `/admin/employees/v1`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    commitAdminEmployeeImport: build.mutation<
      CommitAdminEmployeeImportApiResponse,
      CommitAdminEmployeeImportApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/employees/v1/import/commit`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    previewAdminEmployeeImport: build.mutation<
      PreviewAdminEmployeeImportApiResponse,
      PreviewAdminEmployeeImportApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/employees/v1/import/preview`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    downloadAdminEmployeeImportTemplate: build.query<
      DownloadAdminEmployeeImportTemplateApiResponse,
      DownloadAdminEmployeeImportTemplateApiArg
    >({
      query: () => ({ url: `/admin/employees/v1/import/template` }),
    }),
    getAdminEmployee: build.query<GetAdminEmployeeApiResponse, GetAdminEmployeeApiArg>({
      query: (queryArg) => ({
        url: `/admin/employees/v1/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    updateAdminEmployee: build.mutation<UpdateAdminEmployeeApiResponse, UpdateAdminEmployeeApiArg>({
      query: (queryArg) => ({
        url: `/admin/employees/v1/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    deactivateAdminEmployee: build.mutation<
      DeactivateAdminEmployeeApiResponse,
      DeactivateAdminEmployeeApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/employees/v1/${encodeURIComponent(String(queryArg.id))}/deactivate`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listAdminEmployeeHistory: build.query<
      ListAdminEmployeeHistoryApiResponse,
      ListAdminEmployeeHistoryApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/employees/v1/${encodeURIComponent(String(queryArg.id))}/history`,
        params: {
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    moveAdminEmployee: build.mutation<MoveAdminEmployeeApiResponse, MoveAdminEmployeeApiArg>({
      query: (queryArg) => ({
        url: `/admin/employees/v1/${encodeURIComponent(String(queryArg.id))}/move`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    reactivateAdminEmployee: build.mutation<
      ReactivateAdminEmployeeApiResponse,
      ReactivateAdminEmployeeApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/employees/v1/${encodeURIComponent(String(queryArg.id))}/reactivate`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listHierarchyLevels: build.query<ListHierarchyLevelsApiResponse, ListHierarchyLevelsApiArg>({
      query: () => ({ url: `/admin/hierarchy/v1/levels` }),
    }),
    createHierarchyLevel: build.mutation<
      CreateHierarchyLevelApiResponse,
      CreateHierarchyLevelApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/hierarchy/v1/levels`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    reorderHierarchyLevels: build.mutation<
      ReorderHierarchyLevelsApiResponse,
      ReorderHierarchyLevelsApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/hierarchy/v1/levels/reorder`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    updateHierarchyLevel: build.mutation<
      UpdateHierarchyLevelApiResponse,
      UpdateHierarchyLevelApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/hierarchy/v1/levels/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    retireHierarchyLevel: build.mutation<
      RetireHierarchyLevelApiResponse,
      RetireHierarchyLevelApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/hierarchy/v1/levels/${encodeURIComponent(String(queryArg.id))}/retire`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getHierarchyPath: build.query<GetHierarchyPathApiResponse, GetHierarchyPathApiArg>({
      query: (queryArg) => ({
        url: `/admin/hierarchy/v1/path/${encodeURIComponent(String(queryArg.employeeId))}`,
      }),
    }),
    addHierarchyTailMapping: build.mutation<
      AddHierarchyTailMappingApiResponse,
      AddHierarchyTailMappingApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/hierarchy/v1/tail-mappings`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listHierarchyTailMappings: build.query<
      ListHierarchyTailMappingsApiResponse,
      ListHierarchyTailMappingsApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/hierarchy/v1/tail-mappings/${encodeURIComponent(String(queryArg.employeeId))}`,
        params: {
          includeRemoved: queryArg.includeRemoved,
        },
      }),
    }),
    removeHierarchyTailMapping: build.mutation<
      RemoveHierarchyTailMappingApiResponse,
      RemoveHierarchyTailMappingApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/hierarchy/v1/tail-mappings/${encodeURIComponent(String(queryArg.id))}/remove`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getHierarchyTree: build.query<GetHierarchyTreeApiResponse, GetHierarchyTreeApiArg>({
      query: (queryArg) => ({
        url: `/admin/hierarchy/v1/tree`,
        params: {
          parentId: queryArg.parentId,
        },
      }),
    }),
    listAdminI18NLocales: build.query<ListAdminI18NLocalesApiResponse, ListAdminI18NLocalesApiArg>({
      query: () => ({ url: `/admin/i18n/v1/locales` }),
    }),
    createAdminI18NLocale: build.mutation<
      CreateAdminI18NLocaleApiResponse,
      CreateAdminI18NLocaleApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/locales`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getAdminI18NLocale: build.query<GetAdminI18NLocaleApiResponse, GetAdminI18NLocaleApiArg>({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/locales/${encodeURIComponent(String(queryArg.tag))}`,
      }),
    }),
    updateAdminI18NLocale: build.mutation<
      UpdateAdminI18NLocaleApiResponse,
      UpdateAdminI18NLocaleApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/locales/${encodeURIComponent(String(queryArg.tag))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    getAdminI18NLocaleCompleteness: build.query<
      GetAdminI18NLocaleCompletenessApiResponse,
      GetAdminI18NLocaleCompletenessApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/locales/${encodeURIComponent(String(queryArg.tag))}/completeness`,
      }),
    }),
    exportAdminI18NLocaleSideBySide: build.query<
      ExportAdminI18NLocaleSideBySideApiResponse,
      ExportAdminI18NLocaleSideBySideApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/locales/${encodeURIComponent(String(queryArg.tag))}/export`,
        params: {
          ns: queryArg.ns,
        },
      }),
    }),
    listAdminI18NPacks: build.query<ListAdminI18NPacksApiResponse, ListAdminI18NPacksApiArg>({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/packs`,
        params: {
          namespace: queryArg["namespace"],
          locale: queryArg.locale,
          status: queryArg.status,
        },
      }),
    }),
    createAdminI18NPack: build.mutation<CreateAdminI18NPackApiResponse, CreateAdminI18NPackApiArg>({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/packs`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    diffAdminI18NPacks: build.query<DiffAdminI18NPacksApiResponse, DiffAdminI18NPacksApiArg>({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/packs/diff`,
        params: {
          fromId: queryArg.fromId,
          toId: queryArg.toId,
        },
      }),
    }),
    validateAdminI18NPreview: build.mutation<
      ValidateAdminI18NPreviewApiResponse,
      ValidateAdminI18NPreviewApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/packs/validate-preview`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getAdminI18NPack: build.query<GetAdminI18NPackApiResponse, GetAdminI18NPackApiArg>({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/packs/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    updateAdminI18NPack: build.mutation<UpdateAdminI18NPackApiResponse, UpdateAdminI18NPackApiArg>({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/packs/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    publishAdminI18NPack: build.mutation<
      PublishAdminI18NPackApiResponse,
      PublishAdminI18NPackApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/packs/${encodeURIComponent(String(queryArg.id))}/publish`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    retireAdminI18NPack: build.mutation<RetireAdminI18NPackApiResponse, RetireAdminI18NPackApiArg>({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/packs/${encodeURIComponent(String(queryArg.id))}/retire`,
        method: "POST",
      }),
    }),
    validateAdminI18NPack: build.mutation<
      ValidateAdminI18NPackApiResponse,
      ValidateAdminI18NPackApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/packs/${encodeURIComponent(String(queryArg.id))}/validate`,
        method: "POST",
      }),
    }),
    listAdminPublicI18NLocales: build.query<
      ListAdminPublicI18NLocalesApiResponse,
      ListAdminPublicI18NLocalesApiArg
    >({
      query: () => ({ url: `/admin/i18n/v1/public/locales` }),
    }),
    getAdminPublicI18NPack: build.query<
      GetAdminPublicI18NPackApiResponse,
      GetAdminPublicI18NPackApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/i18n/v1/public/packs/${encodeURIComponent(String(queryArg.locale))}`,
        params: {
          ns: queryArg.ns,
        },
      }),
    }),
    getAdminIibfV1Certificates: build.query<
      GetAdminIibfV1CertificatesApiResponse,
      GetAdminIibfV1CertificatesApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/iibf/v1/certificates`,
        params: {
          status: queryArg.status,
          page: queryArg.page,
        },
      }),
    }),
    getAdminIibfV1CertificatesByAgentId: build.query<
      GetAdminIibfV1CertificatesByAgentIdApiResponse,
      GetAdminIibfV1CertificatesByAgentIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/iibf/v1/certificates/${encodeURIComponent(String(queryArg.agentId))}`,
      }),
    }),
    postAdminIibfV1CertificatesByAgentIdDecision: build.mutation<
      PostAdminIibfV1CertificatesByAgentIdDecisionApiResponse,
      PostAdminIibfV1CertificatesByAgentIdDecisionApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/iibf/v1/certificates/${encodeURIComponent(String(queryArg.agentId))}/decision`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getAdminIncidentsV1: build.query<GetAdminIncidentsV1ApiResponse, GetAdminIncidentsV1ApiArg>({
      query: () => ({ url: `/admin/incidents/v1` }),
    }),
    deleteAdminIncidentsV1ByServiceCode: build.mutation<
      DeleteAdminIncidentsV1ByServiceCodeApiResponse,
      DeleteAdminIncidentsV1ByServiceCodeApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/incidents/v1/${encodeURIComponent(String(queryArg.serviceCode))}`,
        method: "DELETE",
      }),
    }),
    putAdminIncidentsV1ByServiceCode: build.mutation<
      PutAdminIncidentsV1ByServiceCodeApiResponse,
      PutAdminIncidentsV1ByServiceCodeApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/incidents/v1/${encodeURIComponent(String(queryArg.serviceCode))}`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    listAdminLeadOptions: build.query<ListAdminLeadOptionsApiResponse, ListAdminLeadOptionsApiArg>({
      query: () => ({ url: `/admin/lead-options/v1/` }),
    }),
    listAdminLeadOptionHistory: build.query<
      ListAdminLeadOptionHistoryApiResponse,
      ListAdminLeadOptionHistoryApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/lead-options/v1/${encodeURIComponent(String(queryArg.listKey))}/history`,
      }),
    }),
    addAdminLeadOptionItem: build.mutation<
      AddAdminLeadOptionItemApiResponse,
      AddAdminLeadOptionItemApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/lead-options/v1/${encodeURIComponent(String(queryArg.listKey))}/items`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    updateAdminLeadOptionItem: build.mutation<
      UpdateAdminLeadOptionItemApiResponse,
      UpdateAdminLeadOptionItemApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/lead-options/v1/${encodeURIComponent(String(queryArg.listKey))}/items/${encodeURIComponent(String(queryArg.itemId))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    reorderAdminLeadOptionItems: build.mutation<
      ReorderAdminLeadOptionItemsApiResponse,
      ReorderAdminLeadOptionItemsApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/lead-options/v1/${encodeURIComponent(String(queryArg.listKey))}/reorder`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getAdminMoneySubmissionsV1ById: build.query<
      GetAdminMoneySubmissionsV1ByIdApiResponse,
      GetAdminMoneySubmissionsV1ByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/money-submissions/v1/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    getAdminNoticesV1: build.query<GetAdminNoticesV1ApiResponse, GetAdminNoticesV1ApiArg>({
      query: () => ({ url: `/admin/notices/v1` }),
    }),
    postAdminNoticesV1: build.mutation<PostAdminNoticesV1ApiResponse, PostAdminNoticesV1ApiArg>({
      query: (queryArg) => ({
        url: `/admin/notices/v1`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    deleteAdminNoticesV1ById: build.mutation<
      DeleteAdminNoticesV1ByIdApiResponse,
      DeleteAdminNoticesV1ByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/notices/v1/${encodeURIComponent(String(queryArg.id))}`,
        method: "DELETE",
      }),
    }),
    patchAdminNoticesV1ById: build.mutation<
      PatchAdminNoticesV1ByIdApiResponse,
      PatchAdminNoticesV1ByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/notices/v1/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    getAdminOnboardingConfigV1: build.query<
      GetAdminOnboardingConfigV1ApiResponse,
      GetAdminOnboardingConfigV1ApiArg
    >({
      query: () => ({ url: `/admin/onboarding-config/v1` }),
    }),
    postAdminOnboardingConfigV1: build.mutation<
      PostAdminOnboardingConfigV1ApiResponse,
      PostAdminOnboardingConfigV1ApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/onboarding-config/v1`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getAdminOnboardingConfigV1Diff: build.query<
      GetAdminOnboardingConfigV1DiffApiResponse,
      GetAdminOnboardingConfigV1DiffApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/onboarding-config/v1/diff`,
        params: {
          fromId: queryArg.fromId,
          toId: queryArg.toId,
        },
      }),
    }),
    getAdminOnboardingConfigV1ById: build.query<
      GetAdminOnboardingConfigV1ByIdApiResponse,
      GetAdminOnboardingConfigV1ByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/onboarding-config/v1/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    patchAdminOnboardingConfigV1ById: build.mutation<
      PatchAdminOnboardingConfigV1ByIdApiResponse,
      PatchAdminOnboardingConfigV1ByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/onboarding-config/v1/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    postAdminOnboardingConfigV1ByIdConvert: build.mutation<
      PostAdminOnboardingConfigV1ByIdConvertApiResponse,
      PostAdminOnboardingConfigV1ByIdConvertApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/onboarding-config/v1/${encodeURIComponent(String(queryArg.id))}/convert`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postAdminOnboardingConfigV1ByIdPublish: build.mutation<
      PostAdminOnboardingConfigV1ByIdPublishApiResponse,
      PostAdminOnboardingConfigV1ByIdPublishApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/onboarding-config/v1/${encodeURIComponent(String(queryArg.id))}/publish`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postAdminOnboardingConfigV1ByIdRollback: build.mutation<
      PostAdminOnboardingConfigV1ByIdRollbackApiResponse,
      PostAdminOnboardingConfigV1ByIdRollbackApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/onboarding-config/v1/${encodeURIComponent(String(queryArg.id))}/rollback`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listAdminOverdueBatches: build.query<
      ListAdminOverdueBatchesApiResponse,
      ListAdminOverdueBatchesApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/overdue/v1/batches`,
        params: {
          cursor: queryArg.cursor,
          limit: queryArg.limit,
        },
      }),
    }),
    getAdminOverdueBatch: build.query<GetAdminOverdueBatchApiResponse, GetAdminOverdueBatchApiArg>({
      query: (queryArg) => ({
        url: `/admin/overdue/v1/batches/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    commitAdminOverdueImport: build.mutation<
      CommitAdminOverdueImportApiResponse,
      CommitAdminOverdueImportApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/overdue/v1/import/commit`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    previewAdminOverdueImport: build.mutation<
      PreviewAdminOverdueImportApiResponse,
      PreviewAdminOverdueImportApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/overdue/v1/import/preview`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    downloadAdminOverdueImportTemplate: build.query<
      DownloadAdminOverdueImportTemplateApiResponse,
      DownloadAdminOverdueImportTemplateApiArg
    >({
      query: () => ({ url: `/admin/overdue/v1/import/template` }),
    }),
    getAdminReportOptions: build.query<
      GetAdminReportOptionsApiResponse,
      GetAdminReportOptionsApiArg
    >({
      query: () => ({ url: `/admin/report-config/v1/options` }),
    }),
    previewAdminReportDefinition: build.mutation<
      PreviewAdminReportDefinitionApiResponse,
      PreviewAdminReportDefinitionApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/report-config/v1/preview/definition`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    previewAdminReportLookup: build.mutation<
      PreviewAdminReportLookupApiResponse,
      PreviewAdminReportLookupApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/report-config/v1/preview/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    previewAdminReportRun: build.mutation<
      PreviewAdminReportRunApiResponse,
      PreviewAdminReportRunApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/report-config/v1/preview/run`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listAdminReports: build.query<ListAdminReportsApiResponse, ListAdminReportsApiArg>({
      query: () => ({ url: `/admin/report-config/v1/reports` }),
    }),
    createAdminReport: build.mutation<CreateAdminReportApiResponse, CreateAdminReportApiArg>({
      query: (queryArg) => ({
        url: `/admin/report-config/v1/reports`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getAdminReport: build.query<GetAdminReportApiResponse, GetAdminReportApiArg>({
      query: (queryArg) => ({
        url: `/admin/report-config/v1/reports/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    publishAdminReport: build.mutation<PublishAdminReportApiResponse, PublishAdminReportApiArg>({
      query: (queryArg) => ({
        url: `/admin/report-config/v1/reports/${encodeURIComponent(String(queryArg.id))}/publish`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    setAdminReportStatus: build.mutation<
      SetAdminReportStatusApiResponse,
      SetAdminReportStatusApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/report-config/v1/reports/${encodeURIComponent(String(queryArg.id))}/status`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    saveAdminReportVersion: build.mutation<
      SaveAdminReportVersionApiResponse,
      SaveAdminReportVersionApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/report-config/v1/reports/${encodeURIComponent(String(queryArg.id))}/versions`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getAdminReportVersion: build.query<
      GetAdminReportVersionApiResponse,
      GetAdminReportVersionApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/report-config/v1/reports/${encodeURIComponent(String(queryArg.id))}/versions/${encodeURIComponent(String(queryArg.versionId))}`,
      }),
    }),
    getAdminRolesV1Permissions: build.query<
      GetAdminRolesV1PermissionsApiResponse,
      GetAdminRolesV1PermissionsApiArg
    >({
      query: () => ({ url: `/admin/roles/v1/permissions` }),
    }),
    getAdminRolesV1Responsibilities: build.query<
      GetAdminRolesV1ResponsibilitiesApiResponse,
      GetAdminRolesV1ResponsibilitiesApiArg
    >({
      query: () => ({ url: `/admin/roles/v1/responsibilities` }),
    }),
    postAdminRolesV1Responsibilities: build.mutation<
      PostAdminRolesV1ResponsibilitiesApiResponse,
      PostAdminRolesV1ResponsibilitiesApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/roles/v1/responsibilities`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    patchAdminRolesV1ResponsibilitiesById: build.mutation<
      PatchAdminRolesV1ResponsibilitiesByIdApiResponse,
      PatchAdminRolesV1ResponsibilitiesByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/roles/v1/responsibilities/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    getAdminRolesV1Roles: build.query<GetAdminRolesV1RolesApiResponse, GetAdminRolesV1RolesApiArg>({
      query: (queryArg) => ({
        url: `/admin/roles/v1/roles`,
        params: {
          portal: queryArg.portal,
        },
      }),
    }),
    postAdminRolesV1Roles: build.mutation<
      PostAdminRolesV1RolesApiResponse,
      PostAdminRolesV1RolesApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/roles/v1/roles`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    patchAdminRolesV1RolesById: build.mutation<
      PatchAdminRolesV1RolesByIdApiResponse,
      PatchAdminRolesV1RolesByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/roles/v1/roles/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    getAdminRolesV1RolesByIdEmployees: build.query<
      GetAdminRolesV1RolesByIdEmployeesApiResponse,
      GetAdminRolesV1RolesByIdEmployeesApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/roles/v1/roles/${encodeURIComponent(String(queryArg.id))}/employees`,
      }),
    }),
    getAdminRolesV1Users: build.query<GetAdminRolesV1UsersApiResponse, GetAdminRolesV1UsersApiArg>({
      query: () => ({ url: `/admin/roles/v1/users` }),
    }),
    postAdminRolesV1UsersByUserIdRoles: build.mutation<
      PostAdminRolesV1UsersByUserIdRolesApiResponse,
      PostAdminRolesV1UsersByUserIdRolesApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/roles/v1/users/${encodeURIComponent(String(queryArg.userId))}/roles`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postAdminRolesV1UsersByUserIdRolesByRoleIdRevoke: build.mutation<
      PostAdminRolesV1UsersByUserIdRolesByRoleIdRevokeApiResponse,
      PostAdminRolesV1UsersByUserIdRolesByRoleIdRevokeApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/roles/v1/users/${encodeURIComponent(String(queryArg.userId))}/roles/${encodeURIComponent(String(queryArg.roleId))}/revoke`,
        method: "POST",
      }),
    }),
    getAdminRolesV1WhoCan: build.query<
      GetAdminRolesV1WhoCanApiResponse,
      GetAdminRolesV1WhoCanApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/roles/v1/who-can`,
        params: {
          permission: queryArg.permission,
          scope: queryArg.scope,
        },
      }),
    }),
    listAdminSdkConfigs: build.query<ListAdminSdkConfigsApiResponse, ListAdminSdkConfigsApiArg>({
      query: (queryArg) => ({
        url: `/admin/sdk-config/v1/configs`,
        params: {
          kind: queryArg.kind,
          key: queryArg.key,
          status: queryArg.status,
        },
      }),
    }),
    createAdminSdkConfig: build.mutation<
      CreateAdminSdkConfigApiResponse,
      CreateAdminSdkConfigApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/sdk-config/v1/configs`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    diffAdminSdkConfigs: build.query<DiffAdminSdkConfigsApiResponse, DiffAdminSdkConfigsApiArg>({
      query: (queryArg) => ({
        url: `/admin/sdk-config/v1/configs/diff`,
        params: {
          fromId: queryArg.fromId,
          toId: queryArg.toId,
        },
      }),
    }),
    getAdminSdkConfig: build.query<GetAdminSdkConfigApiResponse, GetAdminSdkConfigApiArg>({
      query: (queryArg) => ({
        url: `/admin/sdk-config/v1/configs/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    updateAdminSdkConfig: build.mutation<
      UpdateAdminSdkConfigApiResponse,
      UpdateAdminSdkConfigApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/sdk-config/v1/configs/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    publishAdminSdkConfig: build.mutation<
      PublishAdminSdkConfigApiResponse,
      PublishAdminSdkConfigApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/sdk-config/v1/configs/${encodeURIComponent(String(queryArg.id))}/publish`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    rollbackAdminSdkConfig: build.mutation<
      RollbackAdminSdkConfigApiResponse,
      RollbackAdminSdkConfigApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/sdk-config/v1/configs/${encodeURIComponent(String(queryArg.id))}/rollback`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    listAdminServices: build.query<ListAdminServicesApiResponse, ListAdminServicesApiArg>({
      query: () => ({ url: `/admin/services/v1` }),
    }),
    setAdminServiceEnabled: build.mutation<
      SetAdminServiceEnabledApiResponse,
      SetAdminServiceEnabledApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/services/v1/${encodeURIComponent(String(queryArg.serviceCode))}`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    switchAdminServiceForAgents: build.mutation<
      SwitchAdminServiceForAgentsApiResponse,
      SwitchAdminServiceForAgentsApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/services/v1/${encodeURIComponent(String(queryArg.serviceCode))}/agents`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getAdminSettingsV1Auth: build.query<
      GetAdminSettingsV1AuthApiResponse,
      GetAdminSettingsV1AuthApiArg
    >({
      query: () => ({ url: `/admin/settings/v1/auth` }),
    }),
    putAdminSettingsV1Auth: build.mutation<
      PutAdminSettingsV1AuthApiResponse,
      PutAdminSettingsV1AuthApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/settings/v1/auth`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    getV1SettingsDefaultServices: build.query<
      GetV1SettingsDefaultServicesApiResponse,
      GetV1SettingsDefaultServicesApiArg
    >({
      query: () => ({ url: `/admin/settings/v1/default-services` }),
    }),
    putV1SettingsDefaultServices: build.mutation<
      PutV1SettingsDefaultServicesApiResponse,
      PutV1SettingsDefaultServicesApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/settings/v1/default-services/${encodeURIComponent(String(queryArg.agentType))}`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    getV1SettingsSecurity: build.query<
      GetV1SettingsSecurityApiResponse,
      GetV1SettingsSecurityApiArg
    >({
      query: () => ({ url: `/admin/settings/v1/security` }),
    }),
    putV1SettingsSecurity: build.mutation<
      PutV1SettingsSecurityApiResponse,
      PutV1SettingsSecurityApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/settings/v1/security`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    getAdminSupportV1RequestsByRequestId: build.query<
      GetAdminSupportV1RequestsByRequestIdApiResponse,
      GetAdminSupportV1RequestsByRequestIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/support/v1/requests/${encodeURIComponent(String(queryArg.requestId))}`,
      }),
    }),
    getAdminSupportV1Tickets: build.query<
      GetAdminSupportV1TicketsApiResponse,
      GetAdminSupportV1TicketsApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/support/v1/tickets`,
        params: {
          status: queryArg.status,
          agent: queryArg.agent,
          from: queryArg["from"],
          to: queryArg.to,
          page: queryArg.page,
        },
      }),
    }),
    getAdminSupportV1TicketsById: build.query<
      GetAdminSupportV1TicketsByIdApiResponse,
      GetAdminSupportV1TicketsByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/support/v1/tickets/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    postAdminSupportV1TicketsByIdRemarks: build.mutation<
      PostAdminSupportV1TicketsByIdRemarksApiResponse,
      PostAdminSupportV1TicketsByIdRemarksApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/support/v1/tickets/${encodeURIComponent(String(queryArg.id))}/remarks`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postAdminSupportV1TicketsByIdStatus: build.mutation<
      PostAdminSupportV1TicketsByIdStatusApiResponse,
      PostAdminSupportV1TicketsByIdStatusApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/support/v1/tickets/${encodeURIComponent(String(queryArg.id))}/status`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getAdminUsersV1: build.query<GetAdminUsersV1ApiResponse, GetAdminUsersV1ApiArg>({
      query: () => ({ url: `/admin/users/v1` }),
    }),
    postAdminUsersV1: build.mutation<PostAdminUsersV1ApiResponse, PostAdminUsersV1ApiArg>({
      query: (queryArg) => ({
        url: `/admin/users/v1`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    patchAdminUsersV1ById: build.mutation<
      PatchAdminUsersV1ByIdApiResponse,
      PatchAdminUsersV1ByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/users/v1/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    postAdminUsersV1ByIdPasswordReset: build.mutation<
      PostAdminUsersV1ByIdPasswordResetApiResponse,
      PostAdminUsersV1ByIdPasswordResetApiArg
    >({
      query: (queryArg) => ({
        url: `/admin/users/v1/${encodeURIComponent(String(queryArg.id))}/password/reset`,
        method: "POST",
      }),
    }),
    postKycCasesV1CrmAgents: build.mutation<
      PostKycCasesV1CrmAgentsApiResponse,
      PostKycCasesV1CrmAgentsApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/crm/agents`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getKycCasesV1Dashboard: build.query<
      GetKycCasesV1DashboardApiResponse,
      GetKycCasesV1DashboardApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/dashboard`,
        params: {
          submittedFrom: queryArg.submittedFrom,
          submittedTo: queryArg.submittedTo,
          dateBasis: queryArg.dateBasis,
        },
      }),
    }),
    getKycCasesV1Officers: build.query<
      GetKycCasesV1OfficersApiResponse,
      GetKycCasesV1OfficersApiArg
    >({
      query: () => ({ url: `/kyc/cases/v1/officers` }),
    }),
    getKycCasesV1Open: build.query<GetKycCasesV1OpenApiResponse, GetKycCasesV1OpenApiArg>({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/open`,
        params: {
          cursor: queryArg.cursor,
          limit: queryArg.limit,
          sort: queryArg.sort,
          officerId: queryArg.officerId,
          unassigned: queryArg.unassigned,
        },
      }),
    }),
    patchKycCasesV1Profile: build.mutation<
      PatchKycCasesV1ProfileApiResponse,
      PatchKycCasesV1ProfileApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/profile`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    postKycCasesV1ProfileLookup: build.mutation<
      PostKycCasesV1ProfileLookupApiResponse,
      PostKycCasesV1ProfileLookupApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/profile/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postKycCasesV1ProfileQuickUpload: build.mutation<
      PostKycCasesV1ProfileQuickUploadApiResponse,
      PostKycCasesV1ProfileQuickUploadApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/profile/quick-upload`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getKycCasesV1ProfileReviewsByReviewIdDocumentsAndDocumentId: build.query<
      GetKycCasesV1ProfileReviewsByReviewIdDocumentsAndDocumentIdApiResponse,
      GetKycCasesV1ProfileReviewsByReviewIdDocumentsAndDocumentIdApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/profile/reviews/${encodeURIComponent(String(queryArg.reviewId))}/documents/${encodeURIComponent(String(queryArg.documentId))}`,
      }),
    }),
    getKycCasesV1Queue: build.query<GetKycCasesV1QueueApiResponse, GetKycCasesV1QueueApiArg>({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/queue`,
        params: {
          cursor: queryArg.cursor,
          limit: queryArg.limit,
          sort: queryArg.sort,
          reference: queryArg.reference,
          agentMobile: queryArg.agentMobile,
          agentPan: queryArg.agentPan,
          agentCode: queryArg.agentCode,
          actionable: queryArg.actionable,
        },
      }),
    }),
    getKycCasesV1QueueCounts: build.query<
      GetKycCasesV1QueueCountsApiResponse,
      GetKycCasesV1QueueCountsApiArg
    >({
      query: () => ({ url: `/kyc/cases/v1/queue/counts` }),
    }),
    getKycCasesV1Reasons: build.query<GetKycCasesV1ReasonsApiResponse, GetKycCasesV1ReasonsApiArg>({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reasons`,
        params: {
          includeRetired: queryArg.includeRetired,
        },
      }),
    }),
    createKycReviewReason: build.mutation<
      CreateKycReviewReasonApiResponse,
      CreateKycReviewReasonApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reasons`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    updateKycReviewReason: build.mutation<
      UpdateKycReviewReasonApiResponse,
      UpdateKycReviewReasonApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reasons/${encodeURIComponent(String(queryArg.code))}`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    restoreKycReviewReason: build.mutation<
      RestoreKycReviewReasonApiResponse,
      RestoreKycReviewReasonApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reasons/${encodeURIComponent(String(queryArg.code))}/restore`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    retireKycReviewReason: build.mutation<
      RetireKycReviewReasonApiResponse,
      RetireKycReviewReasonApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reasons/${encodeURIComponent(String(queryArg.code))}/retire`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postKycCasesV1Reports: build.mutation<
      PostKycCasesV1ReportsApiResponse,
      PostKycCasesV1ReportsApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reports`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getKycCasesV1ReviewsByReviewId: build.query<
      GetKycCasesV1ReviewsByReviewIdApiResponse,
      GetKycCasesV1ReviewsByReviewIdApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reviews/${encodeURIComponent(String(queryArg.reviewId))}`,
      }),
    }),
    postKycCasesV1ReviewsByReviewIdDecision: build.mutation<
      PostKycCasesV1ReviewsByReviewIdDecisionApiResponse,
      PostKycCasesV1ReviewsByReviewIdDecisionApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reviews/${encodeURIComponent(String(queryArg.reviewId))}/decision`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    putKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdType: build.mutation<
      PutKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdTypeApiResponse,
      PutKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdTypeApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reviews/${encodeURIComponent(String(queryArg.reviewId))}/documents/${encodeURIComponent(String(queryArg.documentId))}/type`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    postKycCasesV1ReviewsByReviewIdReassign: build.mutation<
      PostKycCasesV1ReviewsByReviewIdReassignApiResponse,
      PostKycCasesV1ReviewsByReviewIdReassignApiArg
    >({
      query: (queryArg) => ({
        url: `/kyc/cases/v1/reviews/${encodeURIComponent(String(queryArg.reviewId))}/reassign`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as api };
export type GetAdminAgentsV1ApiResponse = /** status 200 Default Response */ {
  agentCode: string;
  id: string;
  mobileMasked: string;
  name: string;
  status: string;
}[];
export type GetAdminAgentsV1ApiArg = {
  /** 10-digit mobile number, 10-character PAN, or 8-digit agent code */
  mobile: string;
};
export type PostAdminAgentsV1ApiResponse = /** status 201 Default Response */ {
  agent: {
    agentCode: string;
    id: string;
    mobileMasked: string;
    name: string;
    status: string;
  };
  delivery: {
    email: "sent" | "failed" | "none";
    emailMasked: string | null;
    sms: "sent" | "failed" | "none";
    smsMasked: string | null;
  };
};
export type PostAdminAgentsV1ApiArg = {
  body: {
    email?: string;
    entitlements?: string[];
    mobile: string;
    name: string;
  };
};
export type GetAdminAgentsV1ByIdApiResponse = /** status 200 Default Response */ {
  agentCode: string;
  createdAt: string;
  entitlements: string[];
  id: string;
  integrityExemption: {
    createdAt: string;
    expiresAt: string | null;
    grantedByEmail: string;
    id: string;
    reason: string;
  } | null;
  mobile: string;
  moneyBlockedUntil: string | null;
  name: string;
  password: {
    locked: boolean;
    lockedUntil: string | null;
    mustChange: boolean;
    temporaryExpiresAt: string | null;
  };
  pin: {
    locked: boolean;
    set: boolean;
  };
  proofs: {
    dob: boolean;
    pan: boolean;
  };
  status: string;
  tpin: {
    changedAt: string | null;
    locked: boolean;
    set: boolean;
  };
};
export type GetAdminAgentsV1ByIdApiArg = {
  id: string;
};
export type PostAdminAgentsV1ByIdActivateApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PostAdminAgentsV1ByIdActivateApiArg = {
  id: string;
};
export type GetAdminAgentsV1ByIdAppDeviceApiResponse =
  | /** status 200 Default Response */ {
      appVersion: string;
      biometricEnabled: boolean;
      boundAt: string;
      id: string;
      lastSeenAt: string;
      model: string;
    }
  | null;
export type GetAdminAgentsV1ByIdAppDeviceApiArg = {
  id: string;
};
export type PostAdminAgentsV1ByIdAppDeviceRevokeApiResponse = /** status 200 Default Response */ {
  revoked: boolean;
};
export type PostAdminAgentsV1ByIdAppDeviceRevokeApiArg = {
  id: string;
};
export type PutAdminAgentsV1ByIdEntitlementsApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PutAdminAgentsV1ByIdEntitlementsApiArg = {
  id: string;
  body: {
    services: string[];
  };
};
export type PostAdminAgentsV1ByIdFactorsPinResetApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PostAdminAgentsV1ByIdFactorsPinResetApiArg = {
  id: string;
};
export type PostAdminAgentsV1ByIdFactorsTpinResetApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PostAdminAgentsV1ByIdFactorsTpinResetApiArg = {
  id: string;
};
export type PostAdminAgentsV1ByIdIntegrityExemptionApiResponse =
  /** status 200 Default Response */ {
    createdAt: string;
    expiresAt: string | null;
    grantedByEmail: string;
    id: string;
    reason: string;
  };
export type PostAdminAgentsV1ByIdIntegrityExemptionApiArg = {
  id: string;
  body: {
    expiresAt?: string;
    reason: string;
  };
};
export type PostAdminAgentsV1ByIdIntegrityExemptionRevokeApiResponse =
  /** status 200 Default Response */ {
    revoked: boolean;
  };
export type PostAdminAgentsV1ByIdIntegrityExemptionRevokeApiArg = {
  id: string;
  body: {
    reason: string;
  };
};
export type GetAdminAgentsV1ByIdKycApiResponse = /** status 200 Default Response */ {
  captured: {
    fields: {
      key: string;
      label: string;
      masked: boolean;
      value: string;
    }[];
    key: string;
    title: string;
  }[];
  documents: {
    contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
    documentId: string;
    label: string;
    reason: string | null;
    sizeBytes: number;
    status: "accepted" | "pending" | "rejected";
    type: string;
    uploadedAt: string;
  }[];
};
export type GetAdminAgentsV1ByIdKycApiArg = {
  id: string;
};
export type GetAdminAgentsV1ByIdKycDocumentsAndDocumentIdApiResponse =
  /** status 200 Default Response */ {
    contentBase64: string;
    contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
    documentId: string;
    filename: string;
    sizeBytes: number;
  };
export type GetAdminAgentsV1ByIdKycDocumentsAndDocumentIdApiArg = {
  id: string;
  documentId: string;
};
export type PostAdminAgentsV1ByIdMoneyCooldownClearApiResponse =
  /** status 200 Default Response */ {
    ok: true;
  };
export type PostAdminAgentsV1ByIdMoneyCooldownClearApiArg = {
  id: string;
};
export type GetAdminAgentsV1ByIdMoneySubmissionsApiResponse = /** status 200 Default Response */ {
  agentId: string;
  createdAt: string;
  id: string;
  integrity: {
    [key: string]: any;
  } | null;
  locationCheck: {
    [key: string]: any;
  } | null;
  operationOrService: string;
  source: "submission" | "standalone";
  status: string | null;
}[];
export type GetAdminAgentsV1ByIdMoneySubmissionsApiArg = {
  id: string;
};
export type PostAdminAgentsV1ByIdPasswordResetApiResponse = /** status 200 Default Response */ {
  delivery: {
    email: "sent" | "failed" | "none";
    emailMasked: string | null;
    sms: "sent" | "failed" | "none";
    smsMasked: string | null;
  };
};
export type PostAdminAgentsV1ByIdPasswordResetApiArg = {
  id: string;
};
export type PutAdminAgentsV1ByIdProofsApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PutAdminAgentsV1ByIdProofsApiArg = {
  id: string;
  body: {
    dob?: string;
    pan?: string;
  };
};
export type RestoreAdminAgentApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type RestoreAdminAgentApiArg = {
  id: string;
  body: {
    reason: string;
  };
};
export type SuspendAdminAgentApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type SuspendAdminAgentApiArg = {
  id: string;
  body: {
    reason: string;
  };
};
export type ListAdminAttendanceEventsApiResponse = /** status 200 Default Response */ {
  items: {
    accuracy: number;
    clientId: string;
    clientName: string | null;
    correctedAt: string | null;
    correctedBy: string | null;
    correctionReason: string | null;
    createdAt: string;
    employeeCode: string | null;
    employeeName: string | null;
    eventDate: string;
    eventType: "check_in" | "check_out";
    geofenceDistanceM: number | null;
    geofencePointId: string | null;
    geofencePointName: string | null;
    geofenceStatus: "not_checked" | "inside" | "outside_flagged" | "outside_rejected";
    id: string;
    isMock: boolean;
    lat: number;
    livenessPassed: boolean;
    lon: number;
    status: "recorded" | "corrected" | "voided";
    subject: string;
    team: string | null;
    tenant: string | null;
    updatedAt: string;
  }[];
  total: number;
};
export type ListAdminAttendanceEventsApiArg = {
  from?: string;
  to?: string;
  subject?: string;
  status?: "recorded" | "corrected" | "voided";
  flagged?: "true" | "false";
  eventType?: "check_in" | "check_out";
  limit?: number;
  offset?: number;
};
export type GetAdminAttendanceEventApiResponse = /** status 200 Default Response */ {
  accuracy: number;
  clientId: string;
  clientName: string | null;
  correctedAt: string | null;
  correctedBy: string | null;
  correctionReason: string | null;
  createdAt: string;
  deviceInfo: {
    [key: string]: any;
  } | null;
  employeeCode: string | null;
  employeeName: string | null;
  eventDate: string;
  eventType: "check_in" | "check_out";
  geofenceDistanceM: number | null;
  geofencePointId: string | null;
  geofencePointName: string | null;
  geofenceStatus: "not_checked" | "inside" | "outside_flagged" | "outside_rejected";
  id: string;
  isMock: boolean;
  lat: number;
  livenessDetails: {
    [key: string]: any;
  } | null;
  livenessPassed: boolean;
  lon: number;
  selfieFileId: string | null;
  status: "recorded" | "corrected" | "voided";
  subject: string;
  team: string | null;
  tenant: string | null;
  updatedAt: string;
};
export type GetAdminAttendanceEventApiArg = {
  id: string;
};
export type CorrectAdminAttendanceEventApiResponse = /** status 200 Default Response */ {
  accuracy: number;
  clientId: string;
  clientName: string | null;
  correctedAt: string | null;
  correctedBy: string | null;
  correctionReason: string | null;
  createdAt: string;
  deviceInfo: {
    [key: string]: any;
  } | null;
  employeeCode: string | null;
  employeeName: string | null;
  eventDate: string;
  eventType: "check_in" | "check_out";
  geofenceDistanceM: number | null;
  geofencePointId: string | null;
  geofencePointName: string | null;
  geofenceStatus: "not_checked" | "inside" | "outside_flagged" | "outside_rejected";
  id: string;
  isMock: boolean;
  lat: number;
  livenessDetails: {
    [key: string]: any;
  } | null;
  livenessPassed: boolean;
  lon: number;
  selfieFileId: string | null;
  status: "recorded" | "corrected" | "voided";
  subject: string;
  team: string | null;
  tenant: string | null;
  updatedAt: string;
};
export type CorrectAdminAttendanceEventApiArg = {
  id: string;
  body: {
    reason: string;
    status: "recorded" | "corrected" | "voided";
  };
};
export type ListAdminAttendanceGeofencePointsApiResponse = /** status 200 Default Response */ {
  items: {
    createdAt: string;
    createdBy: string | null;
    id: string;
    lat: number;
    lon: number;
    name: string;
    pointType: "office" | "beat";
    radiusM: number;
    scopeType: "global" | "team" | "user";
    scopeValue: string | null;
    status: "active" | "inactive";
    updatedAt: string;
  }[];
};
export type ListAdminAttendanceGeofencePointsApiArg = void;
export type CreateAdminAttendanceGeofencePointApiResponse = /** status 201 Default Response */ {
  createdAt: string;
  createdBy: string | null;
  id: string;
  lat: number;
  lon: number;
  name: string;
  pointType: "office" | "beat";
  radiusM: number;
  scopeType: "global" | "team" | "user";
  scopeValue: string | null;
  status: "active" | "inactive";
  updatedAt: string;
};
export type CreateAdminAttendanceGeofencePointApiArg = {
  body: {
    lat: number;
    lon: number;
    name: string;
    pointType?: "office" | "beat";
    radiusM: number;
    scopeType?: "global" | "team" | "user";
    scopeValue?: string | null;
  };
};
export type UpdateAdminAttendanceGeofencePointApiResponse = /** status 200 Default Response */ {
  createdAt: string;
  createdBy: string | null;
  id: string;
  lat: number;
  lon: number;
  name: string;
  pointType: "office" | "beat";
  radiusM: number;
  scopeType: "global" | "team" | "user";
  scopeValue: string | null;
  status: "active" | "inactive";
  updatedAt: string;
};
export type UpdateAdminAttendanceGeofencePointApiArg = {
  id: string;
  body: {
    lat?: number;
    lon?: number;
    name?: string;
    pointType?: "office" | "beat";
    radiusM?: number;
    reason?: string;
    scopeType?: "global" | "team" | "user";
    scopeValue?: string | null;
    status?: "active" | "inactive";
  };
};
export type GetAdminAttendanceGeofenceSettingsApiResponse = /** status 200 Default Response */ {
  defaultRadiusM: number;
  enabled: boolean;
  outsideAction: "flag" | "reject";
  updatedAt: string | null;
  updatedBy: string | null;
};
export type GetAdminAttendanceGeofenceSettingsApiArg = void;
export type UpdateAdminAttendanceGeofenceSettingsApiResponse = /** status 200 Default Response */ {
  defaultRadiusM: number;
  enabled: boolean;
  outsideAction: "flag" | "reject";
  updatedAt: string | null;
  updatedBy: string | null;
};
export type UpdateAdminAttendanceGeofenceSettingsApiArg = {
  body: {
    defaultRadiusM: number;
    enabled: boolean;
    outsideAction: "flag" | "reject";
    reason: string;
  };
};
export type GetAdminAttendanceTrackingSettingsApiResponse = /** status 200 Default Response */ {
  trackingEndTime: string;
  trackingIntervalMinutes: number;
  updatedAt: string | null;
  updatedBy: string | null;
};
export type GetAdminAttendanceTrackingSettingsApiArg = void;
export type UpdateAdminAttendanceTrackingSettingsApiResponse = /** status 200 Default Response */ {
  trackingEndTime: string;
  trackingIntervalMinutes: number;
  updatedAt: string | null;
  updatedBy: string | null;
};
export type UpdateAdminAttendanceTrackingSettingsApiArg = {
  body: {
    reason: string;
    trackingEndTime: string;
    trackingIntervalMinutes: number;
  };
};
export type BootstrapAdminApiResponse = /** status 201 Default Response */ {
  email: string;
  id: string;
  role: "admin";
};
export type BootstrapAdminApiArg = {
  body: {
    email: string;
    name: string;
    password: string;
  };
};
export type PostAdminAuthV1LoginApiResponse = /** status 200 Default Response */ {
  email: string;
  grants?: ("kyc_crm_agent" | "kyc_profile_edit" | "kyc_document_verification")[];
  id: string;
  mustChange: boolean;
  name: string;
  permissions?: {
    permission: string;
    scopes: string[] | null;
  }[];
  role: "admin" | "manager" | "officer" | "support" | "kyc_officer" | "kyc_manager";
};
export type PostAdminAuthV1LoginApiArg = {
  body: {
    email: string;
    password: string;
  };
};
export type PostAdminAuthV1LogoutApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PostAdminAuthV1LogoutApiArg = void;
export type GetAdminAuthV1MeApiResponse = /** status 200 Default Response */ {
  email: string;
  grants?: ("kyc_crm_agent" | "kyc_profile_edit" | "kyc_document_verification")[];
  id: string;
  mustChange: boolean;
  name: string;
  permissions?: {
    permission: string;
    scopes: string[] | null;
  }[];
  role: "admin" | "manager" | "officer" | "support" | "kyc_officer" | "kyc_manager";
};
export type GetAdminAuthV1MeApiArg = void;
export type PostAdminAuthV1PasswordChangeApiResponse = /** status 200 Default Response */ {
  email: string;
  grants?: ("kyc_crm_agent" | "kyc_profile_edit" | "kyc_document_verification")[];
  id: string;
  mustChange: boolean;
  name: string;
  permissions?: {
    permission: string;
    scopes: string[] | null;
  }[];
  role: "admin" | "manager" | "officer" | "support" | "kyc_officer" | "kyc_manager";
};
export type PostAdminAuthV1PasswordChangeApiArg = {
  body: {
    currentPassword: string;
    newPassword: string;
  };
};
export type GetAdminBannersV1ApiResponse = /** status 200 Default Response */ {
  active: boolean;
  body: string;
  endsAt: string | null;
  id: string;
  linkRoute: string | null;
  sortOrder: number;
  startsAt: string;
  title: string;
  updatedAt: string;
  updatedBy: string;
}[];
export type GetAdminBannersV1ApiArg = void;
export type PostAdminBannersV1ApiResponse = /** status 201 Default Response */ {
  active: boolean;
  body: string;
  endsAt: string | null;
  id: string;
  linkRoute: string | null;
  sortOrder: number;
  startsAt: string;
  title: string;
  updatedAt: string;
  updatedBy: string;
};
export type PostAdminBannersV1ApiArg = {
  body: {
    active?: boolean;
    body: string;
    endsAt?: string | null;
    linkRoute?: string | null;
    sortOrder?: number;
    startsAt: string;
    title: string;
  };
};
export type DeleteAdminBannersV1ByIdApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type DeleteAdminBannersV1ByIdApiArg = {
  id: string;
};
export type PatchAdminBannersV1ByIdApiResponse = /** status 200 Default Response */ {
  active: boolean;
  body: string;
  endsAt: string | null;
  id: string;
  linkRoute: string | null;
  sortOrder: number;
  startsAt: string;
  title: string;
  updatedAt: string;
  updatedBy: string;
};
export type PatchAdminBannersV1ByIdApiArg = {
  id: string;
  body: {
    active?: boolean;
    body?: string;
    endsAt?: string | null;
    linkRoute?: string | null;
    sortOrder?: number;
    startsAt?: string;
    title?: string;
  };
};
export type GetPublicBrandConfigApiResponse = /** status 200 Default Response */ {
  chrome: {
    navigation: "neutral" | "brand";
    surfaces: "neutral" | "tinted";
  };
  colors?: {
    dark: {
      [key: string]: string;
    };
    light: {
      [key: string]: string;
    };
  };
  overrides?: {
    dark?: {
      [key: string]: string;
    };
    light?: {
      [key: string]: string;
    };
  };
  palette: string;
  typography: {
    font: any;
  };
};
export type GetPublicBrandConfigApiArg = void;
export type GetAdminCreditV1AccountsApiResponse = /** status 200 Default Response */ {
  items: {
    accountLast4: string;
    accountRef: string;
    active: boolean;
    bankName: string;
    cashBranches: {
      address: string;
      city: string;
      name: string;
      pinCode: string;
      state: string;
    }[];
    depositDetails: {
      acceptsCheque: boolean;
      accountBranch: string;
      accountHolder: string;
      accountNumber: string;
      challanTemplate: ("pnb" | "indian_bank") | null;
      instructions: string;
    } | null;
    id: string;
    ifsc: string;
    modes: ("neft" | "rtgs" | "imps" | "cash")[];
  }[];
  nextCursor: string | null;
};
export type GetAdminCreditV1AccountsApiArg = {
  search?: string;
  active?: "true" | "false";
  pageSize?: number;
  cursor?: string;
};
export type PostAdminCreditV1AccountsApiResponse = /** status 201 Default Response */ {
  accountLast4: string;
  accountRef: string;
  active: boolean;
  bankName: string;
  cashBranches: {
    address: string;
    city: string;
    name: string;
    pinCode: string;
    state: string;
  }[];
  depositDetails: {
    acceptsCheque: boolean;
    accountBranch: string;
    accountHolder: string;
    accountNumber: string;
    challanTemplate: ("pnb" | "indian_bank") | null;
    instructions: string;
  } | null;
  id: string;
  ifsc: string;
  modes: ("neft" | "rtgs" | "imps" | "cash")[];
};
export type PostAdminCreditV1AccountsApiArg = {
  body: {
    accountLast4: string;
    accountRef: string;
    bankName: string;
    cashBranches?: {
      address: string;
      city: string;
      name: string;
      pinCode: string;
      state: string;
    }[];
    depositDetails?: {
      acceptsCheque: boolean;
      accountBranch: string;
      accountHolder: string;
      accountNumber: string;
      challanTemplate: ("pnb" | "indian_bank") | null;
      instructions: string;
    } | null;
    ifsc: string;
    modes: ("neft" | "rtgs" | "imps" | "cash")[];
  };
};
export type PatchAdminCreditV1AccountsByIdApiResponse = /** status 200 Default Response */ {
  accountLast4: string;
  accountRef: string;
  active: boolean;
  bankName: string;
  cashBranches: {
    address: string;
    city: string;
    name: string;
    pinCode: string;
    state: string;
  }[];
  depositDetails: {
    acceptsCheque: boolean;
    accountBranch: string;
    accountHolder: string;
    accountNumber: string;
    challanTemplate: ("pnb" | "indian_bank") | null;
    instructions: string;
  } | null;
  id: string;
  ifsc: string;
  modes: ("neft" | "rtgs" | "imps" | "cash")[];
};
export type PatchAdminCreditV1AccountsByIdApiArg = {
  id: string;
  body: {
    active?: boolean;
    bankName?: string;
    cashBranches?: {
      address: string;
      city: string;
      name: string;
      pinCode: string;
      state: string;
    }[];
    depositDetails?: {
      acceptsCheque: boolean;
      accountBranch: string;
      accountHolder: string;
      accountNumber: string;
      challanTemplate: ("pnb" | "indian_bank") | null;
      instructions: string;
    } | null;
    modes?: ("neft" | "rtgs" | "imps" | "cash")[];
  };
};
export type GetAdminCreditV1RequestsApiResponse = /** status 200 Default Response */ {
  items: {
    account: {
      accountLast4: string;
      bankName: string;
      id: string;
    };
    agent: {
      id: string;
      mobileMasked: string;
      name: string;
    };
    amount: number;
    branch: string | null;
    createdAt: string;
    decidedAt: string | null;
    decidedBy: string | null;
    decisionStatus: "none" | "queued" | "applied" | "conflict";
    depositDate: string;
    hasSlip: boolean;
    id: string;
    mode: "neft" | "rtgs" | "imps" | "cash";
    reason: {
      code: string;
    } | null;
    remarks: string | null;
    slipContentType: ("image/png" | "image/jpeg" | "application/pdf") | null;
    state: "pending" | "success" | "failed";
    updatedAt: string;
    utr: string | null;
  }[];
  nextCursor: string | null;
};
export type GetAdminCreditV1RequestsApiArg = {
  state?: "pending" | "success" | "failed";
  from: string;
  to: string;
  agent?: string;
  cursor?: string;
};
export type GetAdminCreditV1RequestsByIdApiResponse = /** status 200 Default Response */ {
  account: {
    accountLast4: string;
    bankName: string;
    id: string;
  };
  agent: {
    id: string;
    mobileMasked: string;
    name: string;
  };
  amount: number;
  branch: string | null;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  decisionStatus: "none" | "queued" | "applied" | "conflict";
  depositDate: string;
  geo?: {
    accuracyM: number;
    fixAt: string;
    latitude: number;
    longitude: number;
    mock: boolean;
    precision: "precise" | "approximate";
  } | null;
  hasSlip: boolean;
  id: string;
  mode: "neft" | "rtgs" | "imps" | "cash";
  reason: {
    code: string;
  } | null;
  remarks: string | null;
  slipContentType: ("image/png" | "image/jpeg" | "application/pdf") | null;
  state: "pending" | "success" | "failed";
  updatedAt: string;
  utr: string | null;
};
export type GetAdminCreditV1RequestsByIdApiArg = {
  id: string;
};
export type PostAdminCreditV1RequestsByIdDecisionApiResponse = /** status 200 Default Response */ {
  account: {
    accountLast4: string;
    bankName: string;
    id: string;
  };
  agent: {
    id: string;
    mobileMasked: string;
    name: string;
  };
  amount: number;
  branch: string | null;
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
  decisionStatus: "none" | "queued" | "applied" | "conflict";
  depositDate: string;
  hasSlip: boolean;
  id: string;
  mode: "neft" | "rtgs" | "imps" | "cash";
  reason: {
    code: string;
  } | null;
  remarks: string | null;
  slipContentType: ("image/png" | "image/jpeg" | "application/pdf") | null;
  state: "pending" | "success" | "failed";
  updatedAt: string;
  utr: string | null;
};
export type PostAdminCreditV1RequestsByIdDecisionApiArg = {
  id: string;
  body:
    | {
        decision: "approve";
        note?: string;
      }
    | {
        decision: "reject";
        note?: string;
        reasonCode: "UTR_NOT_FOUND" | "AMOUNT_MISMATCH" | "DUPLICATE_UTR";
      };
};
export type PostAdminCreditV1RequestsByIdSlipUrlApiResponse = /** status 200 Default Response */ {
  expiresAt: string;
  grant: string;
};
export type PostAdminCreditV1RequestsByIdSlipUrlApiArg = {
  id: string;
};
export type GetAdminDownloadsV1ApiResponse = /** status 200 Default Response */ {
  active: boolean;
  category: string;
  contentType: "application/pdf" | "image/png" | "image/jpeg" | "application/zip";
  description: string;
  id: string;
  service: string | null;
  size: number;
  sortOrder: number;
  title: string;
}[];
export type GetAdminDownloadsV1ApiArg = void;
export type PostAdminDownloadsV1ApiResponse = /** status 201 Default Response */ {
  active: boolean;
  category: string;
  contentType: "application/pdf" | "image/png" | "image/jpeg" | "application/zip";
  description: string;
  id: string;
  service: string | null;
  size: number;
  sortOrder: number;
  title: string;
};
export type PostAdminDownloadsV1ApiArg = {
  body: {
    active: boolean;
    category: string;
    description: string;
    file: {
      contentType: "application/pdf" | "image/png" | "image/jpeg" | "application/zip";
      /** Base64-encoded file bytes, up to 750 KiB decoded */
      data: string;
    };
    service: string | null;
    sortOrder: number;
    title: string;
  };
};
export type DeleteAdminDownloadsV1ByIdApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type DeleteAdminDownloadsV1ByIdApiArg = {
  id: string;
};
export type PatchAdminDownloadsV1ByIdApiResponse = /** status 200 Default Response */ {
  active: boolean;
  category: string;
  contentType: "application/pdf" | "image/png" | "image/jpeg" | "application/zip";
  description: string;
  id: string;
  service: string | null;
  size: number;
  sortOrder: number;
  title: string;
};
export type PatchAdminDownloadsV1ByIdApiArg = {
  id: string;
  body: {
    active?: boolean;
    category?: string;
    description?: string;
    file?: {
      contentType: "application/pdf" | "image/png" | "image/jpeg" | "application/zip";
      /** Base64-encoded file bytes, up to 750 KiB decoded */
      data: string;
    };
    service?: string | null;
    sortOrder?: number;
    title?: string;
  };
};
export type ListAdminEmployeesApiResponse = /** status 200 Default Response */ {
  items: {
    createdAt: string;
    email: string;
    employeeCode: string;
    fullName: string;
    id: string;
    levelId: string;
    levelLabel: string;
    levelRank: number;
    managerId: string | null;
    mobileMasked: string;
    roleId: string;
    state: string | null;
    status: "active" | "inactive";
    version: number;
    zone: ("North" | "South" | "East" | "West" | "Central") | null;
  }[];
  nextCursor: string | null;
};
export type ListAdminEmployeesApiArg = {
  search?: string;
  status?: "active" | "inactive";
  levelId?: string;
  zone?: "North" | "South" | "East" | "West" | "Central";
  managerId?: string;
  cursor?: string;
  limit?: number;
};
export type CreateAdminEmployeeApiResponse = /** status 201 Default Response */ {
  email: string;
  employeeCode: string;
  fullName: string;
  generation: number;
  id: string;
  levelId: string;
  managerId: string | null;
  mobileMasked: string;
  roleId: string;
  state: string | null;
  status: "active" | "inactive";
  updatedAt: string;
  version: number;
  zone: ("North" | "South" | "East" | "West" | "Central") | null;
};
export type CreateAdminEmployeeApiArg = {
  body: {
    alternateMobile?: string | null;
    dateOfJoining: string;
    district?: string | null;
    email: string;
    employeeCode: string;
    fullName: string;
    levelId: string;
    managerId: string | null;
    mobile: string;
    reason: string;
    roleId: string;
    state?: string | null;
    territory?: string | null;
    workAddress: string;
    workCity: string;
    workPincode: string;
    zone?: ("North" | "South" | "East" | "West" | "Central") | null;
  };
};
export type CommitAdminEmployeeImportApiResponse = /** status 200 Default Response */ {
  createdCount: number;
  digest: string;
  tailMappingCount: number;
};
export type CommitAdminEmployeeImportApiArg = {
  body: {
    csv: string;
    digest: string;
    reason: string;
  };
};
export type PreviewAdminEmployeeImportApiResponse = /** status 200 Default Response */ {
  digest: string;
  errorRows: number;
  errors: {
    code: string;
    column: string;
    row: number;
  }[];
  errorsTruncated: boolean;
  tailMappingCount: number;
  totalErrors: number;
  totalRows: number;
  valid: boolean;
  validRows: number;
};
export type PreviewAdminEmployeeImportApiArg = {
  body: {
    csv: string;
  };
};
export type DownloadAdminEmployeeImportTemplateApiResponse =
  /** status 200 Default Response */ Blob;
export type DownloadAdminEmployeeImportTemplateApiArg = void;
export type GetAdminEmployeeApiResponse = /** status 200 Default Response */ {
  alternateMobile: string | null;
  createdAt: string;
  dateOfJoining: string;
  deactivationReason: string | null;
  district: string | null;
  email: string;
  employeeCode: string;
  fullName: string;
  generation: number;
  id: string;
  lastSignInAt: string | null;
  lastWorkingDate: string | null;
  levelId: string;
  managerId: string | null;
  mobile: string | null;
  mobileMasked: string;
  roleId: string;
  state: string | null;
  status: "active" | "inactive";
  territory: string | null;
  updatedAt: string;
  version: number;
  workAddress: string;
  workCity: string;
  workPincode: string;
  zone: ("North" | "South" | "East" | "West" | "Central") | null;
};
export type GetAdminEmployeeApiArg = {
  id: string;
};
export type UpdateAdminEmployeeApiResponse = /** status 200 Default Response */ {
  email: string;
  employeeCode: string;
  fullName: string;
  generation: number;
  id: string;
  levelId: string;
  managerId: string | null;
  mobileMasked: string;
  roleId: string;
  state: string | null;
  status: "active" | "inactive";
  updatedAt: string;
  version: number;
  zone: ("North" | "South" | "East" | "West" | "Central") | null;
};
export type UpdateAdminEmployeeApiArg = {
  id: string;
  body: {
    alternateMobile?: string | null;
    dateOfJoining?: string;
    district?: string | null;
    email?: string;
    employeeCode?: string;
    expectedVersion: number;
    fullName?: string;
    levelId?: string;
    managerId?: string | null;
    mobile?: string;
    reason: string;
    roleId?: string;
    state?: string | null;
    territory?: string | null;
    workAddress?: string;
    workCity?: string;
    workPincode?: string;
    zone?: ("North" | "South" | "East" | "West" | "Central") | null;
  };
};
export type DeactivateAdminEmployeeApiResponse = /** status 200 Default Response */ {
  email: string;
  employeeCode: string;
  fullName: string;
  generation: number;
  id: string;
  levelId: string;
  managerId: string | null;
  mobileMasked: string;
  roleId: string;
  state: string | null;
  status: "active" | "inactive";
  updatedAt: string;
  version: number;
  zone: ("North" | "South" | "East" | "West" | "Central") | null;
};
export type DeactivateAdminEmployeeApiArg = {
  id: string;
  body: {
    expectedVersion: number;
    lastWorkingDate: string;
    newOwnerId: string;
    reason: string;
  };
};
export type ListAdminEmployeeHistoryApiResponse = /** status 200 Default Response */ {
  items: {
    actorId: string | null;
    changes: {
      [key: string]: any;
    };
    createdAt: string;
    employeeId: string;
    id: string;
    kind: string;
    reason: string | null;
    requestId: string | null;
  }[];
  nextCursor: string | null;
};
export type ListAdminEmployeeHistoryApiArg = {
  cursor?: string;
  limit?: number;
  id: string;
};
export type MoveAdminEmployeeApiResponse = /** status 200 Default Response */ {
  email: string;
  employeeCode: string;
  fullName: string;
  generation: number;
  id: string;
  levelId: string;
  managerId: string | null;
  mobileMasked: string;
  roleId: string;
  state: string | null;
  status: "active" | "inactive";
  updatedAt: string;
  version: number;
  zone: ("North" | "South" | "East" | "West" | "Central") | null;
};
export type MoveAdminEmployeeApiArg = {
  id: string;
  body: {
    expectedVersion: number;
    managerId: string | null;
    reason: string;
  };
};
export type ReactivateAdminEmployeeApiResponse = /** status 200 Default Response */ {
  email: string;
  employeeCode: string;
  fullName: string;
  generation: number;
  id: string;
  levelId: string;
  managerId: string | null;
  mobileMasked: string;
  roleId: string;
  state: string | null;
  status: "active" | "inactive";
  updatedAt: string;
  version: number;
  zone: ("North" | "South" | "East" | "West" | "Central") | null;
};
export type ReactivateAdminEmployeeApiArg = {
  id: string;
  body: {
    expectedVersion: number;
    reason: string;
  };
};
export type ListHierarchyLevelsApiResponse = /** status 200 Default Response */ {
  items: {
    createdAt: string;
    id: string;
    label: string;
    rank: number;
    requiresState: boolean;
    requiresZone: boolean;
    status: "active" | "retired";
    updatedAt: string;
    version: number;
  }[];
};
export type ListHierarchyLevelsApiArg = void;
export type CreateHierarchyLevelApiResponse = /** status 201 Default Response */ {
  createdAt: string;
  id: string;
  label: string;
  rank: number;
  requiresState: boolean;
  requiresZone: boolean;
  status: "active" | "retired";
  updatedAt: string;
  version: number;
};
export type CreateHierarchyLevelApiArg = {
  body: {
    label: string;
    reason: string;
    requiresState?: boolean;
    requiresZone?: boolean;
  };
};
export type ReorderHierarchyLevelsApiResponse = /** status 200 Default Response */ {
  items: {
    createdAt: string;
    id: string;
    label: string;
    rank: number;
    requiresState: boolean;
    requiresZone: boolean;
    status: "active" | "retired";
    updatedAt: string;
    version: number;
  }[];
};
export type ReorderHierarchyLevelsApiArg = {
  body: {
    items: {
      expectedVersion: number;
      id: string;
    }[];
    reason: string;
  };
};
export type UpdateHierarchyLevelApiResponse = /** status 200 Default Response */ {
  createdAt: string;
  id: string;
  label: string;
  rank: number;
  requiresState: boolean;
  requiresZone: boolean;
  status: "active" | "retired";
  updatedAt: string;
  version: number;
};
export type UpdateHierarchyLevelApiArg = {
  id: string;
  body: {
    expectedVersion: number;
    label?: string;
    reason: string;
    requiresState?: boolean;
    requiresZone?: boolean;
  };
};
export type RetireHierarchyLevelApiResponse = /** status 200 Default Response */ {
  createdAt: string;
  id: string;
  label: string;
  rank: number;
  requiresState: boolean;
  requiresZone: boolean;
  status: "active" | "retired";
  updatedAt: string;
  version: number;
};
export type RetireHierarchyLevelApiArg = {
  id: string;
  body: {
    expectedVersion: number;
    reason: string;
  };
};
export type GetHierarchyPathApiResponse = /** status 200 Default Response */ {
  items: {
    employeeCode: string;
    fullName: string;
    id: string;
    levelId: string;
    levelLabel: string;
    levelRank: number;
    managerId: string | null;
    mobileMasked: string;
    status: "active" | "inactive";
  }[];
};
export type GetHierarchyPathApiArg = {
  employeeId: string;
};
export type AddHierarchyTailMappingApiResponse = /** status 201 Default Response */ {
  createdAt: string;
  id: string;
  reason: string | null;
  removedAt: string | null;
  status: "active" | "removed";
  targetEmployeeId: string;
  viewerEmployeeId: string;
};
export type AddHierarchyTailMappingApiArg = {
  body: {
    reason: string;
    targetEmployeeId: string;
    viewerEmployeeId: string;
  };
};
export type ListHierarchyTailMappingsApiResponse = /** status 200 Default Response */ {
  asTarget: {
    createdAt: string;
    id: string;
    peerCode: string;
    peerMobileMasked: string;
    peerName: string;
    peerStatus: "active" | "inactive";
    reason: string | null;
    removedAt: string | null;
    status: "active" | "removed";
    targetEmployeeId: string;
    viewerEmployeeId: string;
  }[];
  asViewer: {
    createdAt: string;
    id: string;
    peerCode: string;
    peerMobileMasked: string;
    peerName: string;
    peerStatus: "active" | "inactive";
    reason: string | null;
    removedAt: string | null;
    status: "active" | "removed";
    targetEmployeeId: string;
    viewerEmployeeId: string;
  }[];
};
export type ListHierarchyTailMappingsApiArg = {
  includeRemoved?: "true" | "false";
  employeeId: string;
};
export type RemoveHierarchyTailMappingApiResponse = /** status 200 Default Response */ {
  createdAt: string;
  id: string;
  reason: string | null;
  removedAt: string | null;
  status: "active" | "removed";
  targetEmployeeId: string;
  viewerEmployeeId: string;
};
export type RemoveHierarchyTailMappingApiArg = {
  id: string;
  body: {
    reason: string;
  };
};
export type GetHierarchyTreeApiResponse = /** status 200 Default Response */ {
  items: {
    directReportCount: number;
    employeeCode: string;
    fullName: string;
    id: string;
    levelId: string;
    levelLabel: string;
    levelRank: number;
    managerId: string | null;
    mobileMasked: string;
    state: string | null;
    status: "active" | "inactive";
    totalSubtreeCount: number;
    zone: string | null;
  }[];
};
export type GetHierarchyTreeApiArg = {
  parentId?: string;
};
export type ListAdminI18NLocalesApiResponse = /** status 200 Default Response */ {
  completenessPercent?: number;
  createdAt: string;
  direction: "ltr" | "rtl";
  englishName: string;
  fallbackChain: string[];
  minCompleteness: number;
  nativeName: string;
  script: string;
  status: "draft" | "enabled" | "disabled";
  tag: string;
  updatedAt: string;
}[];
export type ListAdminI18NLocalesApiArg = void;
export type CreateAdminI18NLocaleApiResponse = /** status 201 Default Response */ {
  completenessPercent?: number;
  createdAt: string;
  direction: "ltr" | "rtl";
  englishName: string;
  fallbackChain: string[];
  minCompleteness: number;
  nativeName: string;
  script: string;
  status: "draft" | "enabled" | "disabled";
  tag: string;
  updatedAt: string;
};
export type CreateAdminI18NLocaleApiArg = {
  body: {
    direction?: "ltr" | "rtl";
    englishName: string;
    fallbackChain?: string[];
    minCompleteness?: number;
    nativeName: string;
    script: string;
    tag: string;
  };
};
export type GetAdminI18NLocaleApiResponse = /** status 200 Default Response */ {
  completenessPercent?: number;
  createdAt: string;
  direction: "ltr" | "rtl";
  englishName: string;
  fallbackChain: string[];
  minCompleteness: number;
  nativeName: string;
  script: string;
  status: "draft" | "enabled" | "disabled";
  tag: string;
  updatedAt: string;
};
export type GetAdminI18NLocaleApiArg = {
  tag: string;
};
export type UpdateAdminI18NLocaleApiResponse = /** status 200 Default Response */ {
  completenessPercent?: number;
  createdAt: string;
  direction: "ltr" | "rtl";
  englishName: string;
  fallbackChain: string[];
  minCompleteness: number;
  nativeName: string;
  script: string;
  status: "draft" | "enabled" | "disabled";
  tag: string;
  updatedAt: string;
};
export type UpdateAdminI18NLocaleApiArg = {
  tag: string;
  body: {
    direction?: "ltr" | "rtl";
    englishName?: string;
    fallbackChain?: string[];
    minCompleteness?: number;
    nativeName?: string;
    script?: string;
    status?: "draft" | "enabled" | "disabled";
  };
};
export type GetAdminI18NLocaleCompletenessApiResponse = /** status 200 Default Response */ {
  completenessPercent: number;
  locale: string;
  namespaces: {
    completenessPercent: number;
    missingKeys: string[];
    namespace: string;
    totalKeys: number;
    translatedKeys: number;
  }[];
  totalKeys: number;
  translatedKeys: number;
};
export type GetAdminI18NLocaleCompletenessApiArg = {
  tag: string;
};
export type ExportAdminI18NLocaleSideBySideApiResponse = /** status 200 Default Response */ {
  locale: string;
  namespaces: {
    entries: {
      en: string;
      key: string;
      missing: boolean;
      value: string | null;
    }[];
    namespace: string;
  }[];
};
export type ExportAdminI18NLocaleSideBySideApiArg = {
  ns?: string;
  tag: string;
};
export type ListAdminI18NPacksApiResponse = /** status 200 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  locale: string;
  namespace: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  updatedAt: string;
  version: number;
}[];
export type ListAdminI18NPacksApiArg = {
  namespace?: string;
  locale?: string;
  status?: "draft" | "published" | "retired";
};
export type CreateAdminI18NPackApiResponse = /** status 201 Default Response */ {
  body: {
    [key: string]: string;
  };
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  locale: string;
  namespace: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  updatedAt: string;
  version: number;
};
export type CreateAdminI18NPackApiArg = {
  body: {
    body?: {
      [key: string]: string;
    };
    locale: string;
    namespace: string;
    sourceId?: string;
  };
};
export type DiffAdminI18NPacksApiResponse = /** status 200 Default Response */ {
  changes: {
    after?: string;
    before?: string;
    key: string;
  }[];
  fromVersion: number | null;
  toChecksum: string;
  toVersion: number;
};
export type DiffAdminI18NPacksApiArg = {
  fromId?: string;
  toId: string;
};
export type ValidateAdminI18NPreviewApiResponse = /** status 200 Default Response */ {
  completenessPercent: number;
  issues: {
    code: "INVALID_VALUE" | "INVALID_ICU" | "PLACEHOLDER_MISMATCH";
    key: string;
    message: string;
  }[];
  missingKeys: string[];
  valid: boolean;
};
export type ValidateAdminI18NPreviewApiArg = {
  body: {
    body: {
      [key: string]: string;
    };
    englishBody?: {
      [key: string]: string;
    } | null;
    locale: string;
  };
};
export type GetAdminI18NPackApiResponse = /** status 200 Default Response */ {
  body: {
    [key: string]: string;
  };
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  locale: string;
  namespace: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  updatedAt: string;
  version: number;
};
export type GetAdminI18NPackApiArg = {
  id: string;
};
export type UpdateAdminI18NPackApiResponse = /** status 200 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  locale: string;
  namespace: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  updatedAt: string;
  version: number;
};
export type UpdateAdminI18NPackApiArg = {
  id: string;
  body: {
    body: {
      [key: string]: string;
    };
    expectedChecksum?: string;
  };
};
export type PublishAdminI18NPackApiResponse = /** status 200 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  locale: string;
  namespace: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  updatedAt: string;
  version: number;
};
export type PublishAdminI18NPackApiArg = {
  id: string;
  body: {
    expectedCurrentVersion?: number | null;
  };
};
export type RetireAdminI18NPackApiResponse = /** status 200 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  locale: string;
  namespace: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  updatedAt: string;
  version: number;
};
export type RetireAdminI18NPackApiArg = {
  id: string;
};
export type ValidateAdminI18NPackApiResponse = /** status 200 Default Response */ {
  completenessPercent: number;
  issues: {
    code: "INVALID_VALUE" | "INVALID_ICU" | "PLACEHOLDER_MISMATCH";
    key: string;
    message: string;
  }[];
  missingKeys: string[];
  valid: boolean;
};
export type ValidateAdminI18NPackApiArg = {
  id: string;
};
export type ListAdminPublicI18NLocalesApiResponse = /** status 200 Default Response */ {
  direction: "ltr" | "rtl";
  englishName: string;
  fallbackChain: string[];
  nativeName: string;
  script: string;
  status: "enabled";
  tag: string;
}[];
export type ListAdminPublicI18NLocalesApiArg = void;
export type GetAdminPublicI18NPackApiResponse = /** status 200 Default Response */ {
  locale: string;
  messages: {
    [key: string]: string;
  };
  namespace: string;
  version: number;
};
export type GetAdminPublicI18NPackApiArg = {
  ns?: string;
  locale: string;
};
export type GetAdminIibfV1CertificatesApiResponse = /** status 200 Default Response */ {
  hasMore: boolean;
  items: {
    agent: {
      id: string;
      mobileMasked: string;
      name: string;
    };
    contentType: "image/png" | "image/jpeg" | "application/pdf";
    reviewReason: string | null;
    reviewedAt: string | null;
    size: number;
    status: "pending_review" | "approved" | "rejected";
    uploadedAt: string;
  }[];
};
export type GetAdminIibfV1CertificatesApiArg = {
  status?: "pending_review" | "approved" | "rejected";
  page?: number;
};
export type GetAdminIibfV1CertificatesByAgentIdApiResponse = /** status 200 Default Response */ {
  agent: {
    id: string;
    mobileMasked: string;
    name: string;
  };
  contentType: "image/png" | "image/jpeg" | "application/pdf";
  /** Base64-encoded certificate, up to 1 MiB decoded */
  data: string;
  reviewReason: string | null;
  reviewedAt: string | null;
  size: number;
  status: "pending_review" | "approved" | "rejected";
  uploadedAt: string;
};
export type GetAdminIibfV1CertificatesByAgentIdApiArg = {
  agentId: string;
};
export type PostAdminIibfV1CertificatesByAgentIdDecisionApiResponse =
  /** status 200 Default Response */ {
    agent: {
      id: string;
      mobileMasked: string;
      name: string;
    };
    contentType: "image/png" | "image/jpeg" | "application/pdf";
    reviewReason: string | null;
    reviewedAt: string | null;
    size: number;
    status: "pending_review" | "approved" | "rejected";
    uploadedAt: string;
  };
export type PostAdminIibfV1CertificatesByAgentIdDecisionApiArg = {
  agentId: string;
  body:
    | {
        decision: "approve";
      }
    | {
        decision: "reject";
        reason: string;
      };
};
export type GetAdminIncidentsV1ApiResponse = /** status 200 Default Response */ {
  incident: {
    endsAt: string | null;
    message: string | null;
    startsAt: string;
    status: "degraded" | "down";
    updatedAt: string;
    updatedBy: string;
  } | null;
  serviceCode: string;
  titleKey: string;
}[];
export type GetAdminIncidentsV1ApiArg = void;
export type DeleteAdminIncidentsV1ByServiceCodeApiResponse = unknown;
export type DeleteAdminIncidentsV1ByServiceCodeApiArg = {
  serviceCode: string;
};
export type PutAdminIncidentsV1ByServiceCodeApiResponse = /** status 200 Default Response */ {
  endsAt: string | null;
  message: string | null;
  serviceCode: string;
  startsAt: string;
  status: "degraded" | "down";
  updatedAt: string;
  updatedBy: string;
};
export type PutAdminIncidentsV1ByServiceCodeApiArg = {
  serviceCode: string;
  body: {
    endsAt?: string | null;
    message?: string | null;
    startsAt?: string;
    status: "degraded" | "down";
  };
};
export type ListAdminLeadOptionsApiResponse = /** status 200 Default Response */ {
  lists: {
    items: {
      createdAt: string;
      id: string;
      labelEn: string;
      labelHi: string;
      labelKey: string;
      listKey: string;
      requiresNextDate: boolean;
      sort: number;
      status: "active" | "disabled";
      updatedAt: string;
      value: string;
    }[];
    key: string;
    labelEn: string;
    labelHi: string;
    status: "active" | "disabled";
    titleKey: string;
  }[];
};
export type ListAdminLeadOptionsApiArg = void;
export type ListAdminLeadOptionHistoryApiResponse = /** status 200 Default Response */ {
  items: {
    actorId: string | null;
    changes: {
      [key: string]: any;
    };
    createdAt: string;
    id: string;
    itemId: string | null;
    kind: string;
    listKey: string;
    reason: string | null;
  }[];
  listKey: string;
};
export type ListAdminLeadOptionHistoryApiArg = {
  listKey: string;
};
export type AddAdminLeadOptionItemApiResponse = /** status 201 Default Response */ {
  createdAt: string;
  id: string;
  labelEn: string;
  labelHi: string;
  labelKey: string;
  listKey: string;
  requiresNextDate: boolean;
  sort: number;
  status: "active" | "disabled";
  updatedAt: string;
  value: string;
};
export type AddAdminLeadOptionItemApiArg = {
  listKey: string;
  body: {
    labelEn: string;
    labelHi?: string;
    reason: string;
    requiresNextDate?: boolean;
    sort?: number;
    value: string;
  };
};
export type UpdateAdminLeadOptionItemApiResponse = /** status 200 Default Response */ {
  createdAt: string;
  id: string;
  labelEn: string;
  labelHi: string;
  labelKey: string;
  listKey: string;
  requiresNextDate: boolean;
  sort: number;
  status: "active" | "disabled";
  updatedAt: string;
  value: string;
};
export type UpdateAdminLeadOptionItemApiArg = {
  listKey: string;
  itemId: string;
  body: {
    labelEn?: string;
    labelHi?: string;
    reason: string;
    requiresNextDate?: boolean;
    sort?: number;
    status?: "active" | "disabled";
  };
};
export type ReorderAdminLeadOptionItemsApiResponse = /** status 200 Default Response */ {
  status: "ok";
};
export type ReorderAdminLeadOptionItemsApiArg = {
  listKey: string;
  body: {
    orderedIds: string[];
    reason: string;
  };
};
export type GetAdminMoneySubmissionsV1ByIdApiResponse = /** status 200 Default Response */ {
  agentId: string;
  createdAt: string;
  id: string;
  integrity: {
    [key: string]: any;
  } | null;
  locationCheck: {
    [key: string]: any;
  } | null;
  operationOrService: string;
  source: "submission" | "standalone";
  status: string | null;
};
export type GetAdminMoneySubmissionsV1ByIdApiArg = {
  id: string;
};
export type GetAdminNoticesV1ApiResponse = /** status 200 Default Response */ {
  active: boolean;
  body: string;
  endsAt: string | null;
  id: string;
  severity: "info" | "warning" | "critical";
  startsAt: string;
  title: string;
  updatedAt: string;
  updatedBy: string;
}[];
export type GetAdminNoticesV1ApiArg = void;
export type PostAdminNoticesV1ApiResponse = /** status 201 Default Response */ {
  active: boolean;
  body: string;
  endsAt: string | null;
  id: string;
  severity: "info" | "warning" | "critical";
  startsAt: string;
  title: string;
  updatedAt: string;
  updatedBy: string;
};
export type PostAdminNoticesV1ApiArg = {
  body: {
    active?: boolean;
    body: string;
    endsAt?: string | null;
    severity: "info" | "warning" | "critical";
    startsAt: string;
    title: string;
  };
};
export type DeleteAdminNoticesV1ByIdApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type DeleteAdminNoticesV1ByIdApiArg = {
  id: string;
};
export type PatchAdminNoticesV1ByIdApiResponse = /** status 200 Default Response */ {
  active: boolean;
  body: string;
  endsAt: string | null;
  id: string;
  severity: "info" | "warning" | "critical";
  startsAt: string;
  title: string;
  updatedAt: string;
  updatedBy: string;
};
export type PatchAdminNoticesV1ByIdApiArg = {
  id: string;
  body: {
    active?: boolean;
    body?: string;
    endsAt?: string | null;
    severity?: "info" | "warning" | "critical";
    startsAt?: string;
    title?: string;
  };
};
export type GetAdminOnboardingConfigV1ApiResponse = /** status 200 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  version: number;
}[];
export type GetAdminOnboardingConfigV1ApiArg = void;
export type PostAdminOnboardingConfigV1ApiResponse = /** status 201 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  version: number;
};
export type PostAdminOnboardingConfigV1ApiArg = {
  body: {
    sourceId?: string;
  };
};
export type GetAdminOnboardingConfigV1DiffApiResponse = /** status 200 Default Response */ {
  changes: {
    after?: any;
    before?: any;
    path: string;
  }[];
  fromVersion: number | null;
  toChecksum: string;
  toVersion: number;
};
export type GetAdminOnboardingConfigV1DiffApiArg = {
  /** Defaults to the current published version. */
  fromId?: string;
  toId: string;
};
export type GetAdminOnboardingConfigV1ByIdApiResponse = /** status 200 Default Response */ {
  body: {
    deepLinks: {
      [key: string]:
        | "language"
        | "mobile_pan"
        | "mobile_otp"
        | "agent_type"
        | "email"
        | "pan"
        | "pan_declaration"
        | "personal"
        | "aadhaar"
        | "address"
        | "declarations"
        | "business"
        | "documents"
        | "bank"
        | "bank_mismatch"
        | "corrections"
        | "review"
        | "esign"
        | "submit"
        | "submitted";
    };
    documents: {
      businessProofSubtypes: {
        code: string;
        exampleImage?: string;
        label: {
          en: string;
          hi: string;
        };
      }[];
      requiredByAgentType: {
        agent: (
          | "pan_card"
          | "aadhaar_front"
          | "aadhaar_back"
          | "aadhaar_photo"
          | "business_proof"
          | "business_goods_photo"
          | "shop_photo"
          | "selfie_with_store"
          | "employee_photo_with_owner"
          | "bank_proof"
        )[];
        distributor: (
          | "pan_card"
          | "aadhaar_front"
          | "aadhaar_back"
          | "aadhaar_photo"
          | "business_proof"
          | "business_goods_photo"
          | "shop_photo"
          | "selfie_with_store"
          | "employee_photo_with_owner"
          | "bank_proof"
        )[];
      };
    };
    fields: {
      "address.city": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "address.district": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "address.entryMode": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "address.line1": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "address.line2": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "address.pincode": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "address.state": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "address.tehsil": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "bank.accountNumber": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "bank.accountType": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "bank.holderName": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "bank.ifsc": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "business.areaType": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "business.category": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "business.gstin": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "business.name": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "declarations.politicallyExposed": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "declarations.selfDeclared": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.dob": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.education": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.email": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.employeeCode": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.gender": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.maritalStatus": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.name": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.referralCode": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.religion": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
    };
    formSteps?: {
      address?: {
        [key: string]: any;
      };
      bank?: {
        [key: string]: any;
      };
      business?: {
        [key: string]: any;
      };
      personal?: {
        [key: string]: any;
      };
    };
    meta: {
      minSdkVersion?: string;
    };
    schemaVersion?: 1 | 2;
    steps: {
      enabled: boolean;
      id:
        | "language"
        | "mobile_pan"
        | "mobile_otp"
        | "agent_type"
        | "email"
        | "pan"
        | "pan_declaration"
        | "personal"
        | "aadhaar"
        | "address"
        | "declarations"
        | "business"
        | "documents"
        | "bank"
        | "bank_mismatch"
        | "corrections"
        | "review"
        | "esign"
        | "submit"
        | "submitted";
      when?: {
        agentType: ("agent" | "distributor")[];
      };
    }[];
  };
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  version: number;
};
export type GetAdminOnboardingConfigV1ByIdApiArg = {
  id: string;
};
export type PatchAdminOnboardingConfigV1ByIdApiResponse = /** status 200 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  version: number;
};
export type PatchAdminOnboardingConfigV1ByIdApiArg = {
  id: string;
  body: {
    /** Conforms to the body returned by GET /admin/onboarding-config/v1/{id}. */
    body: any;
    expectedChecksum?: string;
  };
};
export type PostAdminOnboardingConfigV1ByIdConvertApiResponse = /** status 200 Default Response */ {
  body: {
    deepLinks: {
      [key: string]:
        | "language"
        | "mobile_pan"
        | "mobile_otp"
        | "agent_type"
        | "email"
        | "pan"
        | "pan_declaration"
        | "personal"
        | "aadhaar"
        | "address"
        | "declarations"
        | "business"
        | "documents"
        | "bank"
        | "bank_mismatch"
        | "corrections"
        | "review"
        | "esign"
        | "submit"
        | "submitted";
    };
    documents: {
      businessProofSubtypes: {
        code: string;
        exampleImage?: string;
        label: {
          en: string;
          hi: string;
        };
      }[];
      requiredByAgentType: {
        agent: (
          | "pan_card"
          | "aadhaar_front"
          | "aadhaar_back"
          | "aadhaar_photo"
          | "business_proof"
          | "business_goods_photo"
          | "shop_photo"
          | "selfie_with_store"
          | "employee_photo_with_owner"
          | "bank_proof"
        )[];
        distributor: (
          | "pan_card"
          | "aadhaar_front"
          | "aadhaar_back"
          | "aadhaar_photo"
          | "business_proof"
          | "business_goods_photo"
          | "shop_photo"
          | "selfie_with_store"
          | "employee_photo_with_owner"
          | "bank_proof"
        )[];
      };
    };
    fields: {
      "address.city": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "address.district": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "address.entryMode": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "address.line1": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "address.line2": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "address.pincode": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "address.state": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "address.tehsil": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "bank.accountNumber": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "bank.accountType": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "bank.holderName": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "bank.ifsc": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "business.areaType": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "business.category": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "business.gstin": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "business.name": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "declarations.politicallyExposed": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "declarations.selfDeclared": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.dob": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.education": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.email": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.employeeCode": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.gender": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.maritalStatus": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.name": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.referralCode": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
      "personal.religion": {
        allowOther?: boolean;
        label: {
          en: string;
          hi: string;
        };
        masked?: boolean;
        maxAgeYears?: number;
        maxLength?: number;
        minAgeYears?: number;
        minLength?: number;
        options?: {
          code: string;
          label: {
            en: string;
            hi: string;
          };
        }[];
        otherMaxLength?: number;
        pattern?: string;
        placeholder?: {
          en: string;
          hi: string;
        };
        required: boolean;
        revealSeconds?: number;
        visible: boolean;
      };
    };
    formSteps?: {
      address?: {
        [key: string]: any;
      };
      bank?: {
        [key: string]: any;
      };
      business?: {
        [key: string]: any;
      };
      personal?: {
        [key: string]: any;
      };
    };
    meta: {
      minSdkVersion?: string;
    };
    schemaVersion?: 1 | 2;
    steps: {
      enabled: boolean;
      id:
        | "language"
        | "mobile_pan"
        | "mobile_otp"
        | "agent_type"
        | "email"
        | "pan"
        | "pan_declaration"
        | "personal"
        | "aadhaar"
        | "address"
        | "declarations"
        | "business"
        | "documents"
        | "bank"
        | "bank_mismatch"
        | "corrections"
        | "review"
        | "esign"
        | "submit"
        | "submitted";
      when?: {
        agentType: ("agent" | "distributor")[];
      };
    }[];
  };
  changes: {
    after?: any;
    before?: any;
    path: string;
  }[];
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  version: number;
};
export type PostAdminOnboardingConfigV1ByIdConvertApiArg = {
  id: string;
  body: {
    expectedChecksum?: string;
  };
};
export type PostAdminOnboardingConfigV1ByIdPublishApiResponse = /** status 200 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  version: number;
};
export type PostAdminOnboardingConfigV1ByIdPublishApiArg = {
  id: string;
  body: {
    expectedChecksum: string;
    expectedCurrentVersion: number | null;
  };
};
export type PostAdminOnboardingConfigV1ByIdRollbackApiResponse =
  /** status 201 Default Response */ {
    checksum: string;
    createdAt: string;
    createdBy: string;
    id: string;
    publishedAt: string | null;
    publishedBy: string | null;
    status: "draft" | "published" | "retired";
    version: number;
  };
export type PostAdminOnboardingConfigV1ByIdRollbackApiArg = {
  id: string;
  body: {
    expectedCurrentVersion: number | null;
  };
};
export type ListAdminOverdueBatchesApiResponse = /** status 200 Default Response */ {
  items: {
    addedCount: number;
    asOfDate: string;
    createdAt: string;
    digest: string;
    id: string;
    isCorrection: boolean;
    reason: string;
    removedCount: number;
    totalRows: number;
    unchangedCount: number;
    updatedCount: number;
    uploadedBy: string | null;
    warningCount: number;
  }[];
  nextCursor: string | null;
};
export type ListAdminOverdueBatchesApiArg = {
  cursor?: string;
  limit?: number;
};
export type GetAdminOverdueBatchApiResponse = /** status 200 Default Response */ {
  addedCount: number;
  asOfDate: string;
  createdAt: string;
  digest: string;
  id: string;
  isCorrection: boolean;
  reason: string;
  removedCount: number;
  totalRows: number;
  unchangedCount: number;
  updatedCount: number;
  uploadedBy: string | null;
  warningCount: number;
};
export type GetAdminOverdueBatchApiArg = {
  id: string;
};
export type CommitAdminOverdueImportApiResponse = /** status 200 Default Response */ {
  addedCount: number;
  asOfDate: string;
  createdAt: string;
  digest: string;
  id: string;
  isCorrection: boolean;
  reason: string;
  removedCount: number;
  totalRows: number;
  unchangedCount: number;
  updatedCount: number;
  uploadedBy: string | null;
  warningCount: number;
};
export type CommitAdminOverdueImportApiArg = {
  body: {
    confirm?: boolean;
    csv: string;
    digest: string;
    reason: string;
  };
};
export type PreviewAdminOverdueImportApiResponse = /** status 200 Default Response */ {
  addedCount: number;
  asOfDate: string | null;
  digest: string;
  errorRows: number;
  errors: {
    code: string;
    column: string;
    row: number;
  }[];
  errorsTruncated: boolean;
  isCorrection: boolean;
  olderAsOfDate: boolean;
  removedCount: number;
  requiresConfirm: boolean;
  totalErrors: number;
  totalRows: number;
  totalWarnings: number;
  unchangedCount: number;
  updatedCount: number;
  valid: boolean;
  validRows: number;
  warnings: {
    code: string;
    column: string;
    row: number;
  }[];
  warningsTruncated: boolean;
};
export type PreviewAdminOverdueImportApiArg = {
  body: {
    csv: string;
  };
};
export type DownloadAdminOverdueImportTemplateApiResponse = /** status 200 Default Response */ Blob;
export type DownloadAdminOverdueImportTemplateApiArg = void;
export type GetAdminReportOptionsApiResponse = /** status 200 Default Response */ {
  datasets: {
    columns: {
      aggregates: string[];
      filter: ("select" | "lookup" | "text" | "number") | null;
      key: string;
      label: {
        en: string;
        hi: string;
      };
      plain: boolean;
      type: "text" | "number" | "money" | "date" | "datetime";
    }[];
    key: string;
    label: {
      en: string;
      hi: string;
    };
  }[];
  roles: {
    datasets: string[];
    id: string;
    name: string;
  }[];
};
export type GetAdminReportOptionsApiArg = void;
export type PreviewAdminReportDefinitionApiResponse = /** status 200 Default Response */ {
  date: {
    label: string;
    maxDays: number;
    mode: "range" | "month";
    required: boolean;
    start: {
      from?: string;
      month?: string;
      to?: string;
    } | null;
  } | null;
  filters: {
    key: string;
    kind: "select" | "lookup" | "text" | "number";
    label: string;
    options: {
      label: string;
      value: string;
    }[];
    required: boolean;
    valueType: "text" | "number" | "money" | "date" | "datetime";
  }[];
  levels: {
    columns: {
      label: string;
      type: "text" | "number" | "money" | "date" | "datetime";
    }[];
  }[];
  output: {
    background: boolean;
    download: boolean;
    table: boolean;
  };
};
export type PreviewAdminReportDefinitionApiArg = {
  body: {
    config: {
      dataset: string;
      date?: {
        column: string;
        maxDays: number;
        mode: "range" | "month";
        required: boolean;
        start?: ("today" | "last_7_days" | "this_month") | null;
      } | null;
      filters?: {
        column: string;
        required?: boolean;
      }[];
      fixedFilters?: {
        column: string;
        value: {
          max?: number;
          min?: number;
          text?: string;
          values?: string[];
        };
      }[];
      levels: {
        columns: {
          aggregate?: "count" | "count_distinct" | "sum" | "avg" | "min" | "max";
          column: string;
          label?: {
            en: string;
            hi: string;
          };
        }[];
        sort?: {
          direction: "asc" | "desc";
          index: number;
        }[];
      }[];
      output?: {
        background: boolean;
        download: boolean;
        table: boolean;
      };
    };
    employeeId: string;
    language?: "en" | "hi";
  };
};
export type PreviewAdminReportLookupApiResponse = /** status 200 Default Response */ {
  items: {
    label: string;
    value: string;
  }[];
};
export type PreviewAdminReportLookupApiArg = {
  body: {
    config: {
      dataset: string;
      date?: {
        column: string;
        maxDays: number;
        mode: "range" | "month";
        required: boolean;
        start?: ("today" | "last_7_days" | "this_month") | null;
      } | null;
      filters?: {
        column: string;
        required?: boolean;
      }[];
      fixedFilters?: {
        column: string;
        value: {
          max?: number;
          min?: number;
          text?: string;
          values?: string[];
        };
      }[];
      levels: {
        columns: {
          aggregate?: "count" | "count_distinct" | "sum" | "avg" | "min" | "max";
          column: string;
          label?: {
            en: string;
            hi: string;
          };
        }[];
        sort?: {
          direction: "asc" | "desc";
          index: number;
        }[];
      }[];
      output?: {
        background: boolean;
        download: boolean;
        table: boolean;
      };
    };
    employeeId: string;
    filter: string;
    search?: string;
  };
};
export type PreviewAdminReportRunApiResponse = /** status 200 Default Response */ {
  capped: boolean;
  items: {
    cells: (string | null)[];
    key: string | null;
  }[];
  nextCursor: number | null;
};
export type PreviewAdminReportRunApiArg = {
  body: {
    config: {
      dataset: string;
      date?: {
        column: string;
        maxDays: number;
        mode: "range" | "month";
        required: boolean;
        start?: ("today" | "last_7_days" | "this_month") | null;
      } | null;
      filters?: {
        column: string;
        required?: boolean;
      }[];
      fixedFilters?: {
        column: string;
        value: {
          max?: number;
          min?: number;
          text?: string;
          values?: string[];
        };
      }[];
      levels: {
        columns: {
          aggregate?: "count" | "count_distinct" | "sum" | "avg" | "min" | "max";
          column: string;
          label?: {
            en: string;
            hi: string;
          };
        }[];
        sort?: {
          direction: "asc" | "desc";
          index: number;
        }[];
      }[];
      output?: {
        background: boolean;
        download: boolean;
        table: boolean;
      };
    };
    cursor?: number;
    date?: {
      from?: string;
      month?: string;
      to?: string;
    };
    employeeId: string;
    filters?: {
      key: string;
      value: {
        max?: number;
        min?: number;
        text?: string;
        values?: string[];
      };
    }[];
    language?: "en" | "hi";
    limit?: number;
    path?: string[];
  };
};
export type ListAdminReportsApiResponse = /** status 200 Default Response */ {
  items: {
    createdAt: string;
    id: string;
    latest: {
      createdAt: string;
      groupEn: string;
      groupHi: string;
      id: string;
      nameEn: string;
      nameHi: string;
      versionNo: number;
    };
    publishedVersionId: string | null;
    publishedVersionNo: number | null;
    status: "active" | "archived";
    updatedAt: string;
    version: number;
  }[];
};
export type ListAdminReportsApiArg = void;
export type CreateAdminReportApiResponse = /** status 201 Default Response */ {
  createdAt: string;
  id: string;
  latest: {
    config: {
      dataset: string;
      date: {
        column: string;
        maxDays: number;
        mode: "range" | "month";
        required: boolean;
        start: ("today" | "last_7_days" | "this_month") | null;
      } | null;
      filters: {
        column: string;
        required: boolean;
      }[];
      fixedFilters: {
        column: string;
        value: {
          max?: number;
          min?: number;
          text?: string;
          values?: string[];
        };
      }[];
      levels: {
        columns: {
          aggregate?: "count" | "count_distinct" | "sum" | "avg" | "min" | "max";
          column: string;
          label?: {
            en: string;
            hi: string;
          };
        }[];
        sort: {
          direction: "asc" | "desc";
          index: number;
        }[];
      }[];
      output: {
        background: boolean;
        download: boolean;
        table: boolean;
      };
    } | null;
    createdAt: string;
    groupEn: string;
    groupHi: string;
    id: string;
    nameEn: string;
    nameHi: string;
    roleIds: string[];
    sort: number;
    versionNo: number;
  };
  publishedVersionId: string | null;
  status: "active" | "archived";
  updatedAt: string;
  version: number;
  versions: {
    createdAt: string;
    createdByName: string | null;
    groupEn: string;
    groupHi: string;
    id: string;
    nameEn: string;
    nameHi: string;
    versionNo: number;
  }[];
};
export type CreateAdminReportApiArg = {
  body: {
    config: {
      dataset: string;
      date?: {
        column: string;
        maxDays: number;
        mode: "range" | "month";
        required: boolean;
        start?: ("today" | "last_7_days" | "this_month") | null;
      } | null;
      filters?: {
        column: string;
        required?: boolean;
      }[];
      fixedFilters?: {
        column: string;
        value: {
          max?: number;
          min?: number;
          text?: string;
          values?: string[];
        };
      }[];
      levels: {
        columns: {
          aggregate?: "count" | "count_distinct" | "sum" | "avg" | "min" | "max";
          column: string;
          label?: {
            en: string;
            hi: string;
          };
        }[];
        sort?: {
          direction: "asc" | "desc";
          index: number;
        }[];
      }[];
      output?: {
        background: boolean;
        download: boolean;
        table: boolean;
      };
    };
    groupEn: string;
    groupHi: string;
    nameEn: string;
    nameHi: string;
    reason: string;
    roleIds: string[];
    sort?: number;
  };
};
export type GetAdminReportApiResponse = /** status 200 Default Response */ {
  createdAt: string;
  id: string;
  latest: {
    config: {
      dataset: string;
      date: {
        column: string;
        maxDays: number;
        mode: "range" | "month";
        required: boolean;
        start: ("today" | "last_7_days" | "this_month") | null;
      } | null;
      filters: {
        column: string;
        required: boolean;
      }[];
      fixedFilters: {
        column: string;
        value: {
          max?: number;
          min?: number;
          text?: string;
          values?: string[];
        };
      }[];
      levels: {
        columns: {
          aggregate?: "count" | "count_distinct" | "sum" | "avg" | "min" | "max";
          column: string;
          label?: {
            en: string;
            hi: string;
          };
        }[];
        sort: {
          direction: "asc" | "desc";
          index: number;
        }[];
      }[];
      output: {
        background: boolean;
        download: boolean;
        table: boolean;
      };
    } | null;
    createdAt: string;
    groupEn: string;
    groupHi: string;
    id: string;
    nameEn: string;
    nameHi: string;
    roleIds: string[];
    sort: number;
    versionNo: number;
  };
  publishedVersionId: string | null;
  status: "active" | "archived";
  updatedAt: string;
  version: number;
  versions: {
    createdAt: string;
    createdByName: string | null;
    groupEn: string;
    groupHi: string;
    id: string;
    nameEn: string;
    nameHi: string;
    versionNo: number;
  }[];
};
export type GetAdminReportApiArg = {
  id: string;
};
export type PublishAdminReportApiResponse = /** status 200 Default Response */ {
  createdAt: string;
  id: string;
  latest: {
    config: {
      dataset: string;
      date: {
        column: string;
        maxDays: number;
        mode: "range" | "month";
        required: boolean;
        start: ("today" | "last_7_days" | "this_month") | null;
      } | null;
      filters: {
        column: string;
        required: boolean;
      }[];
      fixedFilters: {
        column: string;
        value: {
          max?: number;
          min?: number;
          text?: string;
          values?: string[];
        };
      }[];
      levels: {
        columns: {
          aggregate?: "count" | "count_distinct" | "sum" | "avg" | "min" | "max";
          column: string;
          label?: {
            en: string;
            hi: string;
          };
        }[];
        sort: {
          direction: "asc" | "desc";
          index: number;
        }[];
      }[];
      output: {
        background: boolean;
        download: boolean;
        table: boolean;
      };
    } | null;
    createdAt: string;
    groupEn: string;
    groupHi: string;
    id: string;
    nameEn: string;
    nameHi: string;
    roleIds: string[];
    sort: number;
    versionNo: number;
  };
  publishedVersionId: string | null;
  status: "active" | "archived";
  updatedAt: string;
  version: number;
  versions: {
    createdAt: string;
    createdByName: string | null;
    groupEn: string;
    groupHi: string;
    id: string;
    nameEn: string;
    nameHi: string;
    versionNo: number;
  }[];
};
export type PublishAdminReportApiArg = {
  id: string;
  body: {
    expectedVersion: number;
    reason: string;
    versionId: string;
  };
};
export type SetAdminReportStatusApiResponse = /** status 200 Default Response */ {
  createdAt: string;
  id: string;
  latest: {
    config: {
      dataset: string;
      date: {
        column: string;
        maxDays: number;
        mode: "range" | "month";
        required: boolean;
        start: ("today" | "last_7_days" | "this_month") | null;
      } | null;
      filters: {
        column: string;
        required: boolean;
      }[];
      fixedFilters: {
        column: string;
        value: {
          max?: number;
          min?: number;
          text?: string;
          values?: string[];
        };
      }[];
      levels: {
        columns: {
          aggregate?: "count" | "count_distinct" | "sum" | "avg" | "min" | "max";
          column: string;
          label?: {
            en: string;
            hi: string;
          };
        }[];
        sort: {
          direction: "asc" | "desc";
          index: number;
        }[];
      }[];
      output: {
        background: boolean;
        download: boolean;
        table: boolean;
      };
    } | null;
    createdAt: string;
    groupEn: string;
    groupHi: string;
    id: string;
    nameEn: string;
    nameHi: string;
    roleIds: string[];
    sort: number;
    versionNo: number;
  };
  publishedVersionId: string | null;
  status: "active" | "archived";
  updatedAt: string;
  version: number;
  versions: {
    createdAt: string;
    createdByName: string | null;
    groupEn: string;
    groupHi: string;
    id: string;
    nameEn: string;
    nameHi: string;
    versionNo: number;
  }[];
};
export type SetAdminReportStatusApiArg = {
  id: string;
  body: {
    expectedVersion: number;
    reason: string;
    status: "active" | "archived";
  };
};
export type SaveAdminReportVersionApiResponse = /** status 200 Default Response */ {
  createdAt: string;
  id: string;
  latest: {
    config: {
      dataset: string;
      date: {
        column: string;
        maxDays: number;
        mode: "range" | "month";
        required: boolean;
        start: ("today" | "last_7_days" | "this_month") | null;
      } | null;
      filters: {
        column: string;
        required: boolean;
      }[];
      fixedFilters: {
        column: string;
        value: {
          max?: number;
          min?: number;
          text?: string;
          values?: string[];
        };
      }[];
      levels: {
        columns: {
          aggregate?: "count" | "count_distinct" | "sum" | "avg" | "min" | "max";
          column: string;
          label?: {
            en: string;
            hi: string;
          };
        }[];
        sort: {
          direction: "asc" | "desc";
          index: number;
        }[];
      }[];
      output: {
        background: boolean;
        download: boolean;
        table: boolean;
      };
    } | null;
    createdAt: string;
    groupEn: string;
    groupHi: string;
    id: string;
    nameEn: string;
    nameHi: string;
    roleIds: string[];
    sort: number;
    versionNo: number;
  };
  publishedVersionId: string | null;
  status: "active" | "archived";
  updatedAt: string;
  version: number;
  versions: {
    createdAt: string;
    createdByName: string | null;
    groupEn: string;
    groupHi: string;
    id: string;
    nameEn: string;
    nameHi: string;
    versionNo: number;
  }[];
};
export type SaveAdminReportVersionApiArg = {
  id: string;
  body: {
    config: {
      dataset: string;
      date?: {
        column: string;
        maxDays: number;
        mode: "range" | "month";
        required: boolean;
        start?: ("today" | "last_7_days" | "this_month") | null;
      } | null;
      filters?: {
        column: string;
        required?: boolean;
      }[];
      fixedFilters?: {
        column: string;
        value: {
          max?: number;
          min?: number;
          text?: string;
          values?: string[];
        };
      }[];
      levels: {
        columns: {
          aggregate?: "count" | "count_distinct" | "sum" | "avg" | "min" | "max";
          column: string;
          label?: {
            en: string;
            hi: string;
          };
        }[];
        sort?: {
          direction: "asc" | "desc";
          index: number;
        }[];
      }[];
      output?: {
        background: boolean;
        download: boolean;
        table: boolean;
      };
    };
    expectedVersion: number;
    groupEn: string;
    groupHi: string;
    nameEn: string;
    nameHi: string;
    reason: string;
    roleIds: string[];
    sort?: number;
  };
};
export type GetAdminReportVersionApiResponse = /** status 200 Default Response */ {
  config: {
    dataset: string;
    date: {
      column: string;
      maxDays: number;
      mode: "range" | "month";
      required: boolean;
      start: ("today" | "last_7_days" | "this_month") | null;
    } | null;
    filters: {
      column: string;
      required: boolean;
    }[];
    fixedFilters: {
      column: string;
      value: {
        max?: number;
        min?: number;
        text?: string;
        values?: string[];
      };
    }[];
    levels: {
      columns: {
        aggregate?: "count" | "count_distinct" | "sum" | "avg" | "min" | "max";
        column: string;
        label?: {
          en: string;
          hi: string;
        };
      }[];
      sort: {
        direction: "asc" | "desc";
        index: number;
      }[];
    }[];
    output: {
      background: boolean;
      download: boolean;
      table: boolean;
    };
  } | null;
  createdAt: string;
  groupEn: string;
  groupHi: string;
  id: string;
  nameEn: string;
  nameHi: string;
  roleIds: string[];
  sort: number;
  versionNo: number;
};
export type GetAdminReportVersionApiArg = {
  id: string;
  versionId: string;
};
export type GetAdminRolesV1PermissionsApiResponse = /** status 200 Default Response */ {
  permissions: {
    code: string;
    description: string;
    label: string;
    labelKey: string;
    portal: "admin" | "kyc" | "support" | "sales";
    scopeType: ("option_list" | "journey" | "locale") | null;
  }[];
};
export type GetAdminRolesV1PermissionsApiArg = void;
export type GetAdminRolesV1ResponsibilitiesApiResponse = /** status 200 Default Response */ {
  responsibilities: {
    createdAt: string;
    description: string;
    id: string;
    isSystem: boolean;
    name: string;
    permissions: {
      permission:
        | "admin.auth-settings.read"
        | "admin.auth-settings.edit"
        | "admin.security-settings.read"
        | "admin.security-settings.edit"
        | "admin.default-services.read"
        | "admin.default-services.edit"
        | "admin.users.read"
        | "admin.users.manage"
        | "admin.credit-accounts.manage"
        | "admin.credit-requests.read"
        | "admin.credit-requests.decide"
        | "admin.agents.read"
        | "admin.agents.manage"
        | "admin.agents.proofs.edit"
        | "admin.agents.kyc.read"
        | "admin.agents.credentials.reset"
        | "admin.agents.integrity-exemption.manage"
        | "admin.agents.status.manage"
        | "admin.services.read"
        | "admin.services.manage"
        | "admin.iibf.read"
        | "admin.iibf.review"
        | "admin.content.manage"
        | "admin.incidents.manage"
        | "admin.downloads.manage"
        | "admin.onboarding-config.read"
        | "admin.onboarding-config.edit"
        | "admin.onboarding-config.publish"
        | "admin.sdk-config.read"
        | "admin.sdk-config.edit"
        | "admin.sdk-config.publish"
        | "admin.sdk-options.edit"
        | "admin.i18n.read"
        | "admin.i18n.translate"
        | "admin.i18n.publish"
        | "admin.attendance.read"
        | "admin.attendance.correct"
        | "admin.attendance.settings"
        | "admin.roles.manage"
        | "admin.employees.read"
        | "admin.employees.manage"
        | "admin.hierarchy.read"
        | "admin.hierarchy.manage"
        | "admin.overdue.read"
        | "admin.overdue.manage"
        | "admin.report-config.read"
        | "admin.report-config.manage"
        | "kyc.cases.read"
        | "kyc.cases.mine"
        | "kyc.cases.decide"
        | "kyc.cases.manage"
        | "kyc.documents.verify"
        | "kyc.crm.read"
        | "kyc.profile.edit"
        | "kyc.reasons.manage"
        | "support.tickets.read"
        | "support.tickets.reply"
        | "sales.team.read"
        | "sales.leads.read"
        | "sales.leads.create"
        | "sales.leads.remap"
        | "sales.attendance.self"
        | "sales.attendance.team"
        | "sales.joiners.read"
        | "sales.visits.read"
        | "sales.visits.create"
        | "sales.dsr.read"
        | "sales.reports.read"
        | "sales.overdue.read"
        | "sales.overdue.capture";
      scopes: string[] | null;
    }[];
    status: "active" | "disabled";
    updatedAt: string;
  }[];
};
export type GetAdminRolesV1ResponsibilitiesApiArg = void;
export type PostAdminRolesV1ResponsibilitiesApiResponse = /** status 201 Default Response */ {
  createdAt: string;
  description: string;
  id: string;
  isSystem: boolean;
  name: string;
  permissions: {
    permission:
      | "admin.auth-settings.read"
      | "admin.auth-settings.edit"
      | "admin.security-settings.read"
      | "admin.security-settings.edit"
      | "admin.default-services.read"
      | "admin.default-services.edit"
      | "admin.users.read"
      | "admin.users.manage"
      | "admin.credit-accounts.manage"
      | "admin.credit-requests.read"
      | "admin.credit-requests.decide"
      | "admin.agents.read"
      | "admin.agents.manage"
      | "admin.agents.proofs.edit"
      | "admin.agents.kyc.read"
      | "admin.agents.credentials.reset"
      | "admin.agents.integrity-exemption.manage"
      | "admin.agents.status.manage"
      | "admin.services.read"
      | "admin.services.manage"
      | "admin.iibf.read"
      | "admin.iibf.review"
      | "admin.content.manage"
      | "admin.incidents.manage"
      | "admin.downloads.manage"
      | "admin.onboarding-config.read"
      | "admin.onboarding-config.edit"
      | "admin.onboarding-config.publish"
      | "admin.sdk-config.read"
      | "admin.sdk-config.edit"
      | "admin.sdk-config.publish"
      | "admin.sdk-options.edit"
      | "admin.i18n.read"
      | "admin.i18n.translate"
      | "admin.i18n.publish"
      | "admin.attendance.read"
      | "admin.attendance.correct"
      | "admin.attendance.settings"
      | "admin.roles.manage"
      | "admin.employees.read"
      | "admin.employees.manage"
      | "admin.hierarchy.read"
      | "admin.hierarchy.manage"
      | "admin.overdue.read"
      | "admin.overdue.manage"
      | "admin.report-config.read"
      | "admin.report-config.manage"
      | "kyc.cases.read"
      | "kyc.cases.mine"
      | "kyc.cases.decide"
      | "kyc.cases.manage"
      | "kyc.documents.verify"
      | "kyc.crm.read"
      | "kyc.profile.edit"
      | "kyc.reasons.manage"
      | "support.tickets.read"
      | "support.tickets.reply"
      | "sales.team.read"
      | "sales.leads.read"
      | "sales.leads.create"
      | "sales.leads.remap"
      | "sales.attendance.self"
      | "sales.attendance.team"
      | "sales.joiners.read"
      | "sales.visits.read"
      | "sales.visits.create"
      | "sales.dsr.read"
      | "sales.reports.read"
      | "sales.overdue.read"
      | "sales.overdue.capture";
    scopes: string[] | null;
  }[];
  status: "active" | "disabled";
  updatedAt: string;
};
export type PostAdminRolesV1ResponsibilitiesApiArg = {
  body: {
    description?: string;
    name: string;
    permissions: {
      permission:
        | "admin.auth-settings.read"
        | "admin.auth-settings.edit"
        | "admin.security-settings.read"
        | "admin.security-settings.edit"
        | "admin.default-services.read"
        | "admin.default-services.edit"
        | "admin.users.read"
        | "admin.users.manage"
        | "admin.credit-accounts.manage"
        | "admin.credit-requests.read"
        | "admin.credit-requests.decide"
        | "admin.agents.read"
        | "admin.agents.manage"
        | "admin.agents.proofs.edit"
        | "admin.agents.kyc.read"
        | "admin.agents.credentials.reset"
        | "admin.agents.integrity-exemption.manage"
        | "admin.agents.status.manage"
        | "admin.services.read"
        | "admin.services.manage"
        | "admin.iibf.read"
        | "admin.iibf.review"
        | "admin.content.manage"
        | "admin.incidents.manage"
        | "admin.downloads.manage"
        | "admin.onboarding-config.read"
        | "admin.onboarding-config.edit"
        | "admin.onboarding-config.publish"
        | "admin.sdk-config.read"
        | "admin.sdk-config.edit"
        | "admin.sdk-config.publish"
        | "admin.sdk-options.edit"
        | "admin.i18n.read"
        | "admin.i18n.translate"
        | "admin.i18n.publish"
        | "admin.attendance.read"
        | "admin.attendance.correct"
        | "admin.attendance.settings"
        | "admin.roles.manage"
        | "admin.employees.read"
        | "admin.employees.manage"
        | "admin.hierarchy.read"
        | "admin.hierarchy.manage"
        | "admin.overdue.read"
        | "admin.overdue.manage"
        | "admin.report-config.read"
        | "admin.report-config.manage"
        | "kyc.cases.read"
        | "kyc.cases.mine"
        | "kyc.cases.decide"
        | "kyc.cases.manage"
        | "kyc.documents.verify"
        | "kyc.crm.read"
        | "kyc.profile.edit"
        | "kyc.reasons.manage"
        | "support.tickets.read"
        | "support.tickets.reply"
        | "sales.team.read"
        | "sales.leads.read"
        | "sales.leads.create"
        | "sales.leads.remap"
        | "sales.attendance.self"
        | "sales.attendance.team"
        | "sales.joiners.read"
        | "sales.visits.read"
        | "sales.visits.create"
        | "sales.dsr.read"
        | "sales.reports.read"
        | "sales.overdue.read"
        | "sales.overdue.capture";
      scopes: string[] | null;
    }[];
  };
};
export type PatchAdminRolesV1ResponsibilitiesByIdApiResponse = /** status 200 Default Response */ {
  createdAt: string;
  description: string;
  id: string;
  isSystem: boolean;
  name: string;
  permissions: {
    permission:
      | "admin.auth-settings.read"
      | "admin.auth-settings.edit"
      | "admin.security-settings.read"
      | "admin.security-settings.edit"
      | "admin.default-services.read"
      | "admin.default-services.edit"
      | "admin.users.read"
      | "admin.users.manage"
      | "admin.credit-accounts.manage"
      | "admin.credit-requests.read"
      | "admin.credit-requests.decide"
      | "admin.agents.read"
      | "admin.agents.manage"
      | "admin.agents.proofs.edit"
      | "admin.agents.kyc.read"
      | "admin.agents.credentials.reset"
      | "admin.agents.integrity-exemption.manage"
      | "admin.agents.status.manage"
      | "admin.services.read"
      | "admin.services.manage"
      | "admin.iibf.read"
      | "admin.iibf.review"
      | "admin.content.manage"
      | "admin.incidents.manage"
      | "admin.downloads.manage"
      | "admin.onboarding-config.read"
      | "admin.onboarding-config.edit"
      | "admin.onboarding-config.publish"
      | "admin.sdk-config.read"
      | "admin.sdk-config.edit"
      | "admin.sdk-config.publish"
      | "admin.sdk-options.edit"
      | "admin.i18n.read"
      | "admin.i18n.translate"
      | "admin.i18n.publish"
      | "admin.attendance.read"
      | "admin.attendance.correct"
      | "admin.attendance.settings"
      | "admin.roles.manage"
      | "admin.employees.read"
      | "admin.employees.manage"
      | "admin.hierarchy.read"
      | "admin.hierarchy.manage"
      | "admin.overdue.read"
      | "admin.overdue.manage"
      | "admin.report-config.read"
      | "admin.report-config.manage"
      | "kyc.cases.read"
      | "kyc.cases.mine"
      | "kyc.cases.decide"
      | "kyc.cases.manage"
      | "kyc.documents.verify"
      | "kyc.crm.read"
      | "kyc.profile.edit"
      | "kyc.reasons.manage"
      | "support.tickets.read"
      | "support.tickets.reply"
      | "sales.team.read"
      | "sales.leads.read"
      | "sales.leads.create"
      | "sales.leads.remap"
      | "sales.attendance.self"
      | "sales.attendance.team"
      | "sales.joiners.read"
      | "sales.visits.read"
      | "sales.visits.create"
      | "sales.dsr.read"
      | "sales.reports.read"
      | "sales.overdue.read"
      | "sales.overdue.capture";
    scopes: string[] | null;
  }[];
  status: "active" | "disabled";
  updatedAt: string;
};
export type PatchAdminRolesV1ResponsibilitiesByIdApiArg = {
  id: string;
  body: {
    description?: string;
    name?: string;
    permissions?: {
      permission:
        | "admin.auth-settings.read"
        | "admin.auth-settings.edit"
        | "admin.security-settings.read"
        | "admin.security-settings.edit"
        | "admin.default-services.read"
        | "admin.default-services.edit"
        | "admin.users.read"
        | "admin.users.manage"
        | "admin.credit-accounts.manage"
        | "admin.credit-requests.read"
        | "admin.credit-requests.decide"
        | "admin.agents.read"
        | "admin.agents.manage"
        | "admin.agents.proofs.edit"
        | "admin.agents.kyc.read"
        | "admin.agents.credentials.reset"
        | "admin.agents.integrity-exemption.manage"
        | "admin.agents.status.manage"
        | "admin.services.read"
        | "admin.services.manage"
        | "admin.iibf.read"
        | "admin.iibf.review"
        | "admin.content.manage"
        | "admin.incidents.manage"
        | "admin.downloads.manage"
        | "admin.onboarding-config.read"
        | "admin.onboarding-config.edit"
        | "admin.onboarding-config.publish"
        | "admin.sdk-config.read"
        | "admin.sdk-config.edit"
        | "admin.sdk-config.publish"
        | "admin.sdk-options.edit"
        | "admin.i18n.read"
        | "admin.i18n.translate"
        | "admin.i18n.publish"
        | "admin.attendance.read"
        | "admin.attendance.correct"
        | "admin.attendance.settings"
        | "admin.roles.manage"
        | "admin.employees.read"
        | "admin.employees.manage"
        | "admin.hierarchy.read"
        | "admin.hierarchy.manage"
        | "admin.overdue.read"
        | "admin.overdue.manage"
        | "admin.report-config.read"
        | "admin.report-config.manage"
        | "kyc.cases.read"
        | "kyc.cases.mine"
        | "kyc.cases.decide"
        | "kyc.cases.manage"
        | "kyc.documents.verify"
        | "kyc.crm.read"
        | "kyc.profile.edit"
        | "kyc.reasons.manage"
        | "support.tickets.read"
        | "support.tickets.reply"
        | "sales.team.read"
        | "sales.leads.read"
        | "sales.leads.create"
        | "sales.leads.remap"
        | "sales.attendance.self"
        | "sales.attendance.team"
        | "sales.joiners.read"
        | "sales.visits.read"
        | "sales.visits.create"
        | "sales.dsr.read"
        | "sales.reports.read"
        | "sales.overdue.read"
        | "sales.overdue.capture";
      scopes: string[] | null;
    }[];
    status?: "active" | "disabled";
  };
};
export type GetAdminRolesV1RolesApiResponse = /** status 200 Default Response */ {
  roles: {
    createdAt: string;
    description: string;
    id: string;
    isSystem: boolean;
    name: string;
    portal: "admin" | "kyc" | "support" | "sales";
    responsibilities: {
      id: string;
      name: string;
      status: "active" | "disabled";
    }[];
    status: "active" | "disabled";
    updatedAt: string;
  }[];
};
export type GetAdminRolesV1RolesApiArg = {
  portal?: "admin" | "kyc" | "support" | "sales";
};
export type PostAdminRolesV1RolesApiResponse = /** status 201 Default Response */ {
  createdAt: string;
  description: string;
  id: string;
  isSystem: boolean;
  name: string;
  portal: "admin" | "kyc" | "support" | "sales";
  responsibilities: {
    id: string;
    name: string;
    status: "active" | "disabled";
  }[];
  status: "active" | "disabled";
  updatedAt: string;
};
export type PostAdminRolesV1RolesApiArg = {
  body: {
    description?: string;
    name: string;
    portal: "admin" | "kyc" | "support" | "sales";
    responsibilityIds: string[];
  };
};
export type PatchAdminRolesV1RolesByIdApiResponse = /** status 200 Default Response */ {
  createdAt: string;
  description: string;
  id: string;
  isSystem: boolean;
  name: string;
  portal: "admin" | "kyc" | "support" | "sales";
  responsibilities: {
    id: string;
    name: string;
    status: "active" | "disabled";
  }[];
  status: "active" | "disabled";
  updatedAt: string;
};
export type PatchAdminRolesV1RolesByIdApiArg = {
  id: string;
  body: {
    description?: string;
    name?: string;
    responsibilityIds?: string[];
    status?: "active" | "disabled";
  };
};
export type GetAdminRolesV1RolesByIdEmployeesApiResponse = /** status 200 Default Response */ {
  employees: {
    email: string;
    grantedAt: string;
    grantedBy: string | null;
    name: string;
    revokedAt: string | null;
    status: "active" | "revoked";
    userId: string;
  }[];
};
export type GetAdminRolesV1RolesByIdEmployeesApiArg = {
  id: string;
};
export type GetAdminRolesV1UsersApiResponse = /** status 200 Default Response */ {
  users: {
    disabled: boolean;
    email: string;
    id: string;
    name: string;
    role: string;
    roles: {
      grantedAt: string;
      portal: "admin" | "kyc" | "support" | "sales";
      roleId: string;
      roleName: string;
      status: "active" | "revoked";
    }[];
  }[];
};
export type GetAdminRolesV1UsersApiArg = void;
export type PostAdminRolesV1UsersByUserIdRolesApiResponse = /** status 200 Default Response */ {
  roleId: string;
  status: "active" | "revoked";
  userId: string;
};
export type PostAdminRolesV1UsersByUserIdRolesApiArg = {
  userId: string;
  body: {
    roleId: string;
  };
};
export type PostAdminRolesV1UsersByUserIdRolesByRoleIdRevokeApiResponse =
  /** status 200 Default Response */ {
    roleId: string;
    status: "active" | "revoked";
    userId: string;
  };
export type PostAdminRolesV1UsersByUserIdRolesByRoleIdRevokeApiArg = {
  userId: string;
  roleId: string;
};
export type GetAdminRolesV1WhoCanApiResponse = /** status 200 Default Response */ {
  users: {
    email: string;
    grants: {
      portal: "admin" | "kyc" | "support" | "sales";
      responsibilityName: string;
      roleId: string;
      roleName: string;
      scopes: string[] | null;
    }[];
    name: string;
    userId: string;
  }[];
};
export type GetAdminRolesV1WhoCanApiArg = {
  permission:
    | "admin.auth-settings.read"
    | "admin.auth-settings.edit"
    | "admin.security-settings.read"
    | "admin.security-settings.edit"
    | "admin.default-services.read"
    | "admin.default-services.edit"
    | "admin.users.read"
    | "admin.users.manage"
    | "admin.credit-accounts.manage"
    | "admin.credit-requests.read"
    | "admin.credit-requests.decide"
    | "admin.agents.read"
    | "admin.agents.manage"
    | "admin.agents.proofs.edit"
    | "admin.agents.kyc.read"
    | "admin.agents.credentials.reset"
    | "admin.agents.integrity-exemption.manage"
    | "admin.agents.status.manage"
    | "admin.services.read"
    | "admin.services.manage"
    | "admin.iibf.read"
    | "admin.iibf.review"
    | "admin.content.manage"
    | "admin.incidents.manage"
    | "admin.downloads.manage"
    | "admin.onboarding-config.read"
    | "admin.onboarding-config.edit"
    | "admin.onboarding-config.publish"
    | "admin.sdk-config.read"
    | "admin.sdk-config.edit"
    | "admin.sdk-config.publish"
    | "admin.sdk-options.edit"
    | "admin.i18n.read"
    | "admin.i18n.translate"
    | "admin.i18n.publish"
    | "admin.attendance.read"
    | "admin.attendance.correct"
    | "admin.attendance.settings"
    | "admin.roles.manage"
    | "admin.employees.read"
    | "admin.employees.manage"
    | "admin.hierarchy.read"
    | "admin.hierarchy.manage"
    | "admin.overdue.read"
    | "admin.overdue.manage"
    | "admin.report-config.read"
    | "admin.report-config.manage"
    | "kyc.cases.read"
    | "kyc.cases.mine"
    | "kyc.cases.decide"
    | "kyc.cases.manage"
    | "kyc.documents.verify"
    | "kyc.crm.read"
    | "kyc.profile.edit"
    | "kyc.reasons.manage"
    | "support.tickets.read"
    | "support.tickets.reply"
    | "sales.team.read"
    | "sales.leads.read"
    | "sales.leads.create"
    | "sales.leads.remap"
    | "sales.attendance.self"
    | "sales.attendance.team"
    | "sales.joiners.read"
    | "sales.visits.read"
    | "sales.visits.create"
    | "sales.dsr.read"
    | "sales.reports.read"
    | "sales.overdue.read"
    | "sales.overdue.capture";
  scope?: string;
};
export type ListAdminSdkConfigsApiResponse = /** status 200 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  key: string;
  kind: "brand" | "journey";
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  updatedAt: string;
  version: number;
}[];
export type ListAdminSdkConfigsApiArg = {
  kind?: "brand" | "journey";
  key?: string;
  status?: "draft" | "published" | "retired";
};
export type CreateAdminSdkConfigApiResponse = /** status 201 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  key: string;
  kind: "brand" | "journey";
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  updatedAt: string;
  version: number;
};
export type CreateAdminSdkConfigApiArg = {
  body: {
    body?: any;
    key: string;
    kind: "brand" | "journey";
    sourceId?: string;
  };
};
export type DiffAdminSdkConfigsApiResponse = /** status 200 Default Response */ {
  changes: {
    after?: any;
    before?: any;
    path: string;
  }[];
  fromVersion: number | null;
  toChecksum: string;
  toVersion: number;
};
export type DiffAdminSdkConfigsApiArg = {
  /** Defaults to the current published version. */
  fromId?: string;
  toId: string;
};
export type GetAdminSdkConfigApiResponse = /** status 200 Default Response */ {
  body:
    | {
        appName: {
          en: string;
          key: string;
        };
        chrome: {
          navigation: "neutral" | "brand";
          surfaces: "neutral" | "tinted";
        };
        colors?: {
          dark: {
            accent: string;
            background: string;
            border: string;
            borderStrong: string;
            disabledBg: string;
            disabledText: string;
            error: string;
            errorBg: string;
            focusRing: string;
            info: string;
            infoBg: string;
            navigation: string;
            navigationActive: string;
            navigationActiveText: string;
            navigationText: string;
            onPrimary: string;
            onSecondary: string;
            overlay: string;
            primary: string;
            primaryHover: string;
            primaryPressed: string;
            primarySubtle: string;
            secondary: string;
            success: string;
            successBg: string;
            surface: string;
            surfaceElevated: string;
            surfaceSubtle: string;
            textMuted: string;
            textPrimary: string;
            textSecondary: string;
            warning: string;
            warningBg: string;
          };
          light: {
            accent: string;
            background: string;
            border: string;
            borderStrong: string;
            disabledBg: string;
            disabledText: string;
            error: string;
            errorBg: string;
            focusRing: string;
            info: string;
            infoBg: string;
            navigation: string;
            navigationActive: string;
            navigationActiveText: string;
            navigationText: string;
            onPrimary: string;
            onSecondary: string;
            overlay: string;
            primary: string;
            primaryHover: string;
            primaryPressed: string;
            primarySubtle: string;
            secondary: string;
            success: string;
            successBg: string;
            surface: string;
            surfaceElevated: string;
            surfaceSubtle: string;
            textMuted: string;
            textPrimary: string;
            textSecondary: string;
            warning: string;
            warningBg: string;
          };
        };
        key: string;
        kind: "brand";
        locales: {
          default: string;
          enabled: string[];
        };
        logoUrl: string;
        overrides?: {
          dark?: {
            accent?: string;
            background?: string;
            border?: string;
            borderStrong?: string;
            disabledBg?: string;
            disabledText?: string;
            error?: string;
            errorBg?: string;
            focusRing?: string;
            info?: string;
            infoBg?: string;
            navigation?: string;
            navigationActive?: string;
            navigationActiveText?: string;
            navigationText?: string;
            onPrimary?: string;
            onSecondary?: string;
            overlay?: string;
            primary?: string;
            primaryHover?: string;
            primaryPressed?: string;
            primarySubtle?: string;
            secondary?: string;
            success?: string;
            successBg?: string;
            surface?: string;
            surfaceElevated?: string;
            surfaceSubtle?: string;
            textMuted?: string;
            textPrimary?: string;
            textSecondary?: string;
            warning?: string;
            warningBg?: string;
          };
          light?: {
            accent?: string;
            background?: string;
            border?: string;
            borderStrong?: string;
            disabledBg?: string;
            disabledText?: string;
            error?: string;
            errorBg?: string;
            focusRing?: string;
            info?: string;
            infoBg?: string;
            navigation?: string;
            navigationActive?: string;
            navigationActiveText?: string;
            navigationText?: string;
            onPrimary?: string;
            onSecondary?: string;
            overlay?: string;
            primary?: string;
            primaryHover?: string;
            primaryPressed?: string;
            primarySubtle?: string;
            secondary?: string;
            success?: string;
            successBg?: string;
            surface?: string;
            surfaceElevated?: string;
            surfaceSubtle?: string;
            textMuted?: string;
            textPrimary?: string;
            textSecondary?: string;
            warning?: string;
            warningBg?: string;
          };
        };
        palette: "graphite-emerald" | "emerald-green" | "petrol-teal" | "custom";
        radii: {
          lg: number;
          md: number;
          pill: number;
          sm: number;
          xl: number;
          xs: number;
        };
        schemaVersion: 1;
        typography: {
          body: number;
          caption: number;
          font:
            | {
                preset: "inter" | "ibm-plex-sans" | "noto-sans" | "system";
              }
            | {
                custom: {
                  family: string;
                  files: {
                    sha256: string;
                    style: "normal" | "italic";
                    url: string;
                    weight: 400 | 500 | 600 | 700;
                  }[];
                };
              };
          pageTitle: number;
          sectionTitle: number;
          small: number;
        };
      }
    | {
        allowedOrigins: string[];
        entry: {
          estimate?: {
            en: string;
            key: string;
          };
          purpose: {
            en: string;
            key: string;
          };
          title: {
            en: string;
            key: string;
          };
        };
        id: string;
        kind: "journey";
        minSdkVersion: string;
        offline: {
          drafts: boolean;
          maxAgeHours: number;
          queue: boolean;
        };
        prefill?: {
          [key: string]: string;
        };
        schemaVersion: 1;
        startStep: string;
        steps: (
          | {
              capture: {
                allowGallery?: boolean;
                compression?: {
                  maxBytes: number;
                  maxDimension: number;
                  quality: number;
                };
                count?: {
                  max: number;
                  min: number;
                };
                document?: {
                  allowMlKitScanner?: boolean;
                };
                face?: {
                  maxBrightness?: number;
                  maxEulerY?: number;
                  maxEulerZ?: number;
                  maxSizeRatio?: number;
                  minBrightness?: number;
                  minEyeOpenProb?: number;
                  minLaplacianVariance?: number;
                  minSizeRatio?: number;
                  stableHoldMs?: number;
                };
                flash?: "AUTO" | "ON" | "OFF";
                instructions?: {
                  en: string;
                  key: string;
                };
                lens?: "BACK" | "FRONT";
                liveness?: {
                  challengeCount?: number;
                  challenges?: ("BLINK" | "SMILE" | "TURN_LEFT" | "TURN_RIGHT")[];
                  maxAttempts?: number;
                  smileThreshold?: number;
                  timeoutMs?: number;
                  yawThreshold?: number;
                };
                mode: "PHOTO" | "SELFIE" | "LIVENESS" | "BARCODE" | "OCR" | "DOCUMENT";
                ocr?: {
                  extractor?: "pan" | "regex";
                  live?: boolean;
                  pattern?: string;
                };
                overlay?: "NONE" | "RECT" | "ID_CARD" | "A4" | "OVAL";
                sampleImageUrl?: string;
                scan?: {
                  continuous?: boolean;
                  formats?: (
                    | "QR"
                    | "AZTEC"
                    | "CODE_128"
                    | "CODE_39"
                    | "EAN_13"
                    | "EAN_8"
                    | "PDF_417"
                    | "DATA_MATRIX"
                    | "ALL"
                  )[];
                  parser?: "raw" | "panQr" | "upiQr";
                };
                stamp?: {
                  address?: boolean;
                  dateTime?: boolean;
                  latLong?: boolean;
                };
              };
              group?: {
                en: string;
                key: string;
              };
              id: string;
              kind: "capture";
              next:
                | string
                | {
                    goto: string;
                    when?:
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                          )[];
                        };
                  }[];
              outputKey?: string;
              required: boolean;
              requiredIf?:
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  };
              title: {
                en: string;
                key: string;
              };
            }
          | {
              group?: {
                en: string;
                key: string;
              };
              id: string;
              kind: "choice";
              options: {
                description?: {
                  en: string;
                  key: string;
                };
                goto?: string;
                hostAction?: string;
                icon?: string;
                label: {
                  en: string;
                  key: string;
                };
                value: string;
              }[];
              outputKey?: string;
              subtitle?: {
                en: string;
                key: string;
              };
              title: {
                en: string;
                key: string;
              };
            }
          | {
              group?: {
                en: string;
                key: string;
              };
              id: string;
              kind: "form";
              next:
                | string
                | {
                    goto: string;
                    when?:
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                          )[];
                        };
                  }[];
              pages: {
                fields: {
                  addressConfig?: {
                    allowManual?: boolean;
                    allowNearbyPlaces?: boolean;
                    allowPincodeLookup?: boolean;
                    nearbySource?: string;
                    parts?: {
                      city?: {
                        label: {
                          en: string;
                          key: string;
                        };
                        payloadKey: string;
                        required: boolean;
                        requiredIf?:
                          | (
                              | {
                                  field: string;
                                  op: "empty" | "notEmpty";
                                }
                              | {
                                  field: string;
                                  op: "eq" | "ne" | "gt" | "lt";
                                  value: string | number | boolean;
                                }
                              | {
                                  field: string;
                                  op: "in" | "notIn";
                                  value: (string | number | boolean)[];
                                }
                              | {
                                  field: string;
                                  op: "hasFlag";
                                  value: string;
                                }
                            )
                          | {
                              all: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                              )[];
                            }
                          | {
                              any: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                              )[];
                            };
                        rules?: (
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "required";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              min: number;
                              type: "minLength";
                            }
                          | {
                              max: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "maxLength";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              pattern: string;
                              type: "pattern";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              min: number;
                              type: "min";
                            }
                          | {
                              max: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "max";
                            }
                          | {
                              date: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "dateMin";
                            }
                          | {
                              date: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "dateMax";
                            }
                          | {
                              dateField: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "timeNotPastIfToday";
                            }
                          | {
                              dateField: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "timeNotFutureIfToday";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "mobileIN";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "email";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "pincode";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "pan";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "aadhaar";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "ifsc";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "latinOnly";
                            }
                          | {
                              field: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "equalsField";
                            }
                          | {
                              max?: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              min?: number;
                              type: "fileCount";
                            }
                          | {
                              maxBytes: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "fileSize";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              mimeTypes: string[];
                              type: "fileMime";
                            }
                          | {
                              maxFaces?: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              minFaces?: number;
                              type: "faceRequired";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "livenessRequired";
                            }
                        )[];
                      };
                      district?: {
                        label: {
                          en: string;
                          key: string;
                        };
                        payloadKey: string;
                        required: boolean;
                        requiredIf?:
                          | (
                              | {
                                  field: string;
                                  op: "empty" | "notEmpty";
                                }
                              | {
                                  field: string;
                                  op: "eq" | "ne" | "gt" | "lt";
                                  value: string | number | boolean;
                                }
                              | {
                                  field: string;
                                  op: "in" | "notIn";
                                  value: (string | number | boolean)[];
                                }
                              | {
                                  field: string;
                                  op: "hasFlag";
                                  value: string;
                                }
                            )
                          | {
                              all: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                              )[];
                            }
                          | {
                              any: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                              )[];
                            };
                        rules?: (
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "required";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              min: number;
                              type: "minLength";
                            }
                          | {
                              max: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "maxLength";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              pattern: string;
                              type: "pattern";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              min: number;
                              type: "min";
                            }
                          | {
                              max: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "max";
                            }
                          | {
                              date: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "dateMin";
                            }
                          | {
                              date: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "dateMax";
                            }
                          | {
                              dateField: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "timeNotPastIfToday";
                            }
                          | {
                              dateField: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "timeNotFutureIfToday";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "mobileIN";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "email";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "pincode";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "pan";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "aadhaar";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "ifsc";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "latinOnly";
                            }
                          | {
                              field: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "equalsField";
                            }
                          | {
                              max?: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              min?: number;
                              type: "fileCount";
                            }
                          | {
                              maxBytes: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "fileSize";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              mimeTypes: string[];
                              type: "fileMime";
                            }
                          | {
                              maxFaces?: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              minFaces?: number;
                              type: "faceRequired";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "livenessRequired";
                            }
                        )[];
                      };
                      line?: {
                        label: {
                          en: string;
                          key: string;
                        };
                        payloadKey: string;
                        required: boolean;
                        requiredIf?:
                          | (
                              | {
                                  field: string;
                                  op: "empty" | "notEmpty";
                                }
                              | {
                                  field: string;
                                  op: "eq" | "ne" | "gt" | "lt";
                                  value: string | number | boolean;
                                }
                              | {
                                  field: string;
                                  op: "in" | "notIn";
                                  value: (string | number | boolean)[];
                                }
                              | {
                                  field: string;
                                  op: "hasFlag";
                                  value: string;
                                }
                            )
                          | {
                              all: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                              )[];
                            }
                          | {
                              any: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                              )[];
                            };
                        rules?: (
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "required";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              min: number;
                              type: "minLength";
                            }
                          | {
                              max: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "maxLength";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              pattern: string;
                              type: "pattern";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              min: number;
                              type: "min";
                            }
                          | {
                              max: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "max";
                            }
                          | {
                              date: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "dateMin";
                            }
                          | {
                              date: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "dateMax";
                            }
                          | {
                              dateField: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "timeNotPastIfToday";
                            }
                          | {
                              dateField: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "timeNotFutureIfToday";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "mobileIN";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "email";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "pincode";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "pan";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "aadhaar";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "ifsc";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "latinOnly";
                            }
                          | {
                              field: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "equalsField";
                            }
                          | {
                              max?: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              min?: number;
                              type: "fileCount";
                            }
                          | {
                              maxBytes: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "fileSize";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              mimeTypes: string[];
                              type: "fileMime";
                            }
                          | {
                              maxFaces?: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              minFaces?: number;
                              type: "faceRequired";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "livenessRequired";
                            }
                        )[];
                      };
                      pincode?: {
                        label: {
                          en: string;
                          key: string;
                        };
                        payloadKey: string;
                        required: boolean;
                        requiredIf?:
                          | (
                              | {
                                  field: string;
                                  op: "empty" | "notEmpty";
                                }
                              | {
                                  field: string;
                                  op: "eq" | "ne" | "gt" | "lt";
                                  value: string | number | boolean;
                                }
                              | {
                                  field: string;
                                  op: "in" | "notIn";
                                  value: (string | number | boolean)[];
                                }
                              | {
                                  field: string;
                                  op: "hasFlag";
                                  value: string;
                                }
                            )
                          | {
                              all: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                              )[];
                            }
                          | {
                              any: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                              )[];
                            };
                        rules?: (
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "required";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              min: number;
                              type: "minLength";
                            }
                          | {
                              max: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "maxLength";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              pattern: string;
                              type: "pattern";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              min: number;
                              type: "min";
                            }
                          | {
                              max: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "max";
                            }
                          | {
                              date: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "dateMin";
                            }
                          | {
                              date: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "dateMax";
                            }
                          | {
                              dateField: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "timeNotPastIfToday";
                            }
                          | {
                              dateField: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "timeNotFutureIfToday";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "mobileIN";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "email";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "pincode";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "pan";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "aadhaar";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "ifsc";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "latinOnly";
                            }
                          | {
                              field: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "equalsField";
                            }
                          | {
                              max?: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              min?: number;
                              type: "fileCount";
                            }
                          | {
                              maxBytes: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "fileSize";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              mimeTypes: string[];
                              type: "fileMime";
                            }
                          | {
                              maxFaces?: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              minFaces?: number;
                              type: "faceRequired";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "livenessRequired";
                            }
                        )[];
                      };
                      state?: {
                        label: {
                          en: string;
                          key: string;
                        };
                        payloadKey: string;
                        required: boolean;
                        requiredIf?:
                          | (
                              | {
                                  field: string;
                                  op: "empty" | "notEmpty";
                                }
                              | {
                                  field: string;
                                  op: "eq" | "ne" | "gt" | "lt";
                                  value: string | number | boolean;
                                }
                              | {
                                  field: string;
                                  op: "in" | "notIn";
                                  value: (string | number | boolean)[];
                                }
                              | {
                                  field: string;
                                  op: "hasFlag";
                                  value: string;
                                }
                            )
                          | {
                              all: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                              )[];
                            }
                          | {
                              any: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                              )[];
                            };
                        rules?: (
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "required";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              min: number;
                              type: "minLength";
                            }
                          | {
                              max: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "maxLength";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              pattern: string;
                              type: "pattern";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              min: number;
                              type: "min";
                            }
                          | {
                              max: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "max";
                            }
                          | {
                              date: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "dateMin";
                            }
                          | {
                              date: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "dateMax";
                            }
                          | {
                              dateField: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "timeNotPastIfToday";
                            }
                          | {
                              dateField: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "timeNotFutureIfToday";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "mobileIN";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "email";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "pincode";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "pan";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "aadhaar";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "ifsc";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "latinOnly";
                            }
                          | {
                              field: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "equalsField";
                            }
                          | {
                              max?: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              min?: number;
                              type: "fileCount";
                            }
                          | {
                              maxBytes: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "fileSize";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              mimeTypes: string[];
                              type: "fileMime";
                            }
                          | {
                              maxFaces?: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              minFaces?: number;
                              type: "faceRequired";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "livenessRequired";
                            }
                        )[];
                      };
                      subDistrict?: {
                        label: {
                          en: string;
                          key: string;
                        };
                        payloadKey: string;
                        required: boolean;
                        requiredIf?:
                          | (
                              | {
                                  field: string;
                                  op: "empty" | "notEmpty";
                                }
                              | {
                                  field: string;
                                  op: "eq" | "ne" | "gt" | "lt";
                                  value: string | number | boolean;
                                }
                              | {
                                  field: string;
                                  op: "in" | "notIn";
                                  value: (string | number | boolean)[];
                                }
                              | {
                                  field: string;
                                  op: "hasFlag";
                                  value: string;
                                }
                            )
                          | {
                              all: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                              )[];
                            }
                          | {
                              any: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | (
                                          | {
                                              field: string;
                                              op: "empty" | "notEmpty";
                                            }
                                          | {
                                              field: string;
                                              op: "eq" | "ne" | "gt" | "lt";
                                              value: string | number | boolean;
                                            }
                                          | {
                                              field: string;
                                              op: "in" | "notIn";
                                              value: (string | number | boolean)[];
                                            }
                                          | {
                                              field: string;
                                              op: "hasFlag";
                                              value: string;
                                            }
                                        )
                                      | {
                                          all: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                      | {
                                          any: (
                                            | {
                                                field: string;
                                                op: "empty" | "notEmpty";
                                              }
                                            | {
                                                field: string;
                                                op: "eq" | "ne" | "gt" | "lt";
                                                value: string | number | boolean;
                                              }
                                            | {
                                                field: string;
                                                op: "in" | "notIn";
                                                value: (string | number | boolean)[];
                                              }
                                            | {
                                                field: string;
                                                op: "hasFlag";
                                                value: string;
                                              }
                                          )[];
                                        }
                                    )[];
                                  }
                              )[];
                            };
                        rules?: (
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "required";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              min: number;
                              type: "minLength";
                            }
                          | {
                              max: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "maxLength";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              pattern: string;
                              type: "pattern";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              min: number;
                              type: "min";
                            }
                          | {
                              max: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "max";
                            }
                          | {
                              date: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "dateMin";
                            }
                          | {
                              date: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "dateMax";
                            }
                          | {
                              dateField: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "timeNotPastIfToday";
                            }
                          | {
                              dateField: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "timeNotFutureIfToday";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "mobileIN";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "email";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "pincode";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "pan";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "aadhaar";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "ifsc";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "latinOnly";
                            }
                          | {
                              field: string;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "equalsField";
                            }
                          | {
                              max?: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              min?: number;
                              type: "fileCount";
                            }
                          | {
                              maxBytes: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "fileSize";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              mimeTypes: string[];
                              type: "fileMime";
                            }
                          | {
                              maxFaces?: number;
                              message: {
                                en: string;
                                key: string;
                              };
                              minFaces?: number;
                              type: "faceRequired";
                            }
                          | {
                              message: {
                                en: string;
                                key: string;
                              };
                              type: "livenessRequired";
                            }
                        )[];
                      };
                    };
                    sourcePayloadKey?: string;
                  };
                  capture?: {
                    allowGallery?: boolean;
                    compression?: {
                      maxBytes: number;
                      maxDimension: number;
                      quality: number;
                    };
                    count?: {
                      max: number;
                      min: number;
                    };
                    document?: {
                      allowMlKitScanner?: boolean;
                    };
                    face?: {
                      maxBrightness?: number;
                      maxEulerY?: number;
                      maxEulerZ?: number;
                      maxSizeRatio?: number;
                      minBrightness?: number;
                      minEyeOpenProb?: number;
                      minLaplacianVariance?: number;
                      minSizeRatio?: number;
                      stableHoldMs?: number;
                    };
                    flash?: "AUTO" | "ON" | "OFF";
                    instructions?: {
                      en: string;
                      key: string;
                    };
                    lens?: "BACK" | "FRONT";
                    liveness?: {
                      challengeCount?: number;
                      challenges?: ("BLINK" | "SMILE" | "TURN_LEFT" | "TURN_RIGHT")[];
                      maxAttempts?: number;
                      smileThreshold?: number;
                      timeoutMs?: number;
                      yawThreshold?: number;
                    };
                    mode: "PHOTO" | "SELFIE" | "LIVENESS" | "BARCODE" | "OCR" | "DOCUMENT";
                    ocr?: {
                      extractor?: "pan" | "regex";
                      live?: boolean;
                      pattern?: string;
                    };
                    overlay?: "NONE" | "RECT" | "ID_CARD" | "A4" | "OVAL";
                    sampleImageUrl?: string;
                    scan?: {
                      continuous?: boolean;
                      formats?: (
                        | "QR"
                        | "AZTEC"
                        | "CODE_128"
                        | "CODE_39"
                        | "EAN_13"
                        | "EAN_8"
                        | "PDF_417"
                        | "DATA_MATRIX"
                        | "ALL"
                      )[];
                      parser?: "raw" | "panQr" | "upiQr";
                    };
                    stamp?: {
                      address?: boolean;
                      dateTime?: boolean;
                      latLong?: boolean;
                    };
                  };
                  default?: string | number | boolean | string[];
                  disabled?: boolean;
                  enabledIf?:
                    | (
                        | {
                            field: string;
                            op: "empty" | "notEmpty";
                          }
                        | {
                            field: string;
                            op: "eq" | "ne" | "gt" | "lt";
                            value: string | number | boolean;
                          }
                        | {
                            field: string;
                            op: "in" | "notIn";
                            value: (string | number | boolean)[];
                          }
                        | {
                            field: string;
                            op: "hasFlag";
                            value: string;
                          }
                      )
                    | {
                        all: (
                          | (
                              | {
                                  field: string;
                                  op: "empty" | "notEmpty";
                                }
                              | {
                                  field: string;
                                  op: "eq" | "ne" | "gt" | "lt";
                                  value: string | number | boolean;
                                }
                              | {
                                  field: string;
                                  op: "in" | "notIn";
                                  value: (string | number | boolean)[];
                                }
                              | {
                                  field: string;
                                  op: "hasFlag";
                                  value: string;
                                }
                            )
                          | {
                              all: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                              )[];
                            }
                          | {
                              any: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                              )[];
                            }
                        )[];
                      }
                    | {
                        any: (
                          | (
                              | {
                                  field: string;
                                  op: "empty" | "notEmpty";
                                }
                              | {
                                  field: string;
                                  op: "eq" | "ne" | "gt" | "lt";
                                  value: string | number | boolean;
                                }
                              | {
                                  field: string;
                                  op: "in" | "notIn";
                                  value: (string | number | boolean)[];
                                }
                              | {
                                  field: string;
                                  op: "hasFlag";
                                  value: string;
                                }
                            )
                          | {
                              all: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                              )[];
                            }
                          | {
                              any: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                              )[];
                            }
                        )[];
                      };
                  help?: {
                    en: string;
                    key: string;
                  };
                  key: string;
                  label?: {
                    en: string;
                    key: string;
                  };
                  layout?: {
                    row?: number;
                    weight?: number;
                  };
                  locationConfig?: {
                    blockMock?: boolean;
                    disclosure?: {
                      en: string;
                      key: string;
                    };
                    maxAgeMs?: number;
                    requirePrecise?: boolean;
                    timeoutMs?: number;
                  };
                  options?:
                    | {
                        flags?: string[];
                        label: {
                          en: string;
                          key: string;
                        };
                        value: string;
                      }[]
                    | {
                        parentField?: string;
                        searchable?: boolean;
                        source: string;
                      };
                  payloadKey?: string;
                  placeholder?: {
                    en: string;
                    key: string;
                  };
                  prefill?: string;
                  required?: boolean;
                  requiredIf?:
                    | (
                        | {
                            field: string;
                            op: "empty" | "notEmpty";
                          }
                        | {
                            field: string;
                            op: "eq" | "ne" | "gt" | "lt";
                            value: string | number | boolean;
                          }
                        | {
                            field: string;
                            op: "in" | "notIn";
                            value: (string | number | boolean)[];
                          }
                        | {
                            field: string;
                            op: "hasFlag";
                            value: string;
                          }
                      )
                    | {
                        all: (
                          | (
                              | {
                                  field: string;
                                  op: "empty" | "notEmpty";
                                }
                              | {
                                  field: string;
                                  op: "eq" | "ne" | "gt" | "lt";
                                  value: string | number | boolean;
                                }
                              | {
                                  field: string;
                                  op: "in" | "notIn";
                                  value: (string | number | boolean)[];
                                }
                              | {
                                  field: string;
                                  op: "hasFlag";
                                  value: string;
                                }
                            )
                          | {
                              all: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                              )[];
                            }
                          | {
                              any: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                              )[];
                            }
                        )[];
                      }
                    | {
                        any: (
                          | (
                              | {
                                  field: string;
                                  op: "empty" | "notEmpty";
                                }
                              | {
                                  field: string;
                                  op: "eq" | "ne" | "gt" | "lt";
                                  value: string | number | boolean;
                                }
                              | {
                                  field: string;
                                  op: "in" | "notIn";
                                  value: (string | number | boolean)[];
                                }
                              | {
                                  field: string;
                                  op: "hasFlag";
                                  value: string;
                                }
                            )
                          | {
                              all: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                              )[];
                            }
                          | {
                              any: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                              )[];
                            }
                        )[];
                      };
                  rules?: (
                    | {
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "required";
                      }
                    | {
                        message: {
                          en: string;
                          key: string;
                        };
                        min: number;
                        type: "minLength";
                      }
                    | {
                        max: number;
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "maxLength";
                      }
                    | {
                        message: {
                          en: string;
                          key: string;
                        };
                        pattern: string;
                        type: "pattern";
                      }
                    | {
                        message: {
                          en: string;
                          key: string;
                        };
                        min: number;
                        type: "min";
                      }
                    | {
                        max: number;
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "max";
                      }
                    | {
                        date: string;
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "dateMin";
                      }
                    | {
                        date: string;
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "dateMax";
                      }
                    | {
                        dateField: string;
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "timeNotPastIfToday";
                      }
                    | {
                        dateField: string;
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "timeNotFutureIfToday";
                      }
                    | {
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "mobileIN";
                      }
                    | {
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "email";
                      }
                    | {
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "pincode";
                      }
                    | {
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "pan";
                      }
                    | {
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "aadhaar";
                      }
                    | {
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "ifsc";
                      }
                    | {
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "latinOnly";
                      }
                    | {
                        field: string;
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "equalsField";
                      }
                    | {
                        max?: number;
                        message: {
                          en: string;
                          key: string;
                        };
                        min?: number;
                        type: "fileCount";
                      }
                    | {
                        maxBytes: number;
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "fileSize";
                      }
                    | {
                        message: {
                          en: string;
                          key: string;
                        };
                        mimeTypes: string[];
                        type: "fileMime";
                      }
                    | {
                        maxFaces?: number;
                        message: {
                          en: string;
                          key: string;
                        };
                        minFaces?: number;
                        type: "faceRequired";
                      }
                    | {
                        message: {
                          en: string;
                          key: string;
                        };
                        type: "livenessRequired";
                      }
                  )[];
                  sensitive?: boolean;
                  type:
                    | "text"
                    | "multiline"
                    | "number"
                    | "amount"
                    | "mobile"
                    | "email"
                    | "pan"
                    | "aadhaar"
                    | "pincode"
                    | "ifsc"
                    | "select"
                    | "searchableSelect"
                    | "multiselect"
                    | "radio"
                    | "checkbox"
                    | "consent"
                    | "toggle"
                    | "date"
                    | "time"
                    | "addressBlock"
                    | "photo"
                    | "document"
                    | "barcode"
                    | "ocr"
                    | "locationStamp"
                    | "sectionHeader"
                    | "infoBanner"
                    | "divider";
                  visibleIf?:
                    | (
                        | {
                            field: string;
                            op: "empty" | "notEmpty";
                          }
                        | {
                            field: string;
                            op: "eq" | "ne" | "gt" | "lt";
                            value: string | number | boolean;
                          }
                        | {
                            field: string;
                            op: "in" | "notIn";
                            value: (string | number | boolean)[];
                          }
                        | {
                            field: string;
                            op: "hasFlag";
                            value: string;
                          }
                      )
                    | {
                        all: (
                          | (
                              | {
                                  field: string;
                                  op: "empty" | "notEmpty";
                                }
                              | {
                                  field: string;
                                  op: "eq" | "ne" | "gt" | "lt";
                                  value: string | number | boolean;
                                }
                              | {
                                  field: string;
                                  op: "in" | "notIn";
                                  value: (string | number | boolean)[];
                                }
                              | {
                                  field: string;
                                  op: "hasFlag";
                                  value: string;
                                }
                            )
                          | {
                              all: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                              )[];
                            }
                          | {
                              any: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                              )[];
                            }
                        )[];
                      }
                    | {
                        any: (
                          | (
                              | {
                                  field: string;
                                  op: "empty" | "notEmpty";
                                }
                              | {
                                  field: string;
                                  op: "eq" | "ne" | "gt" | "lt";
                                  value: string | number | boolean;
                                }
                              | {
                                  field: string;
                                  op: "in" | "notIn";
                                  value: (string | number | boolean)[];
                                }
                              | {
                                  field: string;
                                  op: "hasFlag";
                                  value: string;
                                }
                            )
                          | {
                              all: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                              )[];
                            }
                          | {
                              any: (
                                | (
                                    | {
                                        field: string;
                                        op: "empty" | "notEmpty";
                                      }
                                    | {
                                        field: string;
                                        op: "eq" | "ne" | "gt" | "lt";
                                        value: string | number | boolean;
                                      }
                                    | {
                                        field: string;
                                        op: "in" | "notIn";
                                        value: (string | number | boolean)[];
                                      }
                                    | {
                                        field: string;
                                        op: "hasFlag";
                                        value: string;
                                      }
                                  )
                                | {
                                    all: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                                | {
                                    any: (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )[];
                                  }
                              )[];
                            }
                        )[];
                      };
                }[];
                id: string;
                title?: {
                  en: string;
                  key: string;
                };
              }[];
              title: {
                en: string;
                key: string;
              };
            }
          | {
              dateKey?: string;
              detailsRequired?: boolean;
              durationMinutes: number;
              endTimeKey?: string;
              group?: {
                en: string;
                key: string;
              };
              id: string;
              kind: "schedule";
              maxDate?: string;
              minDate: string;
              next:
                | string
                | {
                    goto: string;
                    when?:
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                          )[];
                        };
                  }[];
              notPastIfToday: boolean;
              remarksRequired: boolean;
              remarksRequiredIf?:
                | (
                    | {
                        field: string;
                        op: "empty" | "notEmpty";
                      }
                    | {
                        field: string;
                        op: "eq" | "ne" | "gt" | "lt";
                        value: string | number | boolean;
                      }
                    | {
                        field: string;
                        op: "in" | "notIn";
                        value: (string | number | boolean)[];
                      }
                    | {
                        field: string;
                        op: "hasFlag";
                        value: string;
                      }
                  )
                | {
                    all: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  }
                | {
                    any: (
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | {
                                      field: string;
                                      op: "empty" | "notEmpty";
                                    }
                                  | {
                                      field: string;
                                      op: "eq" | "ne" | "gt" | "lt";
                                      value: string | number | boolean;
                                    }
                                  | {
                                      field: string;
                                      op: "in" | "notIn";
                                      value: (string | number | boolean)[];
                                    }
                                  | {
                                      field: string;
                                      op: "hasFlag";
                                      value: string;
                                    }
                                )[];
                              }
                          )[];
                        }
                    )[];
                  };
              remarksRules?: (
                | {
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "required";
                  }
                | {
                    message: {
                      en: string;
                      key: string;
                    };
                    min: number;
                    type: "minLength";
                  }
                | {
                    max: number;
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "maxLength";
                  }
                | {
                    message: {
                      en: string;
                      key: string;
                    };
                    pattern: string;
                    type: "pattern";
                  }
                | {
                    message: {
                      en: string;
                      key: string;
                    };
                    min: number;
                    type: "min";
                  }
                | {
                    max: number;
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "max";
                  }
                | {
                    date: string;
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "dateMin";
                  }
                | {
                    date: string;
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "dateMax";
                  }
                | {
                    dateField: string;
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "timeNotPastIfToday";
                  }
                | {
                    dateField: string;
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "timeNotFutureIfToday";
                  }
                | {
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "mobileIN";
                  }
                | {
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "email";
                  }
                | {
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "pincode";
                  }
                | {
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "pan";
                  }
                | {
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "aadhaar";
                  }
                | {
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "ifsc";
                  }
                | {
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "latinOnly";
                  }
                | {
                    field: string;
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "equalsField";
                  }
                | {
                    max?: number;
                    message: {
                      en: string;
                      key: string;
                    };
                    min?: number;
                    type: "fileCount";
                  }
                | {
                    maxBytes: number;
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "fileSize";
                  }
                | {
                    message: {
                      en: string;
                      key: string;
                    };
                    mimeTypes: string[];
                    type: "fileMime";
                  }
                | {
                    maxFaces?: number;
                    message: {
                      en: string;
                      key: string;
                    };
                    minFaces?: number;
                    type: "faceRequired";
                  }
                | {
                    message: {
                      en: string;
                      key: string;
                    };
                    type: "livenessRequired";
                  }
              )[];
              startTimeKey?: string;
              title: {
                en: string;
                key: string;
              };
            }
          | {
              editableSteps?: string[];
              group?: {
                en: string;
                key: string;
              };
              id: string;
              kind: "review";
              next:
                | string
                | {
                    goto: string;
                    when?:
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                          )[];
                        };
                  }[];
              title: {
                en: string;
                key: string;
              };
            }
          | {
              group?: {
                en: string;
                key: string;
              };
              id: string;
              kind: "submit";
              next:
                | string
                | {
                    goto: string;
                    when?:
                      | (
                          | {
                              field: string;
                              op: "empty" | "notEmpty";
                            }
                          | {
                              field: string;
                              op: "eq" | "ne" | "gt" | "lt";
                              value: string | number | boolean;
                            }
                          | {
                              field: string;
                              op: "in" | "notIn";
                              value: (string | number | boolean)[];
                            }
                          | {
                              field: string;
                              op: "hasFlag";
                              value: string;
                            }
                        )
                      | {
                          all: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                          )[];
                        }
                      | {
                          any: (
                            | (
                                | {
                                    field: string;
                                    op: "empty" | "notEmpty";
                                  }
                                | {
                                    field: string;
                                    op: "eq" | "ne" | "gt" | "lt";
                                    value: string | number | boolean;
                                  }
                                | {
                                    field: string;
                                    op: "in" | "notIn";
                                    value: (string | number | boolean)[];
                                  }
                                | {
                                    field: string;
                                    op: "hasFlag";
                                    value: string;
                                  }
                              )
                            | {
                                all: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                            | {
                                any: (
                                  | (
                                      | {
                                          field: string;
                                          op: "empty" | "notEmpty";
                                        }
                                      | {
                                          field: string;
                                          op: "eq" | "ne" | "gt" | "lt";
                                          value: string | number | boolean;
                                        }
                                      | {
                                          field: string;
                                          op: "in" | "notIn";
                                          value: (string | number | boolean)[];
                                        }
                                      | {
                                          field: string;
                                          op: "hasFlag";
                                          value: string;
                                        }
                                    )
                                  | {
                                      all: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                  | {
                                      any: (
                                        | {
                                            field: string;
                                            op: "empty" | "notEmpty";
                                          }
                                        | {
                                            field: string;
                                            op: "eq" | "ne" | "gt" | "lt";
                                            value: string | number | boolean;
                                          }
                                        | {
                                            field: string;
                                            op: "in" | "notIn";
                                            value: (string | number | boolean)[];
                                          }
                                        | {
                                            field: string;
                                            op: "hasFlag";
                                            value: string;
                                          }
                                      )[];
                                    }
                                )[];
                              }
                          )[];
                        };
                  }[];
              targetId: string;
              title: {
                en: string;
                key: string;
              };
            }
          | {
              actions: {
                goto?: string;
                hostAction?: string;
                kind: "done" | "hostAction" | "goto";
                label: {
                  en: string;
                  key: string;
                };
              }[];
              defaultMessage: {
                en: string;
                key: string;
              };
              group?: {
                en: string;
                key: string;
              };
              id: string;
              kind: "result";
              messageSource: "serverOrDefault" | "serverOnly" | "defaultOnly";
              title: {
                en: string;
                key: string;
              };
            }
          | {
              actionId: string;
              group?: {
                en: string;
                key: string;
              };
              id: string;
              kind: "hostAction";
              returnKeys: string[];
              title?: {
                en: string;
                key: string;
              };
            }
        )[];
        submitTargets: {
          [key: string]: {
            body: "json" | "multipart";
            computed?: (
              | {
                  fallback?: string;
                  from: string;
                  kind: "distanceKm";
                  payloadKey: string;
                  to: string;
                }
              | {
                  fallback?: string;
                  from: string;
                  kind: "address";
                  payloadKey: string;
                }
              | {
                  fields: string[];
                  kind: "joinFields";
                  payloadKey: string;
                  sep: string;
                }
            )[];
            endpoint: string;
            files?: {
              fileField: string;
              fileNamePattern?: string;
              mode: "uploadFirst" | "inline";
              resultPath?: string;
              uploadEndpoint?: string;
            };
            messagePath?: string;
            method: "POST" | "PUT";
            nextStepPath?: string;
            referencePath?: string;
            sessionExpired?: {
              htmlBody: boolean;
              httpStatus: number[];
            };
            staticFields?: {
              [key: string]: string | number | boolean;
            };
            success: {
              equals?: string | number | boolean;
              httpStatus: "2xx" | number[];
              jsonPath?: string;
            };
            transforms?: {
              [key: string]: (
                | {
                    type: "wrapArray";
                  }
                | {
                    sep: string;
                    type: "join";
                  }
                | {
                    sep: string;
                    type: "split";
                  }
                | {
                    type: "toNumber";
                  }
                | {
                    type: "toString";
                  }
                | {
                    type: "trim";
                  }
                | {
                    type: "upper";
                  }
                | {
                    type: "lower";
                  }
                | {
                    pattern: string;
                    type: "dateFormat";
                  }
                | {
                    type: "constant";
                    value: string | number | boolean;
                  }
              )[];
            };
            wire?: "flat" | "bff";
          };
        };
        title: {
          en: string;
          key: string;
        };
        version: number;
      };
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  key: string;
  kind: "brand" | "journey";
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  updatedAt: string;
  version: number;
};
export type GetAdminSdkConfigApiArg = {
  id: string;
};
export type UpdateAdminSdkConfigApiResponse = /** status 200 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  key: string;
  kind: "brand" | "journey";
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  updatedAt: string;
  version: number;
};
export type UpdateAdminSdkConfigApiArg = {
  id: string;
  body: {
    body: any;
    expectedChecksum?: string;
  };
};
export type PublishAdminSdkConfigApiResponse = /** status 200 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  key: string;
  kind: "brand" | "journey";
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  updatedAt: string;
  version: number;
};
export type PublishAdminSdkConfigApiArg = {
  id: string;
  body: {
    expectedChecksum: string;
    expectedCurrentVersion: number | null;
  };
};
export type RollbackAdminSdkConfigApiResponse = /** status 201 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  key: string;
  kind: "brand" | "journey";
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  updatedAt: string;
  version: number;
};
export type RollbackAdminSdkConfigApiArg = {
  id: string;
  body: {
    expectedCurrentVersion: number | null;
  };
};
export type ListAdminServicesApiResponse = /** status 200 Default Response */ {
  code:
    | "recharge"
    | "bbps"
    | "bc"
    | "settlement"
    | "aeps"
    | "upi"
    | "pg"
    | "insurance"
    | "cms"
    | "network";
  enabled: boolean;
  sortOrder: number;
  titleKey: string;
  updatedAt: string;
}[];
export type ListAdminServicesApiArg = void;
export type SetAdminServiceEnabledApiResponse = /** status 200 Default Response */ {
  code:
    | "recharge"
    | "bbps"
    | "bc"
    | "settlement"
    | "aeps"
    | "upi"
    | "pg"
    | "insurance"
    | "cms"
    | "network";
  enabled: boolean;
  sortOrder: number;
  titleKey: string;
  updatedAt: string;
};
export type SetAdminServiceEnabledApiArg = {
  serviceCode:
    | "recharge"
    | "bbps"
    | "bc"
    | "settlement"
    | "aeps"
    | "upi"
    | "pg"
    | "insurance"
    | "cms"
    | "network";
  body: {
    enabled: boolean;
    reason: string;
  };
};
export type SwitchAdminServiceForAgentsApiResponse = /** status 200 Default Response */ {
  count: number;
  ok: true;
};
export type SwitchAdminServiceForAgentsApiArg = {
  serviceCode:
    | "recharge"
    | "bbps"
    | "bc"
    | "settlement"
    | "aeps"
    | "upi"
    | "pg"
    | "insurance"
    | "cms"
    | "network";
  body: {
    agentIds: string[];
    enabled: boolean;
    reason: string;
  };
};
export type GetAdminSettingsV1AuthApiResponse = /** status 200 Default Response */ {
  /** Null uses the BFF environment default. */
  passwordResetCoolOffMinutes: number | null;
};
export type GetAdminSettingsV1AuthApiArg = void;
export type PutAdminSettingsV1AuthApiResponse = /** status 200 Default Response */ {
  passwordResetCoolOffMinutes: number;
};
export type PutAdminSettingsV1AuthApiArg = {
  body: {
    passwordResetCoolOffMinutes: number;
  };
};
export type GetV1SettingsDefaultServicesApiResponse = /** status 200 Default Response */ {
  agent: (
    | "recharge"
    | "bbps"
    | "bc"
    | "settlement"
    | "aeps"
    | "upi"
    | "pg"
    | "insurance"
    | "cms"
    | "network"
  )[];
  distributor: (
    | "recharge"
    | "bbps"
    | "bc"
    | "settlement"
    | "aeps"
    | "upi"
    | "pg"
    | "insurance"
    | "cms"
    | "network"
  )[];
};
export type GetV1SettingsDefaultServicesApiArg = void;
export type PutV1SettingsDefaultServicesApiResponse = /** status 200 Default Response */ {
  agentType: "agent" | "distributor";
  services: (
    | "recharge"
    | "bbps"
    | "bc"
    | "settlement"
    | "aeps"
    | "upi"
    | "pg"
    | "insurance"
    | "cms"
    | "network"
  )[];
};
export type PutV1SettingsDefaultServicesApiArg = {
  agentType: "agent" | "distributor";
  body: {
    services: (
      | "recharge"
      | "bbps"
      | "bc"
      | "settlement"
      | "aeps"
      | "upi"
      | "pg"
      | "insurance"
      | "cms"
      | "network"
    )[];
  };
};
export type GetV1SettingsSecurityApiResponse = /** status 200 Default Response */ {
  integrityEnforcement: "off" | "log_only" | "enforce";
  integrityRequireLicensed: boolean;
  locationMoneyAllowApproximate: boolean;
  locationMoneyBaselineResetH: number;
  locationMoneyIndiaBounds: boolean;
  locationMoneyMaxAccuracyM: number;
  locationMoneyMaxAgeS: number;
  locationMoneyMaxSpeedKmh: number;
  locationMoneyMinTravelKm: number;
  singleSession: "off" | "web_and_app_each" | "one_total";
};
export type GetV1SettingsSecurityApiArg = void;
export type PutV1SettingsSecurityApiResponse = /** status 200 Default Response */ {
  integrityEnforcement: "off" | "log_only" | "enforce";
  integrityRequireLicensed: boolean;
  locationMoneyAllowApproximate: boolean;
  locationMoneyBaselineResetH: number;
  locationMoneyIndiaBounds: boolean;
  locationMoneyMaxAccuracyM: number;
  locationMoneyMaxAgeS: number;
  locationMoneyMaxSpeedKmh: number;
  locationMoneyMinTravelKm: number;
  singleSession: "off" | "web_and_app_each" | "one_total";
};
export type PutV1SettingsSecurityApiArg = {
  body: {
    integrityEnforcement: "off" | "log_only" | "enforce";
    integrityRequireLicensed: boolean;
    locationMoneyAllowApproximate: boolean;
    locationMoneyBaselineResetH: number;
    locationMoneyIndiaBounds: boolean;
    locationMoneyMaxAccuracyM: number;
    locationMoneyMaxAgeS: number;
    locationMoneyMaxSpeedKmh: number;
    locationMoneyMinTravelKm: number;
    reason: string;
    singleSession: "off" | "web_and_app_each" | "one_total";
  };
};
export type GetAdminSupportV1RequestsByRequestIdApiResponse = /** status 200 Default Response */ {
  auditEvents: {
    action: string;
    actorId: string | null;
    at: string;
    geo?: {
      accuracyM: number;
      fixAt: string;
      latitude: number;
      longitude: number;
      mock: boolean;
      precision: "precise" | "approximate";
    } | null;
    id: string;
    meta: {
      [key: string]: any;
    };
    requestId: string;
    target: string | null;
  }[];
  recentDeviceRevocations: {
    agentId: string;
    appVersion: string;
    boundAt: string;
    id: string;
    lastSeenAt: string;
    model: string;
    revokedAt: string | null;
    revokedReason: string | null;
    status: string;
  }[];
  requestId: string;
};
export type GetAdminSupportV1RequestsByRequestIdApiArg = {
  requestId: string;
};
export type GetAdminSupportV1TicketsApiResponse = /** status 200 Default Response */ {
  hasMore: boolean;
  items: {
    agent: {
      id: string;
      mobileMasked: string;
      name: string;
    };
    createdAt: string;
    id: string;
    serviceCode: string | null;
    status: "open" | "in_review" | "resolved";
    subject: string;
    transactionRef: string | null;
  }[];
};
export type GetAdminSupportV1TicketsApiArg = {
  status?: "open" | "in_review" | "resolved";
  agent?: string;
  from?: string;
  to?: string;
  page?: number;
};
export type GetAdminSupportV1TicketsByIdApiResponse = /** status 200 Default Response */ {
  agent: {
    id: string;
    mobileMasked: string;
    name: string;
  };
  createdAt: string;
  description: string;
  id: string;
  remarks: {
    authorKind: "agent" | "staff";
    createdAt: string;
    id: number;
    staffName: string | null;
    text: string;
  }[];
  serviceCode: string | null;
  status: "open" | "in_review" | "resolved";
  subject: string;
  transaction: {
    amount: number;
    createdAt: string;
    status: "pending" | "success" | "failed" | "reversed";
  } | null;
  transactionRef: string | null;
};
export type GetAdminSupportV1TicketsByIdApiArg = {
  id: string;
};
export type PostAdminSupportV1TicketsByIdRemarksApiResponse = /** status 200 Default Response */ {
  agent: {
    id: string;
    mobileMasked: string;
    name: string;
  };
  createdAt: string;
  description: string;
  id: string;
  remarks: {
    authorKind: "agent" | "staff";
    createdAt: string;
    id: number;
    staffName: string | null;
    text: string;
  }[];
  serviceCode: string | null;
  status: "open" | "in_review" | "resolved";
  subject: string;
  transaction: {
    amount: number;
    createdAt: string;
    status: "pending" | "success" | "failed" | "reversed";
  } | null;
  transactionRef: string | null;
};
export type PostAdminSupportV1TicketsByIdRemarksApiArg = {
  id: string;
  body: {
    text: string;
  };
};
export type PostAdminSupportV1TicketsByIdStatusApiResponse = /** status 200 Default Response */ {
  agent: {
    id: string;
    mobileMasked: string;
    name: string;
  };
  createdAt: string;
  description: string;
  id: string;
  remarks: {
    authorKind: "agent" | "staff";
    createdAt: string;
    id: number;
    staffName: string | null;
    text: string;
  }[];
  serviceCode: string | null;
  status: "open" | "in_review" | "resolved";
  subject: string;
  transaction: {
    amount: number;
    createdAt: string;
    status: "pending" | "success" | "failed" | "reversed";
  } | null;
  transactionRef: string | null;
};
export type PostAdminSupportV1TicketsByIdStatusApiArg = {
  id: string;
  body: {
    remark?: string;
    status: "in_review" | "resolved";
  };
};
export type GetAdminUsersV1ApiResponse = /** status 200 Default Response */ {
  disabledAt: string | null;
  email: string;
  grants?: ("kyc_crm_agent" | "kyc_profile_edit" | "kyc_document_verification")[];
  id: string;
  mustChange: boolean;
  name: string;
  permissions?: {
    permission: string;
    scopes: string[] | null;
  }[];
  role: "admin" | "manager" | "officer" | "support" | "kyc_officer" | "kyc_manager";
  temporaryExpiresAt: string | null;
}[];
export type GetAdminUsersV1ApiArg = void;
export type PostAdminUsersV1ApiResponse = /** status 201 Default Response */ {
  delivery: {
    email: "sent" | "failed" | "none";
    emailMasked: string | null;
    sms: "sent" | "failed" | "none";
    smsMasked: string | null;
  };
  user: {
    disabledAt: string | null;
    email: string;
    grants?: ("kyc_crm_agent" | "kyc_profile_edit" | "kyc_document_verification")[];
    id: string;
    mustChange: boolean;
    name: string;
    permissions?: {
      permission: string;
      scopes: string[] | null;
    }[];
    role: "admin" | "manager" | "officer" | "support" | "kyc_officer" | "kyc_manager";
    temporaryExpiresAt: string | null;
  };
};
export type PostAdminUsersV1ApiArg = {
  body: {
    email: string;
    grants?: ("kyc_crm_agent" | "kyc_profile_edit" | "kyc_document_verification")[];
    name: string;
    role: "admin" | "manager" | "officer" | "support" | "kyc_officer" | "kyc_manager";
  };
};
export type PatchAdminUsersV1ByIdApiResponse = /** status 200 Default Response */ {
  disabledAt: string | null;
  email: string;
  grants?: ("kyc_crm_agent" | "kyc_profile_edit" | "kyc_document_verification")[];
  id: string;
  mustChange: boolean;
  name: string;
  permissions?: {
    permission: string;
    scopes: string[] | null;
  }[];
  role: "admin" | "manager" | "officer" | "support" | "kyc_officer" | "kyc_manager";
  temporaryExpiresAt: string | null;
};
export type PatchAdminUsersV1ByIdApiArg = {
  id: string;
  body: {
    disabled?: boolean;
    grants?: ("kyc_crm_agent" | "kyc_profile_edit" | "kyc_document_verification")[];
    name?: string;
    role?: "admin" | "manager" | "officer" | "support" | "kyc_officer" | "kyc_manager";
  };
};
export type PostAdminUsersV1ByIdPasswordResetApiResponse = /** status 200 Default Response */ {
  delivery: {
    email: "sent" | "failed" | "none";
    emailMasked: string | null;
    sms: "sent" | "failed" | "none";
    smsMasked: string | null;
  };
};
export type PostAdminUsersV1ByIdPasswordResetApiArg = {
  id: string;
};
export type PostKycCasesV1CrmAgentsApiResponse = /** status 200 Default Response */ {
  agentCode: string;
  business: {
    district: string;
    name: string;
    pinCode: string;
    postOffice: string;
    state: string;
  } | null;
  id: string;
  mobile: string;
  name: string;
  role: string;
  status: string;
};
export type PostKycCasesV1CrmAgentsApiArg = {
  body: {
    agentCode?: string;
    agentMobile?: string;
    agentPan?: string;
  };
};
export type GetKycCasesV1DashboardApiResponse = /** status 200 Default Response */ {
  counts: {
    APPROVED: number;
    ASSIGNED: number;
    PENDING: number;
    REJECTED: number;
  };
  officers: {
    counts: {
      APPROVED: number;
      ASSIGNED: number;
      PENDING: number;
      REJECTED: number;
    };
    id: string;
    name: string;
  }[];
  /** More Core review pages remain in the current scan */
  syncPending: boolean;
};
export type GetKycCasesV1DashboardApiArg = {
  /** Inclusive calendar date in dateBasis, applied to submission time */
  submittedFrom: string;
  /** Inclusive calendar date in dateBasis, applied to submission time */
  submittedTo: string;
  /** Calendar date basis; defaults to UTC */
  dateBasis?: "UTC" | "IST";
};
export type GetKycCasesV1OfficersApiResponse = /** status 200 Default Response */ {
  id: string;
  name: string;
}[];
export type GetKycCasesV1OfficersApiArg = void;
export type GetKycCasesV1OpenApiResponse = /** status 200 Default Response */ {
  /** True when an exact reference search matched a case assigned to another officer */
  assignedElsewhere?: boolean;
  items: {
    agentId: string;
    agentMobile: string;
    agentName: string;
    agentPanMasked?: string | null;
    decidedAt: string | null;
    documentCount: number;
    officer: {
      id: string;
      name: string;
    } | null;
    reasonCodes: string[];
    reviewId: string;
    status: "PENDING" | "ASSIGNED" | "APPROVED" | "REJECTED";
    submittedAt: string;
    version: number;
  }[];
  nextCursor: string | null;
  /** More Core review pages remain in the current scan */
  syncPending: boolean;
};
export type GetKycCasesV1OpenApiArg = {
  cursor?: string;
  limit?: number;
  sort?: "submitted_desc" | "submitted_asc" | "status_asc" | "status_desc";
  /** Filter by assigned KYC officer */
  officerId?: string;
  /** true lists unassigned open cases only */
  unassigned?: "true" | "false";
};
export type PatchKycCasesV1ProfileApiResponse = /** status 200 Default Response */ {
  agentId: string;
  agentMobile: string;
  agentName: string;
  agentPanMasked?: string | null;
  decidedAt: string | null;
  documentCount: number;
  reviewId: string;
  status: "pending";
  submittedAt: string;
  version: number;
};
export type PatchKycCasesV1ProfileApiArg = {
  body: {
    agentMobile: string;
    clientRef: string;
    expectedVersion: number;
    fields: {
      dob?: string;
      email?: string;
      name?: string;
      poaAddress?: string;
      shopAddress?: string;
      shopName?: string;
    };
    reason: string;
    reasonCode: string;
    replacements?: {
      contentBase64: string;
      contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      documentId: string;
      filename: string;
      sizeBytes: number;
    }[];
    reviewId: string;
  };
};
export type PostKycCasesV1ProfileLookupApiResponse = /** status 200 Default Response */ {
  agentMobile: string;
  agentName: string;
  documents: {
    contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
    documentId: string;
    field?: string | null;
    label: string;
    reasonCode: string | null;
    reasonLabel?: {
      en: string;
      hi: string;
    } | null;
    remark?: string | null;
    sizeBytes: number;
    status: "pending" | "approved" | "rejected";
    type: string;
    uploadedAt: string;
  }[];
  fields: {
    dob: string;
    email: string;
    name: string;
    poaAddress: string;
    shopAddress: string;
    shopName: string;
  };
  reasons: {
    code: string;
    label: string;
    labelEn: string;
    labelHi: string;
    scope: "document" | "case" | "both";
    status: "active" | "retired";
    version: number;
  }[];
  reviewId: string;
  status: "pending" | "approved" | "rejected";
  version: number;
};
export type PostKycCasesV1ProfileLookupApiArg = {
  body: {
    agentCode?: string;
    agentMobile?: string;
    agentPan?: string;
  };
};
export type PostKycCasesV1ProfileQuickUploadApiResponse = /** status 200 Default Response */ {
  agentId: string;
  agentMobile: string;
  agentName: string;
  agentPanMasked?: string | null;
  decidedAt: string | null;
  documentCount: number;
  imageType: "employee_photo_with_owner" | "bank_proof" | "pan_card";
  replacedDocumentId: string;
  reviewId: string;
  status: "pending";
  submittedAt: string;
  version: number;
};
export type PostKycCasesV1ProfileQuickUploadApiArg = {
  body: {
    agentMobile: string;
    clientRef: string;
    file: {
      contentBase64: string;
      contentType: "image/jpeg" | "image/png" | "image/webp";
      filename: string;
      sizeBytes: number;
    };
    imageType: "employee_photo_with_owner" | "bank_proof" | "pan_card";
    remarks: string;
  };
};
export type GetKycCasesV1ProfileReviewsByReviewIdDocumentsAndDocumentIdApiResponse =
  /** status 200 Default Response */ Blob;
export type GetKycCasesV1ProfileReviewsByReviewIdDocumentsAndDocumentIdApiArg = {
  reviewId: string;
  documentId: string;
};
export type GetKycCasesV1QueueApiResponse = /** status 200 Default Response */ {
  /** True when an exact reference search matched a case assigned to another officer */
  assignedElsewhere?: boolean;
  items: {
    agentId: string;
    agentMobile: string;
    agentName: string;
    agentPanMasked?: string | null;
    decidedAt: string | null;
    documentCount: number;
    officer: {
      id: string;
      name: string;
    } | null;
    reasonCodes: string[];
    reviewId: string;
    status: "PENDING" | "ASSIGNED" | "APPROVED" | "REJECTED";
    submittedAt: string;
    version: number;
  }[];
  nextCursor: string | null;
  /** More Core review pages remain in the current scan */
  syncPending: boolean;
};
export type GetKycCasesV1QueueApiArg = {
  cursor?: string;
  limit?: number;
  sort?: "submitted_desc" | "submitted_asc" | "status_asc" | "status_desc";
  /** Case reference, exact or prefix */
  reference?: string;
  /** Exact 10-digit agent mobile number or 10-character PAN */
  agentMobile?: string;
  /** Exact 10-character agent PAN */
  agentPan?: string;
  /** Exact 8-digit agent code (SMID) */
  agentCode?: string;
  /** true lists open cases only; false also lists the officer's decided cases */
  actionable?: "true" | "false";
};
export type GetKycCasesV1QueueCountsApiResponse = /** status 200 Default Response */ {
  counts: {
    APPROVED: number;
    ASSIGNED: number;
    PENDING: number;
    REJECTED: number;
  };
  /** More Core review pages remain in the current scan */
  syncPending: boolean;
};
export type GetKycCasesV1QueueCountsApiArg = void;
export type GetKycCasesV1ReasonsApiResponse = /** status 200 Default Response */ {
  items: {
    code: string;
    label: string;
    labelEn: string;
    labelHi: string;
    scope: "document" | "case" | "both";
    status: "active" | "retired";
    version: number;
  }[];
};
export type GetKycCasesV1ReasonsApiArg = {
  includeRetired?: "true" | "false";
};
export type CreateKycReviewReasonApiResponse = /** status 200 Default Response */ {
  code: string;
  label: string;
  labelEn: string;
  labelHi: string;
  scope: "document" | "case" | "both";
  status: "active" | "retired";
  version: number;
};
export type CreateKycReviewReasonApiArg = {
  body: {
    clientRef: string;
    code: string;
    labelEn: string;
    labelHi: string;
    reason: string;
    scope?: "document" | "case" | "both";
  };
};
export type UpdateKycReviewReasonApiResponse = /** status 200 Default Response */ {
  code: string;
  label: string;
  labelEn: string;
  labelHi: string;
  scope: "document" | "case" | "both";
  status: "active" | "retired";
  version: number;
};
export type UpdateKycReviewReasonApiArg = {
  code: string;
  body: {
    clientRef: string;
    expectedVersion: number;
    labelEn: string;
    labelHi: string;
    reason: string;
    scope?: "document" | "case" | "both";
  };
};
export type RestoreKycReviewReasonApiResponse = /** status 200 Default Response */ {
  code: string;
  label: string;
  labelEn: string;
  labelHi: string;
  scope: "document" | "case" | "both";
  status: "active" | "retired";
  version: number;
};
export type RestoreKycReviewReasonApiArg = {
  code: string;
  body: {
    clientRef: string;
    expectedVersion: number;
    reason: string;
  };
};
export type RetireKycReviewReasonApiResponse = /** status 200 Default Response */ {
  code: string;
  label: string;
  labelEn: string;
  labelHi: string;
  scope: "document" | "case" | "both";
  status: "active" | "retired";
  version: number;
};
export type RetireKycReviewReasonApiArg = {
  code: string;
  body: {
    clientRef: string;
    expectedVersion: number;
    reason: string;
  };
};
export type PostKycCasesV1ReportsApiResponse = /** status 200 Default Response */ {
  /** True when an exact reference search matched a case assigned to another officer */
  assignedElsewhere?: boolean;
  items: {
    agentId: string;
    agentMobile: string;
    agentName: string;
    agentPanMasked?: string | null;
    decidedAt: string | null;
    documentCount: number;
    officer: {
      id: string;
      name: string;
    } | null;
    reasonCodes: string[];
    reviewId: string;
    status: "PENDING" | "ASSIGNED" | "APPROVED" | "REJECTED";
    submittedAt: string;
    version: number;
  }[];
  nextCursor: string | null;
  /** More Core review pages remain in the current scan */
  syncPending: boolean;
};
export type PostKycCasesV1ReportsApiArg = {
  body: {
    agentCode?: string;
    agentMobile?: string;
    agentPan?: string;
    cursor?: string;
    /** Inclusive start instant (ISO 8601 with offset), applied to submission time */
    from: string;
    limit?: number;
    officerId?: string;
    status?: "PENDING" | "ASSIGNED" | "APPROVED" | "REJECTED";
    /** Exclusive end instant (ISO 8601 with offset), applied to submission time */
    until: string;
  };
};
export type GetKycCasesV1ReviewsByReviewIdApiResponse = /** status 200 Default Response */ {
  addressEntryMode?: "lookup" | "manual";
  agentId: string;
  agentMobile: string;
  agentName: string;
  agentPanMasked?: string | null;
  assignments: {
    actorId: string | null;
    at: string;
    officerId: string;
    previousOfficerId: string | null;
    reason: string;
  }[];
  assistedBy?:
    | {
        earlierHelpers: {
          employeeCode: string;
          employeeName: string;
          employeeStatus: string;
          managerName: string | null;
        }[];
        employeeCode: string;
        employeeName: string;
        employeeStatus: string;
        leadCreatedAt: string;
        leadId: string;
        managerName: string | null;
        status: "resolved";
      }
    | {
        status: "unknown";
      };
  assistedByRef?: string;
  captureContext?: {
    device: {
      appVersion: string | null;
      installId: string | null;
      manufacturer: string | null;
      model: string | null;
      os: string | null;
    };
    geo: {
      accuracyM: number;
      fixAt: string;
      latitude: number;
      longitude: number;
      mock: boolean;
      precision: "precise" | "approximate";
    } | null;
    geocode: {
      country: string | null;
      district: string | null;
      line: string | null;
      locality: string | null;
      pincode: string | null;
      state: string | null;
      subLocality: string | null;
    } | null;
    serverIp: string;
  };
  captured: {
    fields: {
      key: string;
      label: string;
      masked: boolean;
      value: string;
    }[];
    key: string;
    title: string;
  }[];
  changes?: {
    documents: {
      change: "added" | "replaced" | "unchanged";
      documentId: string;
      previousDecision?:
        | {
            outcome: "approved";
          }
        | {
            field?: string;
            outcome: "rejected";
            reasonCode: string;
            reasonLabel?: {
              en: string;
              hi: string;
            };
            remark?: string;
          };
      type: string;
    }[];
    fields: string[];
    previousField?: string;
    removedDocumentTypes: string[];
    sourceReviewId: string;
  };
  correction?: {
    actorRef: string;
    reason: string;
    reasonCode: string;
    sourceReviewId: string;
  };
  decidedAt: string | null;
  decisionHistory: {
    actorRef: string;
    decidedAt: string;
    documents: (
      | {
          documentId: string;
          outcome: "approved";
        }
      | {
          documentId: string;
          field?: string;
          outcome: "rejected";
          reasonCode: string;
          reasonLabel?: {
            en: string;
            hi: string;
          };
          remark?: string;
        }
    )[];
    field?: string | null;
    outcome: "approved" | "rejected";
    reasonCode: string | null;
    reasonLabel?: {
      en: string;
      hi: string;
    } | null;
    remark: string;
    version: number;
  }[];
  documentCount: number;
  documents: {
    contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
    documentId: string;
    field?: string | null;
    label: string;
    reasonCode: string | null;
    reasonLabel?: {
      en: string;
      hi: string;
    } | null;
    remark?: string | null;
    sizeBytes: number;
    status: "pending" | "approved" | "rejected";
    type: string;
    uploadedAt: string;
  }[];
  officer: {
    id: string;
    name: string;
  } | null;
  reviewId: string;
  status: "PENDING" | "ASSIGNED" | "APPROVED" | "REJECTED";
  submittedAt: string;
  version: number;
};
export type GetKycCasesV1ReviewsByReviewIdApiArg = {
  reviewId: string;
};
export type PostKycCasesV1ReviewsByReviewIdDecisionApiResponse =
  /** status 200 Default Response */ {
    agentId: string;
    agentMobile: string;
    agentName: string;
    agentPanMasked?: string | null;
    decidedAt: string | null;
    documentCount: number;
    reviewId: string;
    status: "PENDING" | "ASSIGNED" | "APPROVED" | "REJECTED";
    submittedAt: string;
    version: number;
  };
export type PostKycCasesV1ReviewsByReviewIdDecisionApiArg = {
  reviewId: string;
  body: {
    clientRef: string;
    documents: (
      | {
          documentId: string;
          outcome: "approved";
        }
      | {
          documentId: string;
          field?: string;
          outcome: "rejected";
          reasonCode: string;
          remark?: string;
        }
    )[];
    expectedVersion: number;
    field?: string;
    outcome: "approved" | "rejected";
    reasonCode?: string;
    remark: string;
  };
};
export type PutKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdTypeApiResponse =
  /** status 200 Default Response */ {
    document: {
      contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      documentId: string;
      field?: string | null;
      label: string;
      reasonCode: string | null;
      reasonLabel?: {
        en: string;
        hi: string;
      } | null;
      remark?: string | null;
      sizeBytes: number;
      status: "pending" | "approved" | "rejected";
      type: string;
      uploadedAt: string;
    };
    version: number;
  };
export type PutKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdTypeApiArg = {
  reviewId: string;
  documentId: string;
  body: {
    clientRef: string;
    expectedVersion: number;
    type: string;
  };
};
export type PostKycCasesV1ReviewsByReviewIdReassignApiResponse =
  /** status 200 Default Response */ {
    assignment: {
      actorId: string | null;
      at: string;
      officerId: string;
      previousOfficerId: string | null;
      reason: string;
    };
    officer: {
      id: string;
      name: string;
    };
  };
export type PostKycCasesV1ReviewsByReviewIdReassignApiArg = {
  reviewId: string;
  body: {
    officerId: string;
    reason: string;
  };
};
export type AdminFieldErrors = {
  [key: string]: string;
};
export type AdminProblem = {
  code: string;
  detail: string;
  fieldErrors?: AdminFieldErrors;
  invalidFields?: string[];
  reason?: string;
  requestId: string;
  status: number;
  title: string;
  type: string;
  unknownIds?: string[];
};
export const {
  useGetAdminAgentsV1Query,
  usePostAdminAgentsV1Mutation,
  useGetAdminAgentsV1ByIdQuery,
  usePostAdminAgentsV1ByIdActivateMutation,
  useGetAdminAgentsV1ByIdAppDeviceQuery,
  usePostAdminAgentsV1ByIdAppDeviceRevokeMutation,
  usePutAdminAgentsV1ByIdEntitlementsMutation,
  usePostAdminAgentsV1ByIdFactorsPinResetMutation,
  usePostAdminAgentsV1ByIdFactorsTpinResetMutation,
  usePostAdminAgentsV1ByIdIntegrityExemptionMutation,
  usePostAdminAgentsV1ByIdIntegrityExemptionRevokeMutation,
  useGetAdminAgentsV1ByIdKycQuery,
  useGetAdminAgentsV1ByIdKycDocumentsAndDocumentIdQuery,
  usePostAdminAgentsV1ByIdMoneyCooldownClearMutation,
  useGetAdminAgentsV1ByIdMoneySubmissionsQuery,
  usePostAdminAgentsV1ByIdPasswordResetMutation,
  usePutAdminAgentsV1ByIdProofsMutation,
  useRestoreAdminAgentMutation,
  useSuspendAdminAgentMutation,
  useListAdminAttendanceEventsQuery,
  useGetAdminAttendanceEventQuery,
  useCorrectAdminAttendanceEventMutation,
  useListAdminAttendanceGeofencePointsQuery,
  useCreateAdminAttendanceGeofencePointMutation,
  useUpdateAdminAttendanceGeofencePointMutation,
  useGetAdminAttendanceGeofenceSettingsQuery,
  useUpdateAdminAttendanceGeofenceSettingsMutation,
  useGetAdminAttendanceTrackingSettingsQuery,
  useUpdateAdminAttendanceTrackingSettingsMutation,
  useBootstrapAdminMutation,
  usePostAdminAuthV1LoginMutation,
  usePostAdminAuthV1LogoutMutation,
  useGetAdminAuthV1MeQuery,
  usePostAdminAuthV1PasswordChangeMutation,
  useGetAdminBannersV1Query,
  usePostAdminBannersV1Mutation,
  useDeleteAdminBannersV1ByIdMutation,
  usePatchAdminBannersV1ByIdMutation,
  useGetPublicBrandConfigQuery,
  useGetAdminCreditV1AccountsQuery,
  usePostAdminCreditV1AccountsMutation,
  usePatchAdminCreditV1AccountsByIdMutation,
  useGetAdminCreditV1RequestsQuery,
  useGetAdminCreditV1RequestsByIdQuery,
  usePostAdminCreditV1RequestsByIdDecisionMutation,
  usePostAdminCreditV1RequestsByIdSlipUrlMutation,
  useGetAdminDownloadsV1Query,
  usePostAdminDownloadsV1Mutation,
  useDeleteAdminDownloadsV1ByIdMutation,
  usePatchAdminDownloadsV1ByIdMutation,
  useListAdminEmployeesQuery,
  useCreateAdminEmployeeMutation,
  useCommitAdminEmployeeImportMutation,
  usePreviewAdminEmployeeImportMutation,
  useDownloadAdminEmployeeImportTemplateQuery,
  useGetAdminEmployeeQuery,
  useUpdateAdminEmployeeMutation,
  useDeactivateAdminEmployeeMutation,
  useListAdminEmployeeHistoryQuery,
  useMoveAdminEmployeeMutation,
  useReactivateAdminEmployeeMutation,
  useListHierarchyLevelsQuery,
  useCreateHierarchyLevelMutation,
  useReorderHierarchyLevelsMutation,
  useUpdateHierarchyLevelMutation,
  useRetireHierarchyLevelMutation,
  useGetHierarchyPathQuery,
  useAddHierarchyTailMappingMutation,
  useListHierarchyTailMappingsQuery,
  useRemoveHierarchyTailMappingMutation,
  useGetHierarchyTreeQuery,
  useListAdminI18NLocalesQuery,
  useCreateAdminI18NLocaleMutation,
  useGetAdminI18NLocaleQuery,
  useUpdateAdminI18NLocaleMutation,
  useGetAdminI18NLocaleCompletenessQuery,
  useExportAdminI18NLocaleSideBySideQuery,
  useListAdminI18NPacksQuery,
  useCreateAdminI18NPackMutation,
  useDiffAdminI18NPacksQuery,
  useValidateAdminI18NPreviewMutation,
  useGetAdminI18NPackQuery,
  useUpdateAdminI18NPackMutation,
  usePublishAdminI18NPackMutation,
  useRetireAdminI18NPackMutation,
  useValidateAdminI18NPackMutation,
  useListAdminPublicI18NLocalesQuery,
  useGetAdminPublicI18NPackQuery,
  useGetAdminIibfV1CertificatesQuery,
  useGetAdminIibfV1CertificatesByAgentIdQuery,
  usePostAdminIibfV1CertificatesByAgentIdDecisionMutation,
  useGetAdminIncidentsV1Query,
  useDeleteAdminIncidentsV1ByServiceCodeMutation,
  usePutAdminIncidentsV1ByServiceCodeMutation,
  useListAdminLeadOptionsQuery,
  useListAdminLeadOptionHistoryQuery,
  useAddAdminLeadOptionItemMutation,
  useUpdateAdminLeadOptionItemMutation,
  useReorderAdminLeadOptionItemsMutation,
  useGetAdminMoneySubmissionsV1ByIdQuery,
  useGetAdminNoticesV1Query,
  usePostAdminNoticesV1Mutation,
  useDeleteAdminNoticesV1ByIdMutation,
  usePatchAdminNoticesV1ByIdMutation,
  useGetAdminOnboardingConfigV1Query,
  usePostAdminOnboardingConfigV1Mutation,
  useGetAdminOnboardingConfigV1DiffQuery,
  useGetAdminOnboardingConfigV1ByIdQuery,
  usePatchAdminOnboardingConfigV1ByIdMutation,
  usePostAdminOnboardingConfigV1ByIdConvertMutation,
  usePostAdminOnboardingConfigV1ByIdPublishMutation,
  usePostAdminOnboardingConfigV1ByIdRollbackMutation,
  useListAdminOverdueBatchesQuery,
  useGetAdminOverdueBatchQuery,
  useCommitAdminOverdueImportMutation,
  usePreviewAdminOverdueImportMutation,
  useDownloadAdminOverdueImportTemplateQuery,
  useGetAdminReportOptionsQuery,
  usePreviewAdminReportDefinitionMutation,
  usePreviewAdminReportLookupMutation,
  usePreviewAdminReportRunMutation,
  useListAdminReportsQuery,
  useCreateAdminReportMutation,
  useGetAdminReportQuery,
  usePublishAdminReportMutation,
  useSetAdminReportStatusMutation,
  useSaveAdminReportVersionMutation,
  useGetAdminReportVersionQuery,
  useGetAdminRolesV1PermissionsQuery,
  useGetAdminRolesV1ResponsibilitiesQuery,
  usePostAdminRolesV1ResponsibilitiesMutation,
  usePatchAdminRolesV1ResponsibilitiesByIdMutation,
  useGetAdminRolesV1RolesQuery,
  usePostAdminRolesV1RolesMutation,
  usePatchAdminRolesV1RolesByIdMutation,
  useGetAdminRolesV1RolesByIdEmployeesQuery,
  useGetAdminRolesV1UsersQuery,
  usePostAdminRolesV1UsersByUserIdRolesMutation,
  usePostAdminRolesV1UsersByUserIdRolesByRoleIdRevokeMutation,
  useGetAdminRolesV1WhoCanQuery,
  useListAdminSdkConfigsQuery,
  useCreateAdminSdkConfigMutation,
  useDiffAdminSdkConfigsQuery,
  useGetAdminSdkConfigQuery,
  useUpdateAdminSdkConfigMutation,
  usePublishAdminSdkConfigMutation,
  useRollbackAdminSdkConfigMutation,
  useListAdminServicesQuery,
  useSetAdminServiceEnabledMutation,
  useSwitchAdminServiceForAgentsMutation,
  useGetAdminSettingsV1AuthQuery,
  usePutAdminSettingsV1AuthMutation,
  useGetV1SettingsDefaultServicesQuery,
  usePutV1SettingsDefaultServicesMutation,
  useGetV1SettingsSecurityQuery,
  usePutV1SettingsSecurityMutation,
  useGetAdminSupportV1RequestsByRequestIdQuery,
  useGetAdminSupportV1TicketsQuery,
  useGetAdminSupportV1TicketsByIdQuery,
  usePostAdminSupportV1TicketsByIdRemarksMutation,
  usePostAdminSupportV1TicketsByIdStatusMutation,
  useGetAdminUsersV1Query,
  usePostAdminUsersV1Mutation,
  usePatchAdminUsersV1ByIdMutation,
  usePostAdminUsersV1ByIdPasswordResetMutation,
  usePostKycCasesV1CrmAgentsMutation,
  useGetKycCasesV1DashboardQuery,
  useGetKycCasesV1OfficersQuery,
  useGetKycCasesV1OpenQuery,
  usePatchKycCasesV1ProfileMutation,
  usePostKycCasesV1ProfileLookupMutation,
  usePostKycCasesV1ProfileQuickUploadMutation,
  useGetKycCasesV1ProfileReviewsByReviewIdDocumentsAndDocumentIdQuery,
  useGetKycCasesV1QueueQuery,
  useGetKycCasesV1QueueCountsQuery,
  useGetKycCasesV1ReasonsQuery,
  useCreateKycReviewReasonMutation,
  useUpdateKycReviewReasonMutation,
  useRestoreKycReviewReasonMutation,
  useRetireKycReviewReasonMutation,
  usePostKycCasesV1ReportsMutation,
  useGetKycCasesV1ReviewsByReviewIdQuery,
  usePostKycCasesV1ReviewsByReviewIdDecisionMutation,
  usePutKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdTypeMutation,
  usePostKycCasesV1ReviewsByReviewIdReassignMutation,
} = injectedRtkApi;
