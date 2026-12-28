import { http, HttpResponse } from "msw";
import { isOpen, kycPath, type CaseDetail, type CaseSummary, type ReportFilters } from "../api";
import type {
  GetKycCasesV1DashboardApiResponse,
  GetKycCasesV1QueueApiResponse,
  GetKycCasesV1QueueCountsApiResponse,
  GetAdminAuthV1MeApiResponse,
  PatchKycCasesV1ProfileApiArg,
  PostKycCasesV1CrmAgentsApiArg,
  PostKycCasesV1CrmAgentsApiResponse,
  PostKycCasesV1ProfileLookupApiArg,
  PostKycCasesV1ProfileLookupApiResponse,
  PostKycCasesV1ProfileQuickUploadApiArg,
  PostKycCasesV1ProfileQuickUploadApiResponse,
  PatchKycCasesV1ProfileApiResponse,
  PostKycCasesV1ReportsApiArg,
  PostKycCasesV1ReportsApiResponse,
  PostKycCasesV1ReviewsByReviewIdDecisionApiArg,
  PostKycCasesV1ReviewsByReviewIdDecisionApiResponse,
  PostKycCasesV1ReviewsByReviewIdReassignApiArg,
  PostKycCasesV1ReviewsByReviewIdReassignApiResponse,
  PostAdminAuthV1LoginApiArg,
  PostAdminAuthV1LoginApiResponse,
  PostAdminAuthV1LogoutApiResponse,
  PostAdminAuthV1PasswordChangeApiArg,
  PostAdminAuthV1PasswordChangeApiResponse,
  PutKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdTypeApiArg,
  PutKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdTypeApiResponse,
} from "../api/generated-api";
import { fixtureCases, manager, officer, officers, reasons } from "./fixtures";
import { mockImage, mockPdf } from "./media";

type ReviewParams = { reviewId: string };
type DocumentParams = ReviewParams & { documentId: string };
type Problem = { code: string };
const fail = (status: number, code: string) => HttpResponse.json<Problem>({ code }, { status });
const noReview = () => fail(404, "KYC_REVIEW_NOT_FOUND");

function summary({
  captured: _captured,
  assignments: _assignments,
  documents,
  decisionHistory,
  ...row
}: CaseDetail): CaseSummary {
  return {
    ...row,
    reasonCodes: [
      ...new Set(
        [decisionHistory.at(-1)?.reasonCode, ...documents.map((file) => file.reasonCode)].filter(
          (code): code is NonNullable<typeof code> => !!code,
        ),
      ),
    ],
  };
}

function counts(cases: CaseDetail[]): GetKycCasesV1QueueCountsApiResponse["counts"] {
  const result = { PENDING: 0, ASSIGNED: 0, APPROVED: 0, REJECTED: 0 };
  cases.forEach(({ status }) => result[status]++);
  return result;
}

function page(rows: CaseSummary[], cursor?: string, limit = 25): GetKycCasesV1QueueApiResponse {
  const start = Number(cursor ?? 0);
  const end = start + limit;
  return {
    items: rows.slice(start, end),
    nextCursor: end < rows.length ? String(end) : null,
    syncPending: false,
  };
}

