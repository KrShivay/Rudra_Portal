// Generated from contracts/admin-api/openapi.json. Do not edit.
import { emptyApi as api } from "./base-api";
const injectedRtkApi = api.injectEndpoints({
  endpoints: (build) => ({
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
    getV1Agents: build.query<GetV1AgentsApiResponse, GetV1AgentsApiArg>({
      query: (queryArg) => ({
        url: `/v1/agents`,
        params: {
          mobile: queryArg.mobile,
        },
      }),
    }),
    postV1Agents: build.mutation<PostV1AgentsApiResponse, PostV1AgentsApiArg>({
      query: (queryArg) => ({
        url: `/v1/agents`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getV1AgentsById: build.query<GetV1AgentsByIdApiResponse, GetV1AgentsByIdApiArg>({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    postV1AgentsByIdActivate: build.mutation<
      PostV1AgentsByIdActivateApiResponse,
      PostV1AgentsByIdActivateApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}/activate`,
        method: "POST",
      }),
    }),
    getV1AgentsByIdAppDevice: build.query<
      GetV1AgentsByIdAppDeviceApiResponse,
      GetV1AgentsByIdAppDeviceApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}/app-device`,
      }),
    }),
    postV1AgentsByIdAppDeviceRevoke: build.mutation<
      PostV1AgentsByIdAppDeviceRevokeApiResponse,
      PostV1AgentsByIdAppDeviceRevokeApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}/app-device/revoke`,
        method: "POST",
      }),
    }),
    putV1AgentsByIdEntitlements: build.mutation<
      PutV1AgentsByIdEntitlementsApiResponse,
      PutV1AgentsByIdEntitlementsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}/entitlements`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    postV1AgentsByIdFactorsPinReset: build.mutation<
      PostV1AgentsByIdFactorsPinResetApiResponse,
      PostV1AgentsByIdFactorsPinResetApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}/factors/pin/reset`,
        method: "POST",
      }),
    }),
    postV1AgentsByIdFactorsTpinReset: build.mutation<
      PostV1AgentsByIdFactorsTpinResetApiResponse,
      PostV1AgentsByIdFactorsTpinResetApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}/factors/tpin/reset`,
        method: "POST",
      }),
    }),
    postV1AgentsByIdIntegrityExemption: build.mutation<
      PostV1AgentsByIdIntegrityExemptionApiResponse,
      PostV1AgentsByIdIntegrityExemptionApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}/integrity-exemption`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postV1AgentsByIdIntegrityExemptionRevoke: build.mutation<
      PostV1AgentsByIdIntegrityExemptionRevokeApiResponse,
      PostV1AgentsByIdIntegrityExemptionRevokeApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}/integrity-exemption/revoke`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getV1AgentsByIdKyc: build.query<GetV1AgentsByIdKycApiResponse, GetV1AgentsByIdKycApiArg>({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}/kyc`,
      }),
    }),
    getV1AgentsByIdKycDocumentsAndDocumentId: build.query<
      GetV1AgentsByIdKycDocumentsAndDocumentIdApiResponse,
      GetV1AgentsByIdKycDocumentsAndDocumentIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}/kyc/documents/${encodeURIComponent(String(queryArg.documentId))}`,
      }),
    }),
    postV1AgentsByIdMoneyCooldownClear: build.mutation<
      PostV1AgentsByIdMoneyCooldownClearApiResponse,
      PostV1AgentsByIdMoneyCooldownClearApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}/money-cooldown/clear`,
        method: "POST",
      }),
    }),
    getV1AgentsByIdMoneySubmissions: build.query<
      GetV1AgentsByIdMoneySubmissionsApiResponse,
      GetV1AgentsByIdMoneySubmissionsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}/money-submissions`,
      }),
    }),
    postV1AgentsByIdPasswordReset: build.mutation<
      PostV1AgentsByIdPasswordResetApiResponse,
      PostV1AgentsByIdPasswordResetApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}/password/reset`,
        method: "POST",
      }),
    }),
    putV1AgentsByIdProofs: build.mutation<
      PutV1AgentsByIdProofsApiResponse,
      PutV1AgentsByIdProofsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/agents/${encodeURIComponent(String(queryArg.id))}/proofs`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    getV1Banners: build.query<GetV1BannersApiResponse, GetV1BannersApiArg>({
      query: () => ({ url: `/v1/banners` }),
    }),
    postV1Banners: build.mutation<PostV1BannersApiResponse, PostV1BannersApiArg>({
      query: (queryArg) => ({
        url: `/v1/banners`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    deleteV1BannersById: build.mutation<DeleteV1BannersByIdApiResponse, DeleteV1BannersByIdApiArg>({
      query: (queryArg) => ({
        url: `/v1/banners/${encodeURIComponent(String(queryArg.id))}`,
        method: "DELETE",
      }),
    }),
    patchV1BannersById: build.mutation<PatchV1BannersByIdApiResponse, PatchV1BannersByIdApiArg>({
      query: (queryArg) => ({
        url: `/v1/banners/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    bootstrapAdmin: build.mutation<BootstrapAdminApiResponse, BootstrapAdminApiArg>({
      query: (queryArg) => ({
        url: `/v1/bootstrap`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getPublicBrandConfig: build.query<GetPublicBrandConfigApiResponse, GetPublicBrandConfigApiArg>({
      query: () => ({ url: `/v1/brand` }),
    }),
    getV1CreditAccounts: build.query<GetV1CreditAccountsApiResponse, GetV1CreditAccountsApiArg>({
      query: (queryArg) => ({
        url: `/v1/credit/accounts`,
        params: {
          search: queryArg.search,
          active: queryArg.active,
          pageSize: queryArg.pageSize,
          cursor: queryArg.cursor,
        },
      }),
    }),
    postV1CreditAccounts: build.mutation<
      PostV1CreditAccountsApiResponse,
      PostV1CreditAccountsApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/credit/accounts`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    patchV1CreditAccountsById: build.mutation<
      PatchV1CreditAccountsByIdApiResponse,
      PatchV1CreditAccountsByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/credit/accounts/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    getV1CreditRequests: build.query<GetV1CreditRequestsApiResponse, GetV1CreditRequestsApiArg>({
      query: (queryArg) => ({
        url: `/v1/credit/requests`,
        params: {
          state: queryArg.state,
          from: queryArg["from"],
          to: queryArg.to,
          agent: queryArg.agent,
          cursor: queryArg.cursor,
        },
      }),
    }),
    getV1CreditRequestsById: build.query<
      GetV1CreditRequestsByIdApiResponse,
      GetV1CreditRequestsByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/credit/requests/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    postV1CreditRequestsByIdDecision: build.mutation<
      PostV1CreditRequestsByIdDecisionApiResponse,
      PostV1CreditRequestsByIdDecisionApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/credit/requests/${encodeURIComponent(String(queryArg.id))}/decision`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postV1CreditRequestsByIdSlipUrl: build.mutation<
      PostV1CreditRequestsByIdSlipUrlApiResponse,
      PostV1CreditRequestsByIdSlipUrlApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/credit/requests/${encodeURIComponent(String(queryArg.id))}/slip-url`,
        method: "POST",
      }),
    }),
    getV1Downloads: build.query<GetV1DownloadsApiResponse, GetV1DownloadsApiArg>({
      query: () => ({ url: `/v1/downloads` }),
    }),
    postV1Downloads: build.mutation<PostV1DownloadsApiResponse, PostV1DownloadsApiArg>({
      query: (queryArg) => ({
        url: `/v1/downloads`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    deleteV1DownloadsById: build.mutation<
      DeleteV1DownloadsByIdApiResponse,
      DeleteV1DownloadsByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/downloads/${encodeURIComponent(String(queryArg.id))}`,
        method: "DELETE",
      }),
    }),
    patchV1DownloadsById: build.mutation<
      PatchV1DownloadsByIdApiResponse,
      PatchV1DownloadsByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/downloads/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    getV1IibfCertificates: build.query<
      GetV1IibfCertificatesApiResponse,
      GetV1IibfCertificatesApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/iibf/certificates`,
        params: {
          status: queryArg.status,
          page: queryArg.page,
        },
      }),
    }),
    getV1IibfCertificatesByAgentId: build.query<
      GetV1IibfCertificatesByAgentIdApiResponse,
      GetV1IibfCertificatesByAgentIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/iibf/certificates/${encodeURIComponent(String(queryArg.agentId))}`,
      }),
    }),
    postV1IibfCertificatesByAgentIdDecision: build.mutation<
      PostV1IibfCertificatesByAgentIdDecisionApiResponse,
      PostV1IibfCertificatesByAgentIdDecisionApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/iibf/certificates/${encodeURIComponent(String(queryArg.agentId))}/decision`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getV1Incidents: build.query<GetV1IncidentsApiResponse, GetV1IncidentsApiArg>({
      query: () => ({ url: `/v1/incidents` }),
    }),
    deleteV1IncidentsByServiceCode: build.mutation<
      DeleteV1IncidentsByServiceCodeApiResponse,
      DeleteV1IncidentsByServiceCodeApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/incidents/${encodeURIComponent(String(queryArg.serviceCode))}`,
        method: "DELETE",
      }),
    }),
    putV1IncidentsByServiceCode: build.mutation<
      PutV1IncidentsByServiceCodeApiResponse,
      PutV1IncidentsByServiceCodeApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/incidents/${encodeURIComponent(String(queryArg.serviceCode))}`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    postV1KycCrmAgents: build.mutation<PostV1KycCrmAgentsApiResponse, PostV1KycCrmAgentsApiArg>({
      query: (queryArg) => ({
        url: `/v1/kyc/crm/agents`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getV1KycDashboard: build.query<GetV1KycDashboardApiResponse, GetV1KycDashboardApiArg>({
      query: (queryArg) => ({
        url: `/v1/kyc/dashboard`,
        params: {
          submittedFrom: queryArg.submittedFrom,
          submittedTo: queryArg.submittedTo,
          dateBasis: queryArg.dateBasis,
        },
      }),
    }),
    getV1KycOfficers: build.query<GetV1KycOfficersApiResponse, GetV1KycOfficersApiArg>({
      query: () => ({ url: `/v1/kyc/officers` }),
    }),
    getV1KycOpen: build.query<GetV1KycOpenApiResponse, GetV1KycOpenApiArg>({
      query: (queryArg) => ({
        url: `/v1/kyc/open`,
        params: {
          cursor: queryArg.cursor,
          limit: queryArg.limit,
          sort: queryArg.sort,
          officerId: queryArg.officerId,
          unassigned: queryArg.unassigned,
        },
      }),
    }),
    patchV1KycProfile: build.mutation<PatchV1KycProfileApiResponse, PatchV1KycProfileApiArg>({
      query: (queryArg) => ({
        url: `/v1/kyc/profile`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    postV1KycProfileLookup: build.mutation<
      PostV1KycProfileLookupApiResponse,
      PostV1KycProfileLookupApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/profile/lookup`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postV1KycProfileQuickUpload: build.mutation<
      PostV1KycProfileQuickUploadApiResponse,
      PostV1KycProfileQuickUploadApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/profile/quick-upload`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getV1KycProfileReviewsByReviewIdDocumentsAndDocumentId: build.query<
      GetV1KycProfileReviewsByReviewIdDocumentsAndDocumentIdApiResponse,
      GetV1KycProfileReviewsByReviewIdDocumentsAndDocumentIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/profile/reviews/${encodeURIComponent(String(queryArg.reviewId))}/documents/${encodeURIComponent(String(queryArg.documentId))}`,
      }),
    }),
    getV1KycQueue: build.query<GetV1KycQueueApiResponse, GetV1KycQueueApiArg>({
      query: (queryArg) => ({
        url: `/v1/kyc/queue`,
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
    getV1KycQueueCounts: build.query<GetV1KycQueueCountsApiResponse, GetV1KycQueueCountsApiArg>({
      query: () => ({ url: `/v1/kyc/queue/counts` }),
    }),
    getV1KycReasons: build.query<GetV1KycReasonsApiResponse, GetV1KycReasonsApiArg>({
      query: () => ({ url: `/v1/kyc/reasons` }),
    }),
    postV1KycReports: build.mutation<PostV1KycReportsApiResponse, PostV1KycReportsApiArg>({
      query: (queryArg) => ({
        url: `/v1/kyc/reports`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getV1KycReviewsByReviewId: build.query<
      GetV1KycReviewsByReviewIdApiResponse,
      GetV1KycReviewsByReviewIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/reviews/${encodeURIComponent(String(queryArg.reviewId))}`,
      }),
    }),
    postV1KycReviewsByReviewIdDecision: build.mutation<
      PostV1KycReviewsByReviewIdDecisionApiResponse,
      PostV1KycReviewsByReviewIdDecisionApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/reviews/${encodeURIComponent(String(queryArg.reviewId))}/decision`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    putV1KycReviewsByReviewIdDocumentsAndDocumentIdType: build.mutation<
      PutV1KycReviewsByReviewIdDocumentsAndDocumentIdTypeApiResponse,
      PutV1KycReviewsByReviewIdDocumentsAndDocumentIdTypeApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/reviews/${encodeURIComponent(String(queryArg.reviewId))}/documents/${encodeURIComponent(String(queryArg.documentId))}/type`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    postV1KycReviewsByReviewIdReassign: build.mutation<
      PostV1KycReviewsByReviewIdReassignApiResponse,
      PostV1KycReviewsByReviewIdReassignApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/kyc/reviews/${encodeURIComponent(String(queryArg.reviewId))}/reassign`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postV1Login: build.mutation<PostV1LoginApiResponse, PostV1LoginApiArg>({
      query: (queryArg) => ({
        url: `/v1/login`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postV1Logout: build.mutation<PostV1LogoutApiResponse, PostV1LogoutApiArg>({
      query: () => ({ url: `/v1/logout`, method: "POST" }),
    }),
    getV1Me: build.query<GetV1MeApiResponse, GetV1MeApiArg>({
      query: () => ({ url: `/v1/me` }),
    }),
    getV1MoneySubmissionsById: build.query<
      GetV1MoneySubmissionsByIdApiResponse,
      GetV1MoneySubmissionsByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/money-submissions/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    getV1Notices: build.query<GetV1NoticesApiResponse, GetV1NoticesApiArg>({
      query: () => ({ url: `/v1/notices` }),
    }),
    postV1Notices: build.mutation<PostV1NoticesApiResponse, PostV1NoticesApiArg>({
      query: (queryArg) => ({
        url: `/v1/notices`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    deleteV1NoticesById: build.mutation<DeleteV1NoticesByIdApiResponse, DeleteV1NoticesByIdApiArg>({
      query: (queryArg) => ({
        url: `/v1/notices/${encodeURIComponent(String(queryArg.id))}`,
        method: "DELETE",
      }),
    }),
    patchV1NoticesById: build.mutation<PatchV1NoticesByIdApiResponse, PatchV1NoticesByIdApiArg>({
      query: (queryArg) => ({
        url: `/v1/notices/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    getV1OnboardingConfig: build.query<
      GetV1OnboardingConfigApiResponse,
      GetV1OnboardingConfigApiArg
    >({
      query: () => ({ url: `/v1/onboarding-config` }),
    }),
    postV1OnboardingConfig: build.mutation<
      PostV1OnboardingConfigApiResponse,
      PostV1OnboardingConfigApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding-config`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getV1OnboardingConfigDiff: build.query<
      GetV1OnboardingConfigDiffApiResponse,
      GetV1OnboardingConfigDiffApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding-config/diff`,
        params: {
          fromId: queryArg.fromId,
          toId: queryArg.toId,
        },
      }),
    }),
    getV1OnboardingConfigById: build.query<
      GetV1OnboardingConfigByIdApiResponse,
      GetV1OnboardingConfigByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding-config/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    patchV1OnboardingConfigById: build.mutation<
      PatchV1OnboardingConfigByIdApiResponse,
      PatchV1OnboardingConfigByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding-config/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    postV1OnboardingConfigByIdConvert: build.mutation<
      PostV1OnboardingConfigByIdConvertApiResponse,
      PostV1OnboardingConfigByIdConvertApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding-config/${encodeURIComponent(String(queryArg.id))}/convert`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postV1OnboardingConfigByIdPublish: build.mutation<
      PostV1OnboardingConfigByIdPublishApiResponse,
      PostV1OnboardingConfigByIdPublishApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding-config/${encodeURIComponent(String(queryArg.id))}/publish`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postV1OnboardingConfigByIdRollback: build.mutation<
      PostV1OnboardingConfigByIdRollbackApiResponse,
      PostV1OnboardingConfigByIdRollbackApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/onboarding-config/${encodeURIComponent(String(queryArg.id))}/rollback`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postV1PasswordChange: build.mutation<
      PostV1PasswordChangeApiResponse,
      PostV1PasswordChangeApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/password/change`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getV1SettingsAuth: build.query<GetV1SettingsAuthApiResponse, GetV1SettingsAuthApiArg>({
      query: () => ({ url: `/v1/settings/auth` }),
    }),
    putV1SettingsAuth: build.mutation<PutV1SettingsAuthApiResponse, PutV1SettingsAuthApiArg>({
      query: (queryArg) => ({
        url: `/v1/settings/auth`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    getV1SettingsSecurity: build.query<
      GetV1SettingsSecurityApiResponse,
      GetV1SettingsSecurityApiArg
    >({
      query: () => ({ url: `/v1/settings/security` }),
    }),
    putV1SettingsSecurity: build.mutation<
      PutV1SettingsSecurityApiResponse,
      PutV1SettingsSecurityApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/settings/security`,
        method: "PUT",
        body: queryArg.body,
      }),
    }),
    getV1SupportRequestsByRequestId: build.query<
      GetV1SupportRequestsByRequestIdApiResponse,
      GetV1SupportRequestsByRequestIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/support/requests/${encodeURIComponent(String(queryArg.requestId))}`,
      }),
    }),
    getV1SupportTickets: build.query<GetV1SupportTicketsApiResponse, GetV1SupportTicketsApiArg>({
      query: (queryArg) => ({
        url: `/v1/support/tickets`,
        params: {
          status: queryArg.status,
          agent: queryArg.agent,
          from: queryArg["from"],
          to: queryArg.to,
          page: queryArg.page,
        },
      }),
    }),
    getV1SupportTicketsById: build.query<
      GetV1SupportTicketsByIdApiResponse,
      GetV1SupportTicketsByIdApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/support/tickets/${encodeURIComponent(String(queryArg.id))}`,
      }),
    }),
    postV1SupportTicketsByIdRemarks: build.mutation<
      PostV1SupportTicketsByIdRemarksApiResponse,
      PostV1SupportTicketsByIdRemarksApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/support/tickets/${encodeURIComponent(String(queryArg.id))}/remarks`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    postV1SupportTicketsByIdStatus: build.mutation<
      PostV1SupportTicketsByIdStatusApiResponse,
      PostV1SupportTicketsByIdStatusApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/support/tickets/${encodeURIComponent(String(queryArg.id))}/status`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    getV1Users: build.query<GetV1UsersApiResponse, GetV1UsersApiArg>({
      query: () => ({ url: `/v1/users` }),
    }),
    postV1Users: build.mutation<PostV1UsersApiResponse, PostV1UsersApiArg>({
      query: (queryArg) => ({
        url: `/v1/users`,
        method: "POST",
        body: queryArg.body,
      }),
    }),
    patchV1UsersById: build.mutation<PatchV1UsersByIdApiResponse, PatchV1UsersByIdApiArg>({
      query: (queryArg) => ({
        url: `/v1/users/${encodeURIComponent(String(queryArg.id))}`,
        method: "PATCH",
        body: queryArg.body,
      }),
    }),
    postV1UsersByIdPasswordReset: build.mutation<
      PostV1UsersByIdPasswordResetApiResponse,
      PostV1UsersByIdPasswordResetApiArg
    >({
      query: (queryArg) => ({
        url: `/v1/users/${encodeURIComponent(String(queryArg.id))}/password/reset`,
        method: "POST",
      }),
    }),
  }),
  overrideExisting: false,
});
export { injectedRtkApi as api };
export type ListAdminAttendanceEventsApiResponse = /** status 200 Default Response */ {
  items: {
    accuracy: number;
    clientId: string;
    clientName: string | null;
    correctedAt: string | null;
    correctedBy: string | null;
    correctionReason: string | null;
    createdAt: string;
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
export type GetAdminRolesV1PermissionsApiResponse = /** status 200 Default Response */ {
  permissions: {
    code: string;
    description: string;
    label: string;
    labelKey: string;
    portal: "admin" | "kyc" | "support";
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
        | "kyc.cases.read"
        | "kyc.cases.mine"
        | "kyc.cases.decide"
        | "kyc.cases.manage"
        | "kyc.documents.verify"
        | "kyc.crm.read"
        | "kyc.profile.edit"
        | "support.tickets.read"
        | "support.tickets.reply";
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
      | "kyc.cases.read"
      | "kyc.cases.mine"
      | "kyc.cases.decide"
      | "kyc.cases.manage"
      | "kyc.documents.verify"
      | "kyc.crm.read"
      | "kyc.profile.edit"
      | "support.tickets.read"
      | "support.tickets.reply";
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
        | "kyc.cases.read"
        | "kyc.cases.mine"
        | "kyc.cases.decide"
        | "kyc.cases.manage"
        | "kyc.documents.verify"
        | "kyc.crm.read"
        | "kyc.profile.edit"
        | "support.tickets.read"
        | "support.tickets.reply";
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
      | "kyc.cases.read"
      | "kyc.cases.mine"
      | "kyc.cases.decide"
      | "kyc.cases.manage"
      | "kyc.documents.verify"
      | "kyc.crm.read"
      | "kyc.profile.edit"
      | "support.tickets.read"
      | "support.tickets.reply";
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
        | "kyc.cases.read"
        | "kyc.cases.mine"
        | "kyc.cases.decide"
        | "kyc.cases.manage"
        | "kyc.documents.verify"
        | "kyc.crm.read"
        | "kyc.profile.edit"
        | "support.tickets.read"
        | "support.tickets.reply";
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
    portal: "admin" | "kyc" | "support";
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
  portal?: "admin" | "kyc" | "support";
};
export type PostAdminRolesV1RolesApiResponse = /** status 201 Default Response */ {
  createdAt: string;
  description: string;
  id: string;
  isSystem: boolean;
  name: string;
  portal: "admin" | "kyc" | "support";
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
    portal: "admin" | "kyc" | "support";
    responsibilityIds: string[];
  };
};
export type PatchAdminRolesV1RolesByIdApiResponse = /** status 200 Default Response */ {
  createdAt: string;
  description: string;
  id: string;
  isSystem: boolean;
  name: string;
  portal: "admin" | "kyc" | "support";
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
      portal: "admin" | "kyc" | "support";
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
      portal: "admin" | "kyc" | "support";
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
    | "kyc.cases.read"
    | "kyc.cases.mine"
    | "kyc.cases.decide"
    | "kyc.cases.manage"
    | "kyc.documents.verify"
    | "kyc.crm.read"
    | "kyc.profile.edit"
    | "support.tickets.read"
    | "support.tickets.reply";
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
export type GetV1AgentsApiResponse = /** status 200 Default Response */ {
  agentCode: string;
  id: string;
  mobileMasked: string;
  name: string;
  status: string;
}[];
export type GetV1AgentsApiArg = {
  /** 10-digit mobile number, 10-character PAN, or 8-digit agent code */
  mobile: string;
};
export type PostV1AgentsApiResponse = /** status 201 Default Response */ {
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
export type PostV1AgentsApiArg = {
  body: {
    email?: string;
    entitlements?: string[];
    mobile: string;
    name: string;
  };
};
export type GetV1AgentsByIdApiResponse = /** status 200 Default Response */ {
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
export type GetV1AgentsByIdApiArg = {
  id: string;
};
export type PostV1AgentsByIdActivateApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PostV1AgentsByIdActivateApiArg = {
  id: string;
};
export type GetV1AgentsByIdAppDeviceApiResponse =
  | /** status 200 Default Response */ {
      appVersion: string;
      biometricEnabled: boolean;
      boundAt: string;
      id: string;
      lastSeenAt: string;
      model: string;
    }
  | null;
export type GetV1AgentsByIdAppDeviceApiArg = {
  id: string;
};
export type PostV1AgentsByIdAppDeviceRevokeApiResponse = /** status 200 Default Response */ {
  revoked: boolean;
};
export type PostV1AgentsByIdAppDeviceRevokeApiArg = {
  id: string;
};
export type PutV1AgentsByIdEntitlementsApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PutV1AgentsByIdEntitlementsApiArg = {
  id: string;
  body: {
    services: string[];
  };
};
export type PostV1AgentsByIdFactorsPinResetApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PostV1AgentsByIdFactorsPinResetApiArg = {
  id: string;
};
export type PostV1AgentsByIdFactorsTpinResetApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PostV1AgentsByIdFactorsTpinResetApiArg = {
  id: string;
};
export type PostV1AgentsByIdIntegrityExemptionApiResponse = /** status 200 Default Response */ {
  createdAt: string;
  expiresAt: string | null;
  grantedByEmail: string;
  id: string;
  reason: string;
};
export type PostV1AgentsByIdIntegrityExemptionApiArg = {
  id: string;
  body: {
    expiresAt?: string;
    reason: string;
  };
};
export type PostV1AgentsByIdIntegrityExemptionRevokeApiResponse =
  /** status 200 Default Response */ {
    revoked: boolean;
  };
export type PostV1AgentsByIdIntegrityExemptionRevokeApiArg = {
  id: string;
  body: {
    reason: string;
  };
};
export type GetV1AgentsByIdKycApiResponse = /** status 200 Default Response */ {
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
export type GetV1AgentsByIdKycApiArg = {
  id: string;
};
export type GetV1AgentsByIdKycDocumentsAndDocumentIdApiResponse =
  /** status 200 Default Response */ {
    contentBase64: string;
    contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
    documentId: string;
    filename: string;
    sizeBytes: number;
  };
export type GetV1AgentsByIdKycDocumentsAndDocumentIdApiArg = {
  id: string;
  documentId: string;
};
export type PostV1AgentsByIdMoneyCooldownClearApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PostV1AgentsByIdMoneyCooldownClearApiArg = {
  id: string;
};
export type GetV1AgentsByIdMoneySubmissionsApiResponse = /** status 200 Default Response */ {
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
export type GetV1AgentsByIdMoneySubmissionsApiArg = {
  id: string;
};
export type PostV1AgentsByIdPasswordResetApiResponse = /** status 200 Default Response */ {
  delivery: {
    email: "sent" | "failed" | "none";
    emailMasked: string | null;
    sms: "sent" | "failed" | "none";
    smsMasked: string | null;
  };
};
export type PostV1AgentsByIdPasswordResetApiArg = {
  id: string;
};
export type PutV1AgentsByIdProofsApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PutV1AgentsByIdProofsApiArg = {
  id: string;
  body: {
    dob?: string;
    pan?: string;
  };
};
export type GetV1BannersApiResponse = /** status 200 Default Response */ {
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
export type GetV1BannersApiArg = void;
export type PostV1BannersApiResponse = /** status 201 Default Response */ {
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
export type PostV1BannersApiArg = {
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
export type DeleteV1BannersByIdApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type DeleteV1BannersByIdApiArg = {
  id: string;
};
export type PatchV1BannersByIdApiResponse = /** status 200 Default Response */ {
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
export type PatchV1BannersByIdApiArg = {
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
export type GetV1CreditAccountsApiResponse = /** status 200 Default Response */ {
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
export type GetV1CreditAccountsApiArg = {
  search?: string;
  active?: "true" | "false";
  pageSize?: number;
  cursor?: string;
};
export type PostV1CreditAccountsApiResponse = /** status 201 Default Response */ {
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
export type PostV1CreditAccountsApiArg = {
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
export type PatchV1CreditAccountsByIdApiResponse = /** status 200 Default Response */ {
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
export type PatchV1CreditAccountsByIdApiArg = {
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
export type GetV1CreditRequestsApiResponse = /** status 200 Default Response */ {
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
export type GetV1CreditRequestsApiArg = {
  state?: "pending" | "success" | "failed";
  from: string;
  to: string;
  agent?: string;
  cursor?: string;
};
export type GetV1CreditRequestsByIdApiResponse = /** status 200 Default Response */ {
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
export type GetV1CreditRequestsByIdApiArg = {
  id: string;
};
export type PostV1CreditRequestsByIdDecisionApiResponse = /** status 200 Default Response */ {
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
export type PostV1CreditRequestsByIdDecisionApiArg = {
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
export type PostV1CreditRequestsByIdSlipUrlApiResponse = /** status 200 Default Response */ {
  expiresAt: string;
  grant: string;
};
export type PostV1CreditRequestsByIdSlipUrlApiArg = {
  id: string;
};
export type GetV1DownloadsApiResponse = /** status 200 Default Response */ {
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
export type GetV1DownloadsApiArg = void;
export type PostV1DownloadsApiResponse = /** status 201 Default Response */ {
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
export type PostV1DownloadsApiArg = {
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
export type DeleteV1DownloadsByIdApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type DeleteV1DownloadsByIdApiArg = {
  id: string;
};
export type PatchV1DownloadsByIdApiResponse = /** status 200 Default Response */ {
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
export type PatchV1DownloadsByIdApiArg = {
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
export type GetV1IibfCertificatesApiResponse = /** status 200 Default Response */ {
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
export type GetV1IibfCertificatesApiArg = {
  status?: "pending_review" | "approved" | "rejected";
  page?: number;
};
export type GetV1IibfCertificatesByAgentIdApiResponse = /** status 200 Default Response */ {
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
export type GetV1IibfCertificatesByAgentIdApiArg = {
  agentId: string;
};
export type PostV1IibfCertificatesByAgentIdDecisionApiResponse =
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
export type PostV1IibfCertificatesByAgentIdDecisionApiArg = {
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
export type GetV1IncidentsApiResponse = /** status 200 Default Response */ {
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
export type GetV1IncidentsApiArg = void;
export type DeleteV1IncidentsByServiceCodeApiResponse = unknown;
export type DeleteV1IncidentsByServiceCodeApiArg = {
  serviceCode: string;
};
export type PutV1IncidentsByServiceCodeApiResponse = /** status 200 Default Response */ {
  endsAt: string | null;
  message: string | null;
  serviceCode: string;
  startsAt: string;
  status: "degraded" | "down";
  updatedAt: string;
  updatedBy: string;
};
export type PutV1IncidentsByServiceCodeApiArg = {
  serviceCode: string;
  body: {
    endsAt?: string | null;
    message?: string | null;
    startsAt?: string;
    status: "degraded" | "down";
  };
};
export type PostV1KycCrmAgentsApiResponse = /** status 200 Default Response */ {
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
export type PostV1KycCrmAgentsApiArg = {
  body: {
    agentCode?: string;
    agentMobile?: string;
    agentPan?: string;
  };
};
export type GetV1KycDashboardApiResponse = /** status 200 Default Response */ {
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
export type GetV1KycDashboardApiArg = {
  /** Inclusive calendar date in dateBasis, applied to submission time */
  submittedFrom: string;
  /** Inclusive calendar date in dateBasis, applied to submission time */
  submittedTo: string;
  /** Calendar date basis; defaults to UTC */
  dateBasis?: "UTC" | "IST";
};
export type GetV1KycOfficersApiResponse = /** status 200 Default Response */ {
  id: string;
  name: string;
}[];
export type GetV1KycOfficersApiArg = void;
export type GetV1KycOpenApiResponse = /** status 200 Default Response */ {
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
export type GetV1KycOpenApiArg = {
  cursor?: string;
  limit?: number;
  sort?: "submitted_desc" | "submitted_asc" | "status_asc" | "status_desc";
  /** Filter by assigned KYC officer */
  officerId?: string;
  /** true lists unassigned open cases only */
  unassigned?: "true" | "false";
};
export type PatchV1KycProfileApiResponse = /** status 200 Default Response */ {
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
export type PatchV1KycProfileApiArg = {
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
export type PostV1KycProfileLookupApiResponse = /** status 200 Default Response */ {
  agentMobile: string;
  agentName: string;
  documents: {
    contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
    documentId: string;
    field?: string | null;
    label: string;
    reasonCode:
      | (
          | "DOCUMENT_UNREADABLE"
          | "KYC_DOCUMENT_MISMATCH"
          | "DOCUMENT_EXPIRED"
          | "INFORMATION_MISMATCH"
          | "OTHER"
        )
      | null;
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
    code:
      | "DOCUMENT_UNREADABLE"
      | "KYC_DOCUMENT_MISMATCH"
      | "DOCUMENT_EXPIRED"
      | "INFORMATION_MISMATCH"
      | "OTHER";
    label: string;
  }[];
  reviewId: string;
  status: "pending" | "approved" | "rejected";
  version: number;
};
export type PostV1KycProfileLookupApiArg = {
  body: {
    agentCode?: string;
    agentMobile?: string;
    agentPan?: string;
  };
};
export type PostV1KycProfileQuickUploadApiResponse = /** status 200 Default Response */ {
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
export type PostV1KycProfileQuickUploadApiArg = {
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
export type GetV1KycProfileReviewsByReviewIdDocumentsAndDocumentIdApiResponse =
  /** status 200 Default Response */ Blob;
export type GetV1KycProfileReviewsByReviewIdDocumentsAndDocumentIdApiArg = {
  reviewId: string;
  documentId: string;
};
export type GetV1KycQueueApiResponse = /** status 200 Default Response */ {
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
export type GetV1KycQueueApiArg = {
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
export type GetV1KycQueueCountsApiResponse = /** status 200 Default Response */ {
  counts: {
    APPROVED: number;
    ASSIGNED: number;
    PENDING: number;
    REJECTED: number;
  };
  /** More Core review pages remain in the current scan */
  syncPending: boolean;
};
export type GetV1KycQueueCountsApiArg = void;
export type GetV1KycReasonsApiResponse = /** status 200 Default Response */ {
  items: {
    code:
      | "DOCUMENT_UNREADABLE"
      | "KYC_DOCUMENT_MISMATCH"
      | "DOCUMENT_EXPIRED"
      | "INFORMATION_MISMATCH"
      | "OTHER";
    label: string;
  }[];
};
export type GetV1KycReasonsApiArg = void;
export type PostV1KycReportsApiResponse = /** status 200 Default Response */ {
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
export type PostV1KycReportsApiArg = {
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
export type GetV1KycReviewsByReviewIdApiResponse = /** status 200 Default Response */ {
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
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
        }
    )[];
    field?: string | null;
    outcome: "approved" | "rejected";
    reasonCode:
      | (
          | "DOCUMENT_UNREADABLE"
          | "KYC_DOCUMENT_MISMATCH"
          | "DOCUMENT_EXPIRED"
          | "INFORMATION_MISMATCH"
          | "OTHER"
        )
      | null;
    remark: string;
    version: number;
  }[];
  documentCount: number;
  documents: {
    contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
    documentId: string;
    field?: string | null;
    label: string;
    reasonCode:
      | (
          | "DOCUMENT_UNREADABLE"
          | "KYC_DOCUMENT_MISMATCH"
          | "DOCUMENT_EXPIRED"
          | "INFORMATION_MISMATCH"
          | "OTHER"
        )
      | null;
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
export type GetV1KycReviewsByReviewIdApiArg = {
  reviewId: string;
};
export type PostV1KycReviewsByReviewIdDecisionApiResponse = /** status 200 Default Response */ {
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
export type PostV1KycReviewsByReviewIdDecisionApiArg = {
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
          reasonCode:
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER";
        }
    )[];
    expectedVersion: number;
    field?: string;
    outcome: "approved" | "rejected";
    reasonCode?:
      | "DOCUMENT_UNREADABLE"
      | "KYC_DOCUMENT_MISMATCH"
      | "DOCUMENT_EXPIRED"
      | "INFORMATION_MISMATCH"
      | "OTHER";
    remark: string;
  };
};
export type PutV1KycReviewsByReviewIdDocumentsAndDocumentIdTypeApiResponse =
  /** status 200 Default Response */ {
    document: {
      contentType: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
      documentId: string;
      field?: string | null;
      label: string;
      reasonCode:
        | (
            | "DOCUMENT_UNREADABLE"
            | "KYC_DOCUMENT_MISMATCH"
            | "DOCUMENT_EXPIRED"
            | "INFORMATION_MISMATCH"
            | "OTHER"
          )
        | null;
      sizeBytes: number;
      status: "pending" | "approved" | "rejected";
      type: string;
      uploadedAt: string;
    };
    version: number;
  };
export type PutV1KycReviewsByReviewIdDocumentsAndDocumentIdTypeApiArg = {
  reviewId: string;
  documentId: string;
  body: {
    clientRef: string;
    expectedVersion: number;
    type: string;
  };
};
export type PostV1KycReviewsByReviewIdReassignApiResponse = /** status 200 Default Response */ {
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
export type PostV1KycReviewsByReviewIdReassignApiArg = {
  reviewId: string;
  body: {
    officerId: string;
    reason: string;
  };
};
export type PostV1LoginApiResponse = /** status 200 Default Response */ {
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
export type PostV1LoginApiArg = {
  body: {
    email: string;
    password: string;
  };
};
export type PostV1LogoutApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type PostV1LogoutApiArg = void;
export type GetV1MeApiResponse = /** status 200 Default Response */ {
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
export type GetV1MeApiArg = void;
export type GetV1MoneySubmissionsByIdApiResponse = /** status 200 Default Response */ {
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
export type GetV1MoneySubmissionsByIdApiArg = {
  id: string;
};
export type GetV1NoticesApiResponse = /** status 200 Default Response */ {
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
export type GetV1NoticesApiArg = void;
export type PostV1NoticesApiResponse = /** status 201 Default Response */ {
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
export type PostV1NoticesApiArg = {
  body: {
    active?: boolean;
    body: string;
    endsAt?: string | null;
    severity: "info" | "warning" | "critical";
    startsAt: string;
    title: string;
  };
};
export type DeleteV1NoticesByIdApiResponse = /** status 200 Default Response */ {
  ok: true;
};
export type DeleteV1NoticesByIdApiArg = {
  id: string;
};
export type PatchV1NoticesByIdApiResponse = /** status 200 Default Response */ {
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
export type PatchV1NoticesByIdApiArg = {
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
export type GetV1OnboardingConfigApiResponse = /** status 200 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  version: number;
}[];
export type GetV1OnboardingConfigApiArg = void;
export type PostV1OnboardingConfigApiResponse = /** status 201 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  version: number;
};
export type PostV1OnboardingConfigApiArg = {
  body: {
    sourceId?: string;
  };
};
export type GetV1OnboardingConfigDiffApiResponse = /** status 200 Default Response */ {
  changes: {
    after?: any;
    before?: any;
    path: string;
  }[];
  fromVersion: number | null;
  toChecksum: string;
  toVersion: number;
};
export type GetV1OnboardingConfigDiffApiArg = {
  /** Defaults to the current published version. */
  fromId?: string;
  toId: string;
};
export type GetV1OnboardingConfigByIdApiResponse = /** status 200 Default Response */ {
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
export type GetV1OnboardingConfigByIdApiArg = {
  id: string;
};
export type PatchV1OnboardingConfigByIdApiResponse = /** status 200 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  version: number;
};
export type PatchV1OnboardingConfigByIdApiArg = {
  id: string;
  body: {
    /** Conforms to the body returned by GET /v1/onboarding-config/{id}. */
    body: any;
    expectedChecksum?: string;
  };
};
export type PostV1OnboardingConfigByIdConvertApiResponse = /** status 200 Default Response */ {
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
export type PostV1OnboardingConfigByIdConvertApiArg = {
  id: string;
  body: {
    expectedChecksum?: string;
  };
};
export type PostV1OnboardingConfigByIdPublishApiResponse = /** status 200 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  version: number;
};
export type PostV1OnboardingConfigByIdPublishApiArg = {
  id: string;
  body: {
    expectedChecksum: string;
    expectedCurrentVersion: number | null;
  };
};
export type PostV1OnboardingConfigByIdRollbackApiResponse = /** status 201 Default Response */ {
  checksum: string;
  createdAt: string;
  createdBy: string;
  id: string;
  publishedAt: string | null;
  publishedBy: string | null;
  status: "draft" | "published" | "retired";
  version: number;
};
export type PostV1OnboardingConfigByIdRollbackApiArg = {
  id: string;
  body: {
    expectedCurrentVersion: number | null;
  };
};
export type PostV1PasswordChangeApiResponse = /** status 200 Default Response */ {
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
export type PostV1PasswordChangeApiArg = {
  body: {
    currentPassword: string;
    newPassword: string;
  };
};
export type GetV1SettingsAuthApiResponse = /** status 200 Default Response */ {
  /** Null uses the BFF environment default. */
  passwordResetCoolOffMinutes: number | null;
};
export type GetV1SettingsAuthApiArg = void;
export type PutV1SettingsAuthApiResponse = /** status 200 Default Response */ {
  passwordResetCoolOffMinutes: number;
};
export type PutV1SettingsAuthApiArg = {
  body: {
    passwordResetCoolOffMinutes: number;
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
export type GetV1SupportRequestsByRequestIdApiResponse = /** status 200 Default Response */ {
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
export type GetV1SupportRequestsByRequestIdApiArg = {
  requestId: string;
};
export type GetV1SupportTicketsApiResponse = /** status 200 Default Response */ {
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
export type GetV1SupportTicketsApiArg = {
  status?: "open" | "in_review" | "resolved";
  agent?: string;
  from?: string;
  to?: string;
  page?: number;
};
export type GetV1SupportTicketsByIdApiResponse = /** status 200 Default Response */ {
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
export type GetV1SupportTicketsByIdApiArg = {
  id: string;
};
export type PostV1SupportTicketsByIdRemarksApiResponse = /** status 200 Default Response */ {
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
export type PostV1SupportTicketsByIdRemarksApiArg = {
  id: string;
  body: {
    text: string;
  };
};
export type PostV1SupportTicketsByIdStatusApiResponse = /** status 200 Default Response */ {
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
export type PostV1SupportTicketsByIdStatusApiArg = {
  id: string;
  body: {
    remark?: string;
    status: "in_review" | "resolved";
  };
};
export type GetV1UsersApiResponse = /** status 200 Default Response */ {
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
export type GetV1UsersApiArg = void;
export type PostV1UsersApiResponse = /** status 201 Default Response */ {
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
export type PostV1UsersApiArg = {
  body: {
    email: string;
    grants?: ("kyc_crm_agent" | "kyc_profile_edit" | "kyc_document_verification")[];
    name: string;
    role: "admin" | "manager" | "officer" | "support" | "kyc_officer" | "kyc_manager";
  };
};
export type PatchV1UsersByIdApiResponse = /** status 200 Default Response */ {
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
export type PatchV1UsersByIdApiArg = {
  id: string;
  body: {
    disabled?: boolean;
    grants?: ("kyc_crm_agent" | "kyc_profile_edit" | "kyc_document_verification")[];
    name?: string;
    role?: "admin" | "manager" | "officer" | "support" | "kyc_officer" | "kyc_manager";
  };
};
export type PostV1UsersByIdPasswordResetApiResponse = /** status 200 Default Response */ {
  delivery: {
    email: "sent" | "failed" | "none";
    emailMasked: string | null;
    sms: "sent" | "failed" | "none";
    smsMasked: string | null;
  };
};
export type PostV1UsersByIdPasswordResetApiArg = {
  id: string;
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
};
export const {
  useListAdminAttendanceEventsQuery,
  useGetAdminAttendanceEventQuery,
  useCorrectAdminAttendanceEventMutation,
  useListAdminAttendanceGeofencePointsQuery,
  useCreateAdminAttendanceGeofencePointMutation,
  useUpdateAdminAttendanceGeofencePointMutation,
  useGetAdminAttendanceGeofenceSettingsQuery,
  useUpdateAdminAttendanceGeofenceSettingsMutation,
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
  useGetV1AgentsQuery,
  usePostV1AgentsMutation,
  useGetV1AgentsByIdQuery,
  usePostV1AgentsByIdActivateMutation,
  useGetV1AgentsByIdAppDeviceQuery,
  usePostV1AgentsByIdAppDeviceRevokeMutation,
  usePutV1AgentsByIdEntitlementsMutation,
  usePostV1AgentsByIdFactorsPinResetMutation,
  usePostV1AgentsByIdFactorsTpinResetMutation,
  usePostV1AgentsByIdIntegrityExemptionMutation,
  usePostV1AgentsByIdIntegrityExemptionRevokeMutation,
  useGetV1AgentsByIdKycQuery,
  useGetV1AgentsByIdKycDocumentsAndDocumentIdQuery,
  usePostV1AgentsByIdMoneyCooldownClearMutation,
  useGetV1AgentsByIdMoneySubmissionsQuery,
  usePostV1AgentsByIdPasswordResetMutation,
  usePutV1AgentsByIdProofsMutation,
  useGetV1BannersQuery,
  usePostV1BannersMutation,
  useDeleteV1BannersByIdMutation,
  usePatchV1BannersByIdMutation,
  useBootstrapAdminMutation,
  useGetPublicBrandConfigQuery,
  useGetV1CreditAccountsQuery,
  usePostV1CreditAccountsMutation,
  usePatchV1CreditAccountsByIdMutation,
  useGetV1CreditRequestsQuery,
  useGetV1CreditRequestsByIdQuery,
  usePostV1CreditRequestsByIdDecisionMutation,
  usePostV1CreditRequestsByIdSlipUrlMutation,
  useGetV1DownloadsQuery,
  usePostV1DownloadsMutation,
  useDeleteV1DownloadsByIdMutation,
  usePatchV1DownloadsByIdMutation,
  useGetV1IibfCertificatesQuery,
  useGetV1IibfCertificatesByAgentIdQuery,
  usePostV1IibfCertificatesByAgentIdDecisionMutation,
  useGetV1IncidentsQuery,
  useDeleteV1IncidentsByServiceCodeMutation,
  usePutV1IncidentsByServiceCodeMutation,
  usePostV1KycCrmAgentsMutation,
  useGetV1KycDashboardQuery,
  useGetV1KycOfficersQuery,
  useGetV1KycOpenQuery,
  usePatchV1KycProfileMutation,
  usePostV1KycProfileLookupMutation,
  usePostV1KycProfileQuickUploadMutation,
  useGetV1KycProfileReviewsByReviewIdDocumentsAndDocumentIdQuery,
  useGetV1KycQueueQuery,
  useGetV1KycQueueCountsQuery,
  useGetV1KycReasonsQuery,
  usePostV1KycReportsMutation,
  useGetV1KycReviewsByReviewIdQuery,
  usePostV1KycReviewsByReviewIdDecisionMutation,
  usePutV1KycReviewsByReviewIdDocumentsAndDocumentIdTypeMutation,
  usePostV1KycReviewsByReviewIdReassignMutation,
  usePostV1LoginMutation,
  usePostV1LogoutMutation,
  useGetV1MeQuery,
  useGetV1MoneySubmissionsByIdQuery,
  useGetV1NoticesQuery,
  usePostV1NoticesMutation,
  useDeleteV1NoticesByIdMutation,
  usePatchV1NoticesByIdMutation,
  useGetV1OnboardingConfigQuery,
  usePostV1OnboardingConfigMutation,
  useGetV1OnboardingConfigDiffQuery,
  useGetV1OnboardingConfigByIdQuery,
  usePatchV1OnboardingConfigByIdMutation,
  usePostV1OnboardingConfigByIdConvertMutation,
  usePostV1OnboardingConfigByIdPublishMutation,
  usePostV1OnboardingConfigByIdRollbackMutation,
  usePostV1PasswordChangeMutation,
  useGetV1SettingsAuthQuery,
  usePutV1SettingsAuthMutation,
  useGetV1SettingsSecurityQuery,
  usePutV1SettingsSecurityMutation,
  useGetV1SupportRequestsByRequestIdQuery,
  useGetV1SupportTicketsQuery,
  useGetV1SupportTicketsByIdQuery,
  usePostV1SupportTicketsByIdRemarksMutation,
  usePostV1SupportTicketsByIdStatusMutation,
  useGetV1UsersQuery,
  usePostV1UsersMutation,
  usePatchV1UsersByIdMutation,
  usePostV1UsersByIdPasswordResetMutation,
} = injectedRtkApi;
