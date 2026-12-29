import { fireEvent, render, screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { App } from "../src/App";
import { kycPath, type CaseDetail, type Reason } from "../src/api";
import { fixtureCases, officer, reasons } from "../src/mocks/fixtures";
import { createMocks } from "../src/mocks/handlers";
import { correctionPath } from "../src/review-changes";

const origin = "https://kyc-api.example.test";
const mocks = createMocks(origin);
const server = setupServer(...mocks.handlers);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => {
  mocks.reset(officer);
  sessionStorage.setItem(`rd-kyc-viewed:${officer.id}:case-k9q3m`, '["doc-j7r5c","doc-p8s2z"]');
});
afterEach(() => {
  server.resetHandlers();
  sessionStorage.clear();
});
afterAll(() => server.close());

function open(id = "case-k9q3m") {
  return render(
    <MemoryRouter
      initialEntries={[`/officer/cases/${id}`]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <App adminApiUrl={origin} />
    </MemoryRouter>,
  );
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
function select(field: string, option: string) {
  fireEvent.mouseDown(screen.getByRole("button", { name: new RegExp(`^${field}`) }));
  fireEvent.click(screen.getByRole("option", { name: option }));
}
const finalRemark = (value: string) =>
  fireEvent.change(screen.getByRole("textbox", { name: "Final remark" }), { target: { value } });
const optionNames = (field: string) => {
  fireEvent.mouseDown(screen.getByRole("button", { name: new RegExp(`^${field}`) }));
  const names = screen.getAllByRole("option").map((option) => option.textContent);
  fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
  return names;
};

const reason = (code: string, labelEn: string, extra: Partial<Reason> = {}): Reason => ({
  ...reasons.items[0]!,
  code,
  label: labelEn,
  labelEn,
  ...extra,
});

function serveReasons(items: () => Reason[]) {
  server.use(http.get(origin + kycPath + "/reasons", () => HttpResponse.json({ items: items() })));
}

function captureDecision() {
  const sent: Record<string, unknown>[] = [];
  server.use(
    http.post(origin + kycPath + "/reviews/:id/decision", async ({ request }) => {
      sent.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json({ ...fixtureCases()[0], status: "REJECTED", version: 2 });
    }),
  );
  return sent;
}

function refuseDecision(fieldErrors?: Record<string, string>) {
  server.use(
    http.post(origin + kycPath + "/reviews/:id/decision", () =>
      HttpResponse.json({ code: "VALIDATION_ERROR", fieldErrors }, { status: 422 }),
    ),
  );
}

async function rejectPhoto(note: string) {
  await screen.findByRole("heading", { name: "Case review" });
  click("Reject Business photo");
  select("Business photo rejection reason", "Document is unreadable");
  fireEvent.change(screen.getByTestId("kyc-doc-remark"), { target: { value: note } });
  click("Approve Bank proof");
  finalRemark("Checked both documents.");
  select("Case rejection reason", "Submitted information does not match");
}

it("names fields the way the applicant's form does", () => {
  expect(correctionPath("personal.marital_status")).toBe("personal.maritalStatus");
  expect(correctionPath("address.line1")).toBe("address.line1");
  expect(correctionPath("pan.number")).toBe("pan.pan");
  expect(correctionPath("aadhaar.number")).toBe("aadhaar.aadhaar");
});

describe("rejecting a case", () => {
  it("sends the reason and the remark with the rejected document", async () => {
    const sent = captureDecision();
    open();
    await rejectPhoto("  The photo is blurred.  ");
    expect(screen.getByText(/The applicant will read this/)).toBeInTheDocument();
    expect(screen.getByTestId("kyc-doc-remark")).toHaveAttribute("maxlength", "300");
    click("Reject case");
    click("Confirm decision");
    // Wait for the result dialog, or it opens over the next test.
    await screen.findByTestId("kyc-outcome");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      outcome: "rejected",
      documents: [
        {
          documentId: "doc-j7r5c",
          outcome: "rejected",
          reasonCode: "DOCUMENT_UNREADABLE",
          remark: "The photo is blurred.",
        },
        { documentId: "doc-p8s2z", outcome: "approved" },
      ],
    });
  }, 30_000);

  it("puts the server's remark error on that document and keeps the form", async () => {
    refuseDecision({ "documents[0].remark": "FIELD_INVALID" });
    open();
    await rejectPhoto("PAN ABCDE1234F is unclear");
    click("Reject case");
    click("Confirm decision");
    expect(await screen.findByText(/Remove any Aadhaar or PAN number/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("kyc-doc-remark")).toHaveValue("PAN ABCDE1234F is unclear");
    expect(screen.getByTestId("kyc-doc-remark")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("textbox", { name: "Final remark" })).toHaveValue(
      "Checked both documents.",
    );
  }, 30_000);

  it("is blocked until a document is rejected or a captured field is chosen", async () => {
    const sent = captureDecision();
    open();
    await screen.findByRole("heading", { name: "Case review" });
    click("Approve Business photo");
    click("Approve Bank proof");
    finalRemark("Address does not match.");
    select("Case rejection reason", "Submitted information does not match");
    const reject = screen.getByRole("button", { name: "Reject case" });
    expect(reject).toBeDisabled();
    expect(screen.getByTestId("kyc-case-reject-target-hint")).toHaveTextContent(
      "reject at least one document or choose a field",
    );
    // Only captured sections the applicant can correct are offered.
    expect(optionNames("Section to correct")).toEqual([
      "No specific section",
      "Personal details",
      "Business details",
      "Declarations",
      "Address",
    ]);
    select("Section to correct", "Address");
    expect(reject).toBeDisabled();
    select("Field to correct", "Pincode");
    expect(reject).toBeEnabled();
    // Sent in camelCase, the way the applicant's form names it.
    select("Section to correct", "Declarations");
    select("Field to correct", "politicallyExposed");
    click("Reject case");
    click("Confirm decision");
    await screen.findByTestId("kyc-outcome");
    expect(sent[0]).toMatchObject({ field: "declarations.politicallyExposed" });
  }, 30_000);

  it("offers active reasons by scope and recovers when the picked one was retired", async () => {
    let items = [
      reason("DOC_ONLY", "Document only", { scope: "document" }),
      reason("CASE_ONLY", "Case only", { scope: "case" }),
      reason("ANY", "Either"),
      reason("OLD", "Retired one", { status: "retired" }),
    ];
    serveReasons(() => items);
    open();
    await screen.findByRole("heading", { name: "Case review" });
    click("Reject Business photo");
    expect(optionNames("Business photo rejection reason")).toEqual([
      "Select a reason",
      "Document only",
      "Either",
    ]);
    expect(optionNames("Case rejection reason")).toEqual([
      "Select a reason",
      "Case only",
      "Either",
    ]);
    select("Business photo rejection reason", "Document only");
    fireEvent.change(screen.getByTestId("kyc-doc-remark"), { target: { value: "Blurred." } });
    click("Approve Bank proof");
    finalRemark("Kept text");
    select("Case rejection reason", "Case only");

    refuseDecision();
    items = items.filter((item) => item.code !== "DOC_ONLY");
    click("Reject case");
    click("Confirm decision");
    expect(await screen.findByTestId("kyc-case-reason-retired")).toHaveTextContent(
      "no longer offered",
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("kyc-doc-remark")).toHaveValue("Blurred.");
    expect(screen.getByRole("textbox", { name: "Final remark" })).toHaveValue("Kept text");
    expect(screen.getByTestId("kyc-case-reject-reason")).toHaveTextContent("Case only");
    expect(screen.getByRole("button", { name: "Reject case" })).toBeDisabled();
    expect(optionNames("Business photo rejection reason")).not.toContain("Document only");
  }, 30_000);
});

describe("closed case", () => {
  it("shows the saved label of a retired reason, the code without one, and saved remarks", async () => {
    const item = fixtureCases()[3]!;
    item.officer = { id: officer.id, name: officer.name };
    item.documents[0]!.reasonLabel = { en: "Old retired label", hi: "पुराना कारण" };
    item.documents[0]!.remark = "Upload a clearer photo.";
    item.decisionHistory[0]!.reasonCode = "OLD_CODE";
    item.decisionHistory[0]!.reasonLabel = null;
    server.use(http.get(origin + kycPath + "/reviews/case-r6m4x", () => HttpResponse.json(item)));
    serveReasons(() => []);
    open("case-r6m4x");
    expect(await screen.findByText("Old retired label")).toBeInTheDocument();
    expect(screen.getByText("OLD_CODE")).toBeInTheDocument();
    expect(screen.getByTestId("kyc-doc-saved-remark")).toHaveTextContent("Upload a clearer photo.");
  });
});

/** A resubmission of `case-src00001`: photo sent back unchanged, bank proof unchanged. */
function resubmission() {
  const detail = fixtureCases()[0]!;
  detail.changes = {
    sourceReviewId: "case-src00001",
    documents: [
      { documentId: "doc-j7r5c", type: "business_photo", change: "unchanged" },
      { documentId: "doc-p8s2z", type: "bank_proof", change: "unchanged" },
    ],
    removedDocumentTypes: ["shop_photo"],
    fields: ["address.line1", "address.line2"],
  };
  const source: CaseDetail = fixtureCases()[3]!;
  source.reviewId = "case-src00001";
  source.decisionHistory[0]!.field = "address.pincode";
  return { detail, source };
}

function serveResubmission(detail: CaseDetail, source?: CaseDetail) {
  server.use(
    http.get(origin + kycPath + "/reviews/case-k9q3m", () => HttpResponse.json(detail)),
    http.get(origin + kycPath + "/reviews/case-src00001", () =>
      source
        ? HttpResponse.json(source)
        : HttpResponse.json({ code: "KYC_REVIEW_NOT_FOUND" }, { status: 404 }),
    ),
  );
}

describe("employee assistance", () => {
  it.each([0, 1, 2, 3])("shows the assistance supplied for fixture %i", async (index) => {
    const item = fixtureCases()[index]!;
    serveResubmission({ ...item, reviewId: "case-k9q3m" });
    open();
    await screen.findByTestId("case-review-split");
    const block = screen.queryByTestId("kyc-case-assisted-by");
    if (index === 3) {
      expect(block).toBeNull();
      return;
    }
    if (index === 2) {
      expect(block?.textContent).toBe("The employee’s details are unavailable.");
      return;
    }
    expect(block).toHaveTextContent("Onboarded with an employee");
    expect(block).toHaveTextContent("Asha Rao (EMP101)");
    expect(block).toHaveTextContent("2 Jan 2026, 1:30 am IST");
    expect(block?.querySelector("a, button, input")).toBeNull();
    if (index === 0) {
      expect(block).toHaveTextContent("Current status: Active");
      expect(block).toHaveTextContent("Manager: Dev Shah");
      expect(block).not.toHaveTextContent("Helped in earlier rounds");
    } else {
      expect(block).toHaveTextContent("Current status: Inactive");
      expect(block).toHaveTextContent("Manager: —");
      expect(block).toHaveTextContent("Helped in earlier rounds: Ravi Das (EMP102)");
    }
  });
});

describe("resubmitted case", () => {
  it("marks changed items, flags rejected ones sent back and keeps approved ones locked", async () => {
    const { detail, source } = resubmission();
    serveResubmission(detail, source);
    const sent = captureDecision();
    open();
    // 2 fields and 1 removed type, out of 2 documents, 12 captured and 1 removed field, 1 removed type.
    expect(await screen.findByTestId("kyc-case-changes")).toHaveTextContent(
      "3 of 16 items changed since the last review.",
    );
    expect(screen.getByTestId("kyc-case-changes-removed-documents")).toHaveTextContent(
      "Shop photo",
    );
    expect(screen.getByTestId("kyc-case-changes-removed-fields")).toHaveTextContent(
      "Address: Line 2",
    );
    expect(screen.getByTestId("kyc-case-field-address-line1")).toHaveTextContent("Changed");
    expect(screen.getByTestId("kyc-case-field-address-pincode")).toHaveTextContent(
      "Rejected last time, not changed",
    );
    expect(screen.getByTestId("kyc-case-field-address-state")).toHaveTextContent("Unchanged");

    const photo = screen.getByTestId("kyc-doc-doc-j7r5c");
    expect(photo).toHaveTextContent("Rejected last time, not changed");
    expect(within(photo).getByRole("button", { name: "Approve Business photo" })).toBeEnabled();

    const bank = screen.getByTestId("kyc-doc-doc-p8s2z");
    expect(bank).toHaveTextContent("Approved in the last review");
    expect(within(bank).queryByRole("button", { name: "Reject Bank proof" })).toBeNull();

    click("Approve Business photo");
    finalRemark("Verified.");
    click("Approve case");
    expect(screen.getByTestId("kyc-case-confirm-carried-over")).toHaveTextContent("Bank proof");
    click("Confirm decision");
    // Wait for the result dialog, or it opens over the next test.
    await screen.findByTestId("kyc-outcome");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      outcome: "approved",
      documents: [
        { documentId: "doc-j7r5c", outcome: "approved" },
        { documentId: "doc-p8s2z", outcome: "approved" },
      ],
    });
  }, 30_000);

  it("uses the decisions sent with the changes and never opens the source review", async () => {
    const { detail } = resubmission();
    detail.changes!.previousField = "address.pincode";
    detail.changes!.documents[0]!.previousDecision = {
      outcome: "rejected",
      reasonCode: "DOCUMENT_UNREADABLE",
    };
    detail.changes!.documents[1]!.previousDecision = { outcome: "approved" };
    let opened = false;
    serveResubmission(detail);
    server.use(
      http.get(origin + kycPath + "/reviews/case-src00001", () => {
        opened = true;
        return HttpResponse.json({ code: "KYC_REVIEW_NOT_FOUND" }, { status: 404 });
      }),
    );
    open();
    expect(await screen.findByTestId("kyc-doc-doc-j7r5c")).toHaveTextContent(
      "Rejected last time, not changed",
    );
    expect(screen.getByTestId("kyc-doc-doc-p8s2z")).toHaveTextContent(
      "Approved in the last review",
    );
    expect(screen.getByTestId("kyc-case-field-address-pincode")).toHaveTextContent(
      "Rejected last time, not changed",
    );
    expect(screen.queryByTestId("kyc-case-changes-no-source")).toBeNull();
    expect(opened).toBe(false);
  });

  it("unlocks a kept document for a fresh decision", async () => {
    const { detail, source } = resubmission();
    serveResubmission(detail, source);
    open();
    await screen.findByTestId("kyc-case-changes");
    click("Review again: Bank proof");
    expect(screen.getByRole("button", { name: "Approve Bank proof" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: "Reject Bank proof" })).toBeInTheDocument();
  });

  it("approves after checking only the replacement document", async () => {
    const { detail } = resubmission();
    detail.changes!.documents[0]!.change = "replaced";
    detail.changes!.documents[0]!.previousDecision = {
      outcome: "rejected",
      reasonCode: "DOCUMENT_UNREADABLE",
    };
    detail.changes!.documents[1]!.previousDecision = { outcome: "approved" };
    serveResubmission(detail);
    const sent = captureDecision();
    open();
    expect(await screen.findByTestId("kyc-doc-doc-j7r5c")).toHaveTextContent("Replaced");
    const kept = screen.getByTestId("kyc-doc-doc-p8s2z");
    expect(kept).toHaveTextContent("Approved in the last review");
    expect(within(kept).queryByRole("button", { name: "Approve Bank proof" })).toBeNull();
    expect(screen.getByTestId("kyc-case-field-address-line1")).toHaveTextContent("Changed");
    expect(screen.getByTestId("kyc-case-field-address-state")).toHaveTextContent("Unchanged");
    finalRemark("Verified.");
    expect(screen.getByTestId("kyc-case-approve")).toBeDisabled();
    click("Approve Business photo");
    click("Approve case");
    click("Confirm decision");
    expect(await screen.findByTestId("kyc-outcome")).toHaveTextContent("Case approved");
    expect(sent).toMatchObject([
      {
        outcome: "approved",
        documents: [
          { documentId: "doc-j7r5c", outcome: "approved" },
          { documentId: "doc-p8s2z", outcome: "approved" },
        ],
      },
    ]);
  }, 30_000);

  it("never prefills a replaced document", async () => {
    const { detail, source } = resubmission();
    detail.changes!.documents[1]!.change = "replaced";
    serveResubmission(detail, source);
    open();
    await screen.findByTestId("kyc-case-changes");
    expect(screen.getByTestId("kyc-doc-doc-p8s2z")).toHaveTextContent("Replaced");
    expect(screen.queryByTestId("kyc-doc-review-again")).toBeNull();
  });

  it("guesses nothing when the source review is not available", async () => {
    const { detail } = resubmission();
    serveResubmission(detail);
    open();
    expect(await screen.findByTestId("kyc-case-changes-no-source")).toBeInTheDocument();
    expect(screen.queryByTestId("kyc-doc-review-again")).toBeNull();
    expect(screen.getByRole("button", { name: "Approve Bank proof" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("looks as before without a changes block", async () => {
    open();
    await screen.findByRole("heading", { name: "Case review" });
    expect(screen.queryByTestId("kyc-case-changes")).toBeNull();
    expect(screen.queryByTestId("kyc-doc-change")).toBeNull();
    expect(screen.queryByText("Unchanged")).toBeNull();
  });
});