export function createMocks(origin: string) {
  let staff: GetAdminAuthV1MeApiResponse | undefined;
  let cases = fixtureCases();
  const endpoint = (path: string) => origin + path;
  const path = (suffix: string) => endpoint(kycPath + suffix);
  const deny = () => (staff ? fail(403, "FORBIDDEN") : fail(401, "UNAUTHENTICATED"));
  const find = (id: string) => cases.find((item) => item.reviewId === id);
  const isManager = () => staff?.role === "kyc_manager";
  const isOfficer = () => staff?.role === "kyc_officer";
  const canRead = (item: CaseDetail) =>
    isManager() || (isOfficer() && item.officer?.id === staff?.id);
  const granted = (grant: NonNullable<GetAdminAuthV1MeApiResponse["grants"]>[number]) =>
    staff?.grants?.includes(grant);

  const fixturePans: Record<string, string> = {
    "9000000001": "ABCDE1231F",
    "9000000002": "ABCDE1232F",
    "9000000003": "ABCDE1233F",
    "9000000004": "ABCDE1234F",
  };
  const fixtureCodes: Record<string, string> = {
    "9000000001": "10000001",
    "9000000002": "10000002",
    "9000000003": "10000003",
    "9000000004": "10000004",
  };

  function matchesIdentifier(
    item: CaseDetail,
    agentMobile?: string | null,
    agentPan?: string | null,
    agentCode?: string | null,
  ) {
    if (agentCode) return fixtureCodes[item.agentMobile] === agentCode.trim();
    if (agentPan) return fixturePans[item.agentMobile] === agentPan.trim().toUpperCase();
    if (!agentMobile) return true;
    const trimmed = agentMobile.trim();
    return (
      item.agentMobile === trimmed ||
      fixturePans[item.agentMobile] === trimmed.toUpperCase() ||
      fixtureCodes[item.agentMobile] === trimmed
    );
  }

  function report({
    from,
    until,
    status,
    officerId,
    agentMobile,
    agentPan,
    agentCode,
  }: ReportFilters) {
    return cases
      .filter((item) => {
        const at = Date.parse(item.submittedAt);
        return (
          canRead(item) &&
          at >= Date.parse(from) &&
          at < Date.parse(until) &&
          (!status || item.status === status) &&
          (!isManager() || !officerId || item.officer?.id === officerId) &&
          matchesIdentifier(item, agentMobile, agentPan, agentCode)
        );
      })
      .map(summary);
  }

  return {
    reset(profile?: GetAdminAuthV1MeApiResponse) {
      staff = profile;
      cases = fixtureCases();
    },
    handlers: [
      http.get(endpoint("/admin/auth/v1/me"), () => (staff ? HttpResponse.json(staff) : deny())),
      http.post<
        never,
        PostAdminAuthV1LoginApiArg["body"],
        PostAdminAuthV1LoginApiResponse | Problem
      >(endpoint("/admin/auth/v1/login"), async ({ request }) => {
        const { email, password } = await request.json();
        const profile = [officer, manager].find((person) => person.email === email);
        if (!profile || password !== "kyc-demo") return fail(401, "INVALID_CREDENTIALS");
        staff = profile;
        return HttpResponse.json(staff);
      }),
      http.post<
        never,
        PostAdminAuthV1PasswordChangeApiArg["body"],
        PostAdminAuthV1PasswordChangeApiResponse | Problem
      >(endpoint("/admin/auth/v1/password/change"), () => {
        if (!staff) return deny();
        staff = { ...staff, mustChange: false };
        return HttpResponse.json(staff);
      }),
      http.post<never, never, PostAdminAuthV1LogoutApiResponse | Problem>(
        endpoint("/admin/auth/v1/logout"),
        () => {
          if (!staff) return deny();
          staff = undefined;
          return HttpResponse.json<PostAdminAuthV1LogoutApiResponse>({ ok: true });
        },
      ),
      http.get(path("/queue"), ({ request }) => {
        if (!isOfficer()) return deny();
        const params = new URL(request.url).searchParams;
        const reference = params.get("reference");
        const agentMobile = params.get("agentMobile");
        const agentPan = params.get("agentPan");
        const agentCode = params.get("agentCode");
        const actionable = params.get("actionable") !== "false";
        const sort = params.get("sort") ?? "submitted_desc";
        const direction = sort.endsWith("_asc") ? 1 : -1;
        const items = cases
          .filter(
            (item) =>
              canRead(item) &&
              (!actionable || isOpen(item.status)) &&
              (!reference || item.reviewId.startsWith(reference)) &&
              matchesIdentifier(item, agentMobile, agentPan, agentCode),
          )
          .sort(
            (left, right) =>
              direction *
              ((sort.startsWith("status_") ? left.status.localeCompare(right.status) : 0) ||
                left.submittedAt.localeCompare(right.submittedAt) ||
                left.reviewId.localeCompare(right.reviewId)),
          )
          .map(summary);
        const result = page(
          items,
          params.get("cursor") ?? undefined,
          Number(params.get("limit") ?? "25"),
        );
        const matchedElsewhere =
          !items.length &&
          reference &&
          !agentMobile &&
          !agentPan &&
          !agentCode &&
          cases.some(
            (item) => item.reviewId === reference && item.officer && item.officer.id !== staff?.id,
          );
        return HttpResponse.json({
          ...result,
          ...(matchedElsewhere ? { assignedElsewhere: true } : {}),
        });
      }),
      http.get(path("/open"), ({ request }) => {
        if (!isManager()) return deny();
        const params = new URL(request.url).searchParams;
        const officerId = params.get("officerId");
        const unassigned = params.get("unassigned") === "true";
        const sort = params.get("sort") ?? "submitted_desc";
        const direction = sort.endsWith("_asc") ? 1 : -1;
        return HttpResponse.json(
          page(
            cases
              .filter(
                (item) =>
                  isOpen(item.status) &&
                  (unassigned ? !item.officer : !officerId || item.officer?.id === officerId),
              )
              .sort(
                (left, right) =>
                  direction *
                  ((sort.startsWith("status_") ? left.status.localeCompare(right.status) : 0) ||
                    left.submittedAt.localeCompare(right.submittedAt) ||
                    left.reviewId.localeCompare(right.reviewId)),
              )
              .map(summary),
            params.get("cursor") ?? undefined,
            Number(params.get("limit") ?? "25"),
          ),
        );
      }),
      http.get<never, never, GetKycCasesV1QueueCountsApiResponse | Problem>(
        path("/queue/counts"),
        () =>
          isOfficer()
            ? HttpResponse.json<GetKycCasesV1QueueCountsApiResponse>({
                counts: counts(cases.filter(canRead)),
                syncPending: false,
              })
            : deny(),
      ),
      http.get(path("/reasons"), () =>
        isOfficer() || isManager() ? HttpResponse.json(reasons) : deny(),
      ),
      http.get<ReviewParams>(path("/reviews/:reviewId"), ({ params }) => {
        if (!isManager() && !isOfficer()) return deny();
        const item = find(params.reviewId);
        return item && canRead(item) ? HttpResponse.json(item) : noReview();
      }),
      http.get<DocumentParams>(path("/reviews/:reviewId/documents/:documentId"), ({ params }) => {
        if (!isManager() && !isOfficer()) return deny();
        const item = find(params.reviewId);
        const file =
          item &&
          canRead(item) &&
          item.documents.find(({ documentId }) => documentId === params.documentId);
        if (!file) return noReview();
        return new HttpResponse(file.contentType === "application/pdf" ? mockPdf() : mockImage(), {
          headers: { "Content-Type": file.contentType },
        });
      }),
      http.put<
        DocumentParams,
        PutKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdTypeApiArg["body"],
        PutKycCasesV1ReviewsByReviewIdDocumentsAndDocumentIdTypeApiResponse | Problem
      >(path("/reviews/:reviewId/documents/:documentId/type"), async ({ params, request }) => {
        if (!(isManager() || isOfficer()) || !granted("kyc_document_verification")) return deny();
        const item = find(params.reviewId);
        const file = item?.documents.find(({ documentId }) => documentId === params.documentId);
        if (!item || !canRead(item) || !file) return noReview();
        const { type, expectedVersion } = await request.json();
        if (!isOpen(item.status) || item.version !== expectedVersion)
          return fail(409, "CASE_CHANGED");
        file.type = type;
        return HttpResponse.json({ version: ++item.version, document: file });
      }),
      http.post<
        ReviewParams,
        PostKycCasesV1ReviewsByReviewIdDecisionApiArg["body"],
        PostKycCasesV1ReviewsByReviewIdDecisionApiResponse | Problem
      >(path("/reviews/:reviewId/decision"), async ({ params, request }) => {
        if (!isOfficer()) return deny();
        const item = find(params.reviewId);
        if (!item || !canRead(item)) return noReview();
        const input = await request.json();
        if (input.expectedVersion !== item.version || item.status !== "ASSIGNED")
          return fail(409, "CASE_CHANGED");
        if (
          !input.remark.trim() ||
          input.documents.length !== item.documentCount ||
          item.documents.some(
            (file) => !input.documents.some(({ documentId }) => documentId === file.documentId),
          ) ||
          (input.outcome === "approved" &&
            (input.reasonCode || input.documents.some((doc) => doc.outcome === "rejected")))
        )
          return fail(422, "INVALID_DECISION");
        for (const file of item.documents) {
          const doc = input.documents.find(({ documentId }) => documentId === file.documentId)!;
          file.status = doc.outcome;
          file.reasonCode = doc.outcome === "rejected" ? doc.reasonCode : null;
          const reason = reasons.items.find(({ code }) => code === file.reasonCode);
          file.reasonLabel = reason ? { en: reason.labelEn, hi: reason.labelHi } : null;
          file.remark = doc.outcome === "rejected" ? (doc.remark ?? null) : null;
        }
        item.version += 1;
        item.status = input.outcome === "approved" ? "APPROVED" : "REJECTED";
        item.decidedAt = new Date().toISOString();
        item.decisionHistory = [
          {
            decidedAt: item.decidedAt,
            actorRef: staff!.id,
            version: item.version,
            outcome: input.outcome,
            reasonCode: input.reasonCode ?? null,
            remark: input.remark,
            documents: input.documents,
          },
        ];
        const {
          agentId,
          agentMobile,
          agentName,
          decidedAt,
          documentCount,
          reviewId,
          status,
          submittedAt,
          version,
        } = item;
        return HttpResponse.json({
          agentId,
          agentMobile,
          agentName,
          decidedAt,
          documentCount,
          reviewId,
          status,
          submittedAt,
          version,
        });
      }),
      http.post<
        ReviewParams,
        PostKycCasesV1ReviewsByReviewIdReassignApiArg["body"],
        PostKycCasesV1ReviewsByReviewIdReassignApiResponse | Problem
      >(path("/reviews/:reviewId/reassign"), async ({ params, request }) => {
        if (!isManager()) return deny();
        const item = find(params.reviewId);
        if (!item) return noReview();
        if (!isOpen(item.status)) return fail(409, "CASE_CHANGED");
        const { officerId, reason } = await request.json();
        const next = officers.find(({ id }) => id === officerId);
        if (!next || item.officer?.id === officerId || !reason.trim())
          return fail(422, "INVALID_ASSIGNMENT");
        const assignment = {
          previousOfficerId: item.officer?.id ?? null,
          officerId,
          actorId: staff!.id,
          reason,
          at: new Date().toISOString(),
        };
        item.assignments.push(assignment);
        item.officer = next;
        item.status = "ASSIGNED";
        return HttpResponse.json({ officer: next, assignment });
      }),
      http.get<never, never, GetKycCasesV1DashboardApiResponse | Problem>(
        path("/dashboard"),
        ({ request }) => {
          if (!isManager()) return deny();
          const params = new URL(request.url).searchParams;
          const offset = params.get("dateBasis") === "IST" ? 330 * 60_000 : 0;
          const from = Date.parse(params.get("submittedFrom") ?? "") - offset;
          const end = Date.parse(params.get("submittedTo") ?? "") + 86_400_000 - offset;
          const rows = cases.filter(
            ({ submittedAt }) => Date.parse(submittedAt) >= from && Date.parse(submittedAt) < end,
          );
          return HttpResponse.json<GetKycCasesV1DashboardApiResponse>({
            counts: counts(rows),
            officers: officers.map((person) => ({
              ...person,
              counts: counts(rows.filter((item) => item.officer?.id === person.id)),
            })),
            syncPending: false,
          });
        },
      ),
      http.get(path("/officers"), () => (isManager() ? HttpResponse.json(officers) : deny())),
      http.post<
        never,
        PostKycCasesV1ReportsApiArg["body"],
        PostKycCasesV1ReportsApiResponse | Problem
      >(path("/reports"), async ({ request }) => {
        if (!isManager() && !isOfficer()) return deny();
        const input = await request.json();
        return HttpResponse.json(page(report(input), input.cursor, input.limit));
      }),
      http.post<never, ReportFilters>(path("/reports/export"), async ({ request }) => {
        if (!isManager()) return deny();
        const header = [
          "review_ref",
          "agent_mobile",
          "status",
          "officer",
          "submitted",
          "decided",
          "reason_codes",
        ];
        const rows = report(await request.json()).map((item) => [
          item.reviewId,
          item.agentMobile,
          item.status,
          item.officer?.name,
          item.submittedAt,
          item.decidedAt,
          item.reasonCodes.join("|"),
        ]);
        const csv = [header, ...rows]
          .map((row) =>
            row.map((field) => '"' + (field ?? "").replaceAll('"', '""') + '"').join(","),
          )
          .join("\r\n");
        return new HttpResponse(csv + "\r\n", {
          headers: {
            "Content-Type": "text/csv; charset=utf-8",
            "Content-Disposition": 'attachment; filename="kyc-reviews.csv"',
          },
        });
      }),
      http.post<
        never,
        PostKycCasesV1CrmAgentsApiArg["body"],
        PostKycCasesV1CrmAgentsApiResponse | Problem
      >(path("/crm/agents"), async ({ request }) => {
        if (!granted("kyc_crm_agent")) return deny();
        const { agentMobile, agentPan, agentCode } = await request.json();
        const item = cases.find((review) =>
          matchesIdentifier(review, agentMobile, agentPan, agentCode),
        );
        return item
          ? HttpResponse.json({
              id: item.agentId,
              agentCode: fixtureCodes[item.agentMobile] ?? "10000099",
              mobile: item.agentMobile,
              name: item.agentName,
              role: "retailer",
              status: "active",
              business: null,
            })
          : fail(404, "NOT_FOUND");
      }),
      http.post<
        never,
        PostKycCasesV1ProfileLookupApiArg["body"],
        PostKycCasesV1ProfileLookupApiResponse | Problem
      >(path("/profile/lookup"), async ({ request }) => {
        if (!granted("kyc_profile_edit")) return deny();
        const { agentMobile, agentPan, agentCode } = await request.json();
        const item = cases.find((review) =>
          matchesIdentifier(review, agentMobile, agentPan, agentCode),
        );
        if (!item) return noReview();
        return HttpResponse.json({
          reviewId: item.reviewId,
          version: item.version,
          agentMobile: item.agentMobile,
          agentName: item.agentName,
          status: isOpen(item.status)
            ? "pending"
            : item.status === "APPROVED"
              ? "approved"
              : "rejected",
          fields: {
            name: item.agentName,
            email: "",
            dob: "1990-01-01",
            shopName: "Sample Shop",
            shopAddress: "Old shop address",
            poaAddress: "",
          },
          documents: item.documents,
          reasons: reasons.items,
        });
      }),
      http.get<DocumentParams>(
        path("/profile/reviews/:reviewId/documents/:documentId"),
        ({ params }) => {
          if (!granted("kyc_profile_edit")) return deny();
          const file = find(params.reviewId)?.documents.find(
            ({ documentId }) => documentId === params.documentId,
          );
          if (!file) return noReview();
          return new HttpResponse(
            file.contentType === "application/pdf" ? mockPdf() : mockImage(),
            {
              headers: { "Content-Type": file.contentType },
            },
          );
        },
      ),
      http.patch<
        never,
        PatchKycCasesV1ProfileApiArg["body"],
        PatchKycCasesV1ProfileApiResponse | Problem
      >(path("/profile"), async ({ request }) => {
        if (!granted("kyc_profile_edit")) return deny();
        const body = await request.json();
        const source = find(body.reviewId);
        if (!source || source.agentMobile !== body.agentMobile) return noReview();
        const reviewId = `kr_${body.clientRef}`;
        const previous = find(reviewId);
        if (
          !previous &&
          cases.some((item) => item.agentMobile === body.agentMobile && isOpen(item.status))
        )
          return fail(409, "KYC_REVIEW_OPEN");
        if (!previous && source.version !== body.expectedVersion)
          return fail(409, "KYC_REVIEW_VERSION_MISMATCH");
        const pending: CaseDetail = previous ?? {
          ...source,
          reviewId,
          version: 1,
          status: "PENDING",
          officer: null,
          assignments: [],
          decidedAt: null,
          decisionHistory: [],
          submittedAt: new Date().toISOString(),
          documents: source.documents.map((doc) => ({
            ...doc,
            status: "pending",
            reasonCode: null,
          })),
          correction: {
            sourceReviewId: source.reviewId,
            actorRef: staff!.id,
            reasonCode: body.reasonCode,
            reason: body.reason,
          },
        };
        if (!previous) cases.unshift(pending);
        const { agentId, agentMobile, agentName, version, submittedAt, documentCount } = pending;
        return HttpResponse.json({
          reviewId,
          agentId,
          agentMobile,
          agentName,
          version,
          submittedAt,
          documentCount,
          status: "pending",
          decidedAt: null,
        });
      }),
      http.post<
        never,
        PostKycCasesV1ProfileQuickUploadApiArg["body"],
        PostKycCasesV1ProfileQuickUploadApiResponse | Problem
      >(path("/profile/quick-upload"), async ({ request }) => {
        if (!granted("kyc_profile_edit")) return deny();
        const body = await request.json();
        const source = cases.find((item) => item.agentMobile === body.agentMobile);
        if (!source) return fail(404, "NOT_FOUND");
        if (isOpen(source.status)) return fail(409, "KYC_REVIEW_OPEN");
        const doc = source.documents.find((item) => item.type === body.imageType);
        if (!doc) return fail(422, "VALIDATION_ERROR");
        const created: CaseDetail = {
          ...source,
          reviewId: `case-${cases.length + 1}`,
          status: "PENDING",
          version: 1,
          submittedAt: new Date().toISOString(),
          decidedAt: null,
          officer: null,
          decisionHistory: [],
        };
        cases.unshift(created);
        return HttpResponse.json({
          ...summary(created),
          status: "pending",
          replacedDocumentId: doc.documentId,
          imageType: body.imageType,
        });
      }),
      http.get(`${origin}/kyc/i18n/v1/locales`, () => HttpResponse.json([])),
      http.get(`${origin}/kyc/i18n/v1/packs/:locale`, () =>
        HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }),
      ),
    ],
  };
}
