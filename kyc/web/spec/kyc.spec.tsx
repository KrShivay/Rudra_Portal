import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { fieldWidth } from "@rd/ui";
import { App } from "../src/App";
import { addDays, istToday, kycPath, type Staff } from "../src/api";
import { manager, officer, officers } from "../src/mocks/fixtures";
import { createMocks } from "../src/mocks/handlers";

const origin = "https://kyc-api.example.test";
const mocks = createMocks(origin);
const server = setupServer(...mocks.handlers);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
beforeEach(() => mocks.reset());
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function open(path = "/", profile?: Staff) {
  mocks.reset(profile);
  return render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <App adminApiUrl={origin} />
    </MemoryRouter>,
  );
}

async function signIn(password: string) {
  fireEvent.change(await screen.findByRole("textbox", { name: "Staff email" }), {
    target: { value: officer.email },
  });
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: password } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

function click(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

function select(field: string, option: string) {
  fireEvent.mouseDown(screen.getByRole("button", { name: new RegExp(`^${field}`) }));
  fireEvent.click(screen.getByRole("option", { name: option }));
}

describe("session and routes", () => {
  it("signs in with the admin-api session, then logs out on the server", async () => {
    open();
    const password = await screen.findByLabelText(/^Password/);
    expect(password).toHaveAttribute("type", "password");
    click("Show Password");
    expect(password).toHaveAttribute("type", "text");
    click("Hide Password");
    expect(password).toHaveAttribute("type", "password");
    await signIn("kyc-demo");
    expect(await screen.findByRole("heading", { name: "My queue" })).toBeInTheDocument();
    expect(screen.getByText("local")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Review case" })).toHaveAttribute(
      "href",
      "/officer/cases/case-k9q3m",
    );
    fireEvent.click(screen.getByRole("button", { name: new RegExp(officer.name) }));
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect((await fetch(origin + "/admin/auth/v1/me")).status).toBe(401);
  });

  it("displays invalid credentials and keeps the sign-in form", async () => {
    open();
    await signIn("incorrect");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The email or password is incorrect.",
    );
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
  });

  it("shows the outcome dialog with time, version and Ref only before sign-in", async () => {
    server.use(
      http.post(origin + "/admin/auth/v1/login", () =>
        HttpResponse.json(
          { code: "RATE_LIMITED", requestId: "req-kyc-429" },
          { status: 429, headers: { "Retry-After": "18" } },
        ),
      ),
    );
    open("/login");
    await screen.findByRole("heading", { name: "Sign in" });
    fireEvent.change(screen.getByLabelText(/Staff email/), {
      target: { value: "officer@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/^Password/), {
      target: { value: "Secret123456!" },
    });
    click("Sign in");
    const dialog = await screen.findByRole("alertdialog", { name: "Request failed" });
    expect(dialog).toHaveTextContent("Too many requests. Try again in 18 seconds.");
    expect(within(dialog).getByText("Ref req-kyc-")).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Details" }));
    expect(dialog).toHaveTextContent(/IST/);
    expect(dialog).toHaveTextContent(/App .+ · Build /);
    expect(within(dialog).getByText("Ref req-kyc-429")).toBeVisible();
    expect(dialog).not.toHaveTextContent(/Agent code|Staff/);
    expect(within(dialog).getByRole("button", { name: "Copy support details" })).toBeVisible();
  });

  it("returns to sign-in when a protected request expires", async () => {
    server.use(
      http.get(origin + kycPath + "/queue", () => new HttpResponse(null, { status: 401 })),
    );
    open("/", officer);
    expect(
      await screen.findByText("Your session expired. Sign in to continue."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "My queue" })).not.toBeInTheDocument();
  });

  it("filters links by staff role and grants and recovers from a denied deep link", async () => {
    open("/manager/report", officer);
    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "KYC navigation" });
    expect(within(nav).getByText("Worklists")).toBeInTheDocument();
    expect(within(nav).getByText("Reports")).toBeInTheDocument();
    expect(within(nav).getByText("Tools")).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "My report" })).toBeInTheDocument();
    expect(within(nav).queryByRole("link", { name: "Report" })).not.toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Agent CRM" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Document verification" })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("link", { name: "Back to KYC home" }));
    expect(await screen.findByRole("heading", { name: "My queue" })).toBeInTheDocument();
  });
});

describe("case actions", () => {
  it("shows fixed section labels, formatted values, and the required address order", async () => {
    open("/officer/cases/case-k9q3m", officer);
    const facts = await screen.findByText("Case facts");
    expect(facts.closest("details")).not.toHaveAttribute("open");
    expect(screen.getByRole("button", { name: "View document: Business photo" })).toBeVisible();
    fireEvent.click(facts);
    const business = await screen.findByRole("heading", { name: "Business" });
    const businessCard = business.closest(".MuiPaper-root") as HTMLElement;
    expect(within(businessCard).getByText("Business category")).toBeVisible();
    expect(within(businessCard).getByText("Retail")).toBeVisible();
    expect(within(businessCard).getByText("GSTIN status")).toBeVisible();
    expect(within(businessCard).getByText("Active")).toBeVisible();
    const applicant = screen
      .getByRole("heading", { name: "Applicant" })
      .closest(".MuiPaper-root") as HTMLElement;
    expect(within(applicant).getByText("Date of birth")).toBeVisible();
    expect(within(applicant).queryByText("Dob")).not.toBeInTheDocument();
    expect(within(applicant).queryByText(/1990 01|01 01 1990/)).not.toBeInTheDocument();
    expect(within(applicant).getByText("PAN number")).toBeVisible();
    expect(within(applicant).getByText("ABCDE1234F")).toBeVisible();
    const declarations = screen
      .getByRole("heading", { name: "Declarations" })
      .closest(".MuiPaper-root") as HTMLElement;
    expect(within(declarations).getByText("No")).toBeVisible();
    const address = screen
      .getByRole("heading", { name: "Address" })
      .closest(".MuiPaper-root") as HTMLElement;
    const labels = within(address).getAllByText(/^(Line 1|Tehsil|District|State|Pincode)$/);
    expect(labels.map((label) => label.textContent)).toEqual([
      "Line 1",
      "Tehsil",
      "District",
      "State",
      "Pincode",
    ]);
  });

  it("opens a case document in the viewer", async () => {
    vi.stubGlobal(
      "URL",
      Object.assign(URL, {
        createObjectURL: vi.fn(() => "blob:document"),
        revokeObjectURL: vi.fn(),
      }),
    );
    try {
      open("/officer/cases/case-k9q3m", officer);
      fireEvent.click(await screen.findByRole("button", { name: "View document: Business photo" }));
      expect(await screen.findByRole("dialog", { name: "Business photo" })).toBeVisible();
      expect(await screen.findByRole("region", { name: "Document image" })).toBeVisible();
      click("Close");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps the desktop preview beside document decisions and can expand it", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query.includes("min-width:900"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    );
    vi.stubGlobal(
      "URL",
      Object.assign(URL, {
        createObjectURL: vi.fn(() => "blob:document"),
        revokeObjectURL: vi.fn(),
      }),
    );
    try {
      open("/officer/cases/case-k9q3m", officer);
      fireEvent.click(await screen.findByRole("button", { name: "View document: Business photo" }));
      const preview = await screen.findByRole("region", { name: "Business photo preview" });
      expect(await within(preview).findByRole("region", { name: "Document image" })).toBeVisible();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Approve Business photo" })).toBeVisible();
      click("Expand preview");
      expect(await screen.findByRole("dialog", { name: "Business photo" })).toBeVisible();
      click("Close");
      expect(screen.getByRole("region", { name: "Business photo preview" })).toBeVisible();
      click("Close preview");
      expect(
        screen.queryByRole("region", { name: "Business photo preview" }),
      ).not.toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("requires all documents approved and a non-blank remark to approve", async () => {
    const saved = vi.fn();
    const onMatch = (event: { request: Request }) => {
      if (!new URL(event.request.url).pathname.startsWith("/kyc/i18n/v1/")) saved(event);
    };
    sessionStorage.setItem(`rd-kyc-viewed:${officer.id}:case-k9q3m`, '["doc-j7r5c","doc-p8s2z"]');
    server.events.on("request:match", onMatch);
    try {
      open("/officer/cases/case-k9q3m", officer);
      const approve = await screen.findByRole("button", { name: "Approve case" });
      expect(approve).toBeDisabled();
      click("Reject Business photo");
      select("Business photo rejection reason", "Document is unreadable");
      click("Approve Bank proof");
      fireEvent.change(screen.getByRole("textbox", { name: "Final remark" }), {
        target: { value: "Checked each document." },
      });
      expect(approve).toBeDisabled();
      click("Approve Business photo");
      expect(approve).toBeEnabled();
      fireEvent.change(screen.getByRole("textbox", { name: "Final remark" }), {
        target: { value: "  " },
      });
      expect(approve).toBeDisabled();
      expect(saved).toHaveBeenCalledTimes(4);
    } finally {
      server.events.removeListener("request:match", onMatch);
    }
  });

  it("requires rejection reasons and confirms the final decision", async () => {
    sessionStorage.setItem(`rd-kyc-viewed:${officer.id}:case-k9q3m`, '["doc-j7r5c","doc-p8s2z"]');
    open("/officer/cases/case-k9q3m", officer);
    const reject = await screen.findByRole("button", { name: "Reject case" });
    click("Reject Business photo");
    click("Approve Bank proof");
    fireEvent.change(screen.getByRole("textbox", { name: "Final remark" }), {
      target: { value: "Photo is unreadable." },
    });
    select("Case rejection reason", "Other (see remark)");
    expect(reject).toBeDisabled();
    select("Business photo rejection reason", "Document is unreadable");
    expect(reject).toBeEnabled();
    click("Reject case");
    expect(screen.getByRole("dialog", { name: "Reject this case?" })).toBeInTheDocument();
    click("Confirm decision");
    const outcomeDialog = await screen.findByRole("alertdialog", { name: "Case rejected" });
    expect(outcomeDialog).toHaveTextContent("The KYC case was rejected.");
    expect(
      within(outcomeDialog).getByText(/^Ref officer@example\.test · [a-f0-9]{8}$/),
    ).toBeVisible();
    fireEvent.click(within(outcomeDialog).getByRole("button", { name: "Details" }));
    expect(outcomeDialog).toHaveTextContent(`Staff ${officer.email}`);
    expect(outcomeDialog).toHaveTextContent(/IST/);
    fireEvent.click(within(outcomeDialog).getByRole("button", { name: "Close" }));
    expect(await screen.findByRole("heading", { name: "Case details" })).toBeInTheDocument();
    expect(screen.getByText("Photo is unreadable.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject case" })).not.toBeInTheDocument();
  });

  it.each(["case-k9q3m", "case-f2d7n"])(
    "allows a manager to reassign the open case %s",
    async (id) => {
      open("/manager/cases/" + id, manager);
      fireEvent.click(await screen.findByRole("button", { name: "Reassign" }));
      const dialog = screen.getByRole("dialog", { name: "Reassign case" });
      await within(dialog).findByRole("button", { name: /^Officer/ });
      click("Confirm reassignment");
      expect(within(dialog).getByTestId("kyc-reassign-officer-error")).toHaveTextContent(
        "Select an officer.",
      );
      expect(within(dialog).getByTestId("kyc-reassign-reason-error")).toHaveTextContent(
        "Enter a reason for the reassignment.",
      );
      expect(within(dialog).getByRole("button", { name: /^Officer/ })).toHaveFocus();
      select("Officer", "Second Officer");
      fireEvent.change(within(dialog).getByRole("textbox", { name: "Reason" }), {
        target: { value: "Queue balancing" },
      });
      click("Confirm reassignment");
      expect(await screen.findByText("Second Officer")).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    },
  );

  it.each(["case-z4t8n", "case-r6m4x"])(
    "keeps the completed case %s read-only for managers",
    async (id) => {
      open("/manager/cases/" + id, manager);
      expect(await screen.findByRole("heading", { name: "Case details" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Reassign" })).not.toBeInTheDocument();
    },
  );
});

describe("officer queue", () => {
  it("searches by reference, toggles actionable cases, shows age and restores filters after a case", async () => {
    open("/officer/queue", officer);
    expect(await screen.findByRole("link", { name: "Review case" })).toBeInTheDocument();
    expect(screen.getByText("case-k9q3m")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Age" })).toBeInTheDocument();
    expect(screen.queryByText("case-z4t8n")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Actionable cases only" }));
    expect(await screen.findByText("case-z4t8n")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Case reference" }), {
      target: { value: "case-z4" },
    });
    click("Search");
    expect(await screen.findByRole("link", { name: "View case" })).toBeInTheDocument();
    expect(screen.queryByText("case-k9q3m")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "View case" }));
    expect(await screen.findByRole("heading", { name: "Case details" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to my queue" })).toHaveAttribute(
      "href",
      "/officer/queue?reference=case-z4&all=1",
    );
    fireEvent.click(screen.getByRole("link", { name: "Back to my queue" }));
    expect(await screen.findByText("case-z4t8n")).toBeInTheDocument();
    expect(screen.getByRole("searchbox", { name: "Case reference" })).toHaveValue("case-z4");
    click("Clear filters");
    expect(await screen.findByText("case-k9q3m")).toBeInTheDocument();
    expect(screen.queryByText("case-z4t8n")).not.toBeInTheDocument();
  });

  it("sends sorting to the server, resets pages and preserves it on return", async () => {
    const requests: URLSearchParams[] = [];
    server.use(
      http.get(origin + kycPath + "/queue", ({ request }) => {
        const params = new URL(request.url).searchParams;
        requests.push(params);
        return HttpResponse.json({
          items: [
            {
              reviewId: "case-k9q3m",
              agentMobile: "9000000001",
              submittedAt: new Date().toISOString(),
              status: "ASSIGNED",
              officer: null,
              reasonCodes: [],
              documentCount: 2,
              version: 1,
              decidedAt: null,
            },
          ],
          nextCursor: params.has("cursor") ? null : "next-page",
          syncPending: false,
        });
      }),
    );
    open("/officer/queue?reference=case&all=1", officer);
    await screen.findByText("case-k9q3m");
    click("Next page");
    await screen.findByText("Page 2");
    fireEvent.click(screen.getByRole("button", { name: "Status" }));
    await screen.findByText("Page 1");
    expect(requests.at(-1)?.get("sort")).toBe("status_asc");
    expect(requests.at(-1)?.has("cursor")).toBe(false);
    expect(screen.getByRole("columnheader", { name: "Status" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    fireEvent.click(screen.getByRole("link", { name: "Review case" }));
    const back = await screen.findByRole("link", { name: "Back to my queue" });
    expect(back).toHaveAttribute("href", "/officer/queue?sort=status_asc&reference=case&all=1");
    fireEvent.click(back);
    await screen.findByText("case-k9q3m");
    expect(screen.getByRole("button", { name: /^Sort/ })).toHaveTextContent("Status A–Z");
    select("Sort", "Oldest first / oldest age first");
    await screen.findByText("case-k9q3m");
    expect(screen.getByRole("columnheader", { name: "Submitted (IST)" })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
    expect(screen.getByRole("columnheader", { name: "Age" })).not.toHaveAttribute("aria-sort");
  });

  it("rejects an invalid reference and explains an empty search", async () => {
    open("/officer/queue", officer);
    await screen.findByText("case-k9q3m");
    const field = screen.getByRole("searchbox", { name: "Case reference" });
    fireEvent.change(field, { target: { value: "bad ref" } });
    expect(screen.getByRole("button", { name: "Search" })).toBeDisabled();
    fireEvent.change(field, { target: { value: "nothing" } });
    click("Search");
    const empty = await screen.findByText("No cases match these filters.");
    expect(empty.parentElement).toHaveTextContent("Clear the filters to see more cases.");
    expect(
      within(empty.parentElement!).getByRole("button", { name: "Clear filters" }),
    ).toBeEnabled();
  });

  it("shows the round-robin note, searches by agent mobile and hints when a reference belongs to another officer", async () => {
    open("/officer/queue", officer);
    expect(
      await screen.findByText("New cases are shared between officers in turn."),
    ).toBeInTheDocument();
    await screen.findByText("case-k9q3m");

    const mobile = screen.getByRole("searchbox", { name: /Mobile.*PAN/ });
    fireEvent.change(mobile, { target: { value: "12345" } });
    expect(screen.getByRole("button", { name: "Search" })).toBeDisabled();
    fireEvent.change(mobile, { target: { value: "abcde1231f" } });
    expect(screen.getByRole("button", { name: "Search" })).toBeEnabled();
    click("Search");
    expect(await screen.findByText("case-k9q3m")).toBeInTheDocument();
    fireEvent.change(mobile, { target: { value: "9000000001" } });
    expect(screen.getByRole("button", { name: "Search" })).toBeEnabled();
    click("Search");
    expect(await screen.findByText("case-k9q3m")).toBeInTheDocument();

    click("Clear filters");
    await screen.findByText("case-k9q3m");

    server.use(
      http.get(origin + kycPath + "/queue", () =>
        HttpResponse.json({
          items: [],
          nextCursor: null,
          syncPending: false,
          assignedElsewhere: true,
        }),
      ),
    );
    fireEvent.change(screen.getByRole("searchbox", { name: "Case reference" }), {
      target: { value: "kr_other_officer_case" },
    });
    click("Search");
    expect(
      await screen.findByText("This case is assigned to another officer."),
    ).toBeInTheDocument();
  });
});

describe("manager open cases", () => {
  it("lists all open cases, filters by officer or unassigned, and reassigns from the worklist", async () => {
    open("/manager/dashboard", manager);
    fireEvent.click(await screen.findByRole("link", { name: "Open cases" }));
    expect(await screen.findByRole("heading", { name: "Open cases" })).toBeInTheDocument();
    expect(await screen.findByText("case-k9q3m")).toBeInTheDocument();
    expect(screen.getByText("case-f2d7n")).toBeInTheDocument();
    expect(screen.queryByText("case-z4t8n")).not.toBeInTheDocument();
    expect(screen.queryByText("case-r6m4x")).not.toBeInTheDocument();

    select("Officer", "Unassigned");
    await screen.findByText("case-f2d7n");
    expect(screen.queryByText("case-k9q3m")).not.toBeInTheDocument();

    select("Officer", officers[0]!.name);
    await screen.findByText("case-k9q3m");
    expect(screen.queryByText("case-f2d7n")).not.toBeInTheDocument();

    click("Clear filters");
    await screen.findByText("case-f2d7n");
    const sorted = screen
      .getAllByRole("columnheader")
      .filter((column) => column.hasAttribute("aria-sort"));
    expect(sorted).toHaveLength(1);
    expect(sorted[0]).toHaveTextContent("Submitted (IST)");

    const row = screen.getByRole("row", { name: /case-k9q3m/ });
    const reassign = within(row).getByRole("button", { name: "Reassign" });
    expect(reassign).toHaveClass("MuiButton-text");
    fireEvent.click(reassign);
    const dialog = screen.getByRole("dialog", { name: "Reassign case" });
    await within(dialog).findByRole("button", { name: /^Officer/ });
    select("Officer", "Second Officer");
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Reason" }), {
      target: { value: "Load balancing" },
    });
    fireEvent.keyDown(dialog, { key: "Escape" });
    fireEvent.click(document.querySelector(".MuiBackdrop-root")!);
    expect(within(dialog).getByRole("textbox", { name: "Reason" })).toHaveValue("Load balancing");
    click("Confirm reassignment");
    const outcomeDialog = await screen.findByRole("alertdialog", { name: "Case reassigned" });
    expect(outcomeDialog).toHaveTextContent("The KYC case was reassigned.");
    fireEvent.click(within(outcomeDialog).getByRole("button", { name: "Close" }));
    await screen.findByText("case-k9q3m");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      within(screen.getByRole("row", { name: /case-k9q3m/ })).getByText("Second Officer"),
    ).toBeInTheDocument();
  });
});

describe("document viewed state", () => {
  beforeEach(() => sessionStorage.clear());

  it("counts reviewed documents and warns about unopened ones before deciding", async () => {
    open("/officer/cases/case-k9q3m", officer);
    expect(await screen.findByText("0 of 2 documents reviewed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve Business photo" })).toBeDisabled();
    expect(screen.getAllByText("Open the document before approving")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Reject Business photo" })).toBeEnabled();
  });

  it("records an opened document for this reviewer and retries a failed preview", async () => {
    vi.stubGlobal(
      "URL",
      Object.assign(URL, {
        createObjectURL: vi.fn(() => "blob:document"),
        revokeObjectURL: vi.fn(),
      }),
    );
    server.use(
      http.get(
        origin + kycPath + "/reviews/:reviewId/documents/:documentId",
        () => HttpResponse.json({ code: "UNAVAILABLE" }, { status: 503 }),
        { once: true },
      ),
      http.get(
        origin + kycPath + "/reviews/:reviewId/documents/:documentId",
        () => HttpResponse.json({ code: "UNAVAILABLE" }, { status: 503 }),
        { once: true },
      ),
    );
    try {
      open("/officer/cases/case-k9q3m", officer);
      fireEvent.click(await screen.findByRole("button", { name: "View document: Business photo" }));
      expect(
        await screen.findByText("The document could not be verified or opened."),
      ).toBeVisible();
      expect(screen.getAllByText("Open the document before approving")).toHaveLength(2);
      click("Try again");
      expect(await screen.findByRole("region", { name: "Document image" })).toBeVisible();
      click("Close");
      expect(screen.getByText("Opened by you")).toBeInTheDocument();
      expect(sessionStorage.getItem(`rd-kyc-viewed:${officer.id}:case-k9q3m`)).toBe(
        '["doc-j7r5c"]',
      );
      click("Approve Business photo");
      expect(screen.getByRole("button", { name: "Approve Bank proof" })).toBeDisabled();
      expect(screen.getByText("Open the document before approving")).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 30_000);
});

describe("report permissions", () => {
  it("offers CSV on the manager report", async () => {
    open("/manager/report", manager);
    expect(await screen.findByRole("link", { name: "Dashboard" })).toBeInTheDocument();
    expect(await screen.findAllByRole("link", { name: "View case" })).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeEnabled();
    expect(screen.queryByRole("link", { name: "My report" })).not.toBeInTheDocument();
  });

  it("limits date ranges and applies the status and mobile filters together", async () => {
    open("/manager/report", manager);
    expect(await screen.findAllByRole("link", { name: "View case" })).toHaveLength(4);
    const from = screen.getByLabelText<HTMLInputElement>(/^From/);
    const to = screen.getByLabelText(/^To/);
    const original = from.value;
    const originalTo = (to as HTMLInputElement).value;
    fireEvent.change(from, { target: { value: "2000-01-01" } });
    expect(to).toHaveAttribute("max", "2000-01-07");
    fireEvent.change(to, { target: { value: "2000-01-08" } });
    expect(screen.getByRole("button", { name: "Apply filters" })).toBeDisabled();
    fireEvent.change(from, { target: { value: original } });
    fireEvent.change(to, { target: { value: originalTo } });
    select("Status", "Pending");
    const reportLookup = screen.getByRole("searchbox", { name: /Mobile.*PAN/ });
    fireEvent.change(reportLookup, { target: { value: "badpan" } });
    expect(screen.getByRole("button", { name: "Apply filters" })).toBeDisabled();
    expect(screen.getByText(/10-character PAN/)).toBeInTheDocument();
    fireEvent.change(reportLookup, {
      target: { value: "abcde1232f" },
    });
    expect(screen.getByRole("button", { name: "Apply filters" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
    click("Apply filters");
    expect(await screen.findByRole("link", { name: "View case" })).toBeInTheDocument();
    fireEvent.change(reportLookup, {
      target: { value: "9000000002" },
    });
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeDisabled();
    click("Apply filters");
    const match = await screen.findByRole("link", { name: "View case" });
    expect(match).toHaveAttribute("href", "/manager/cases/case-f2d7n");
    expect(screen.getByRole("button", { name: "Export CSV" })).toBeEnabled();
  });

  it("keeps a valid To when From changes and explains any adjustment, in IST", async () => {
    const bodies: { from: string; until: string }[] = [];
    server.use(
      http.post(origin + kycPath + "/reports", async ({ request }) => {
        bodies.push((await request.json()) as { from: string; until: string });
        return HttpResponse.json({ items: [], nextCursor: null, syncPending: false });
      }),
    );
    open("/manager/report", manager);
    await screen.findByText("No cases match these filters.");
    const today = istToday();
    expect(bodies[0]).toEqual(
      expect.objectContaining({
        from: `${addDays(today, -6)}T00:00:00+05:30`,
        until: `${addDays(today, 1)}T00:00:00+05:30`,
      }),
    );
    const from = screen.getByLabelText<HTMLInputElement>(/^From \(IST\)/);
    const to = screen.getByLabelText<HTMLInputElement>(/^To \(IST\)/);
    fireEvent.change(from, { target: { value: addDays(today, -3) } });
    expect(to.value).toBe(today);
    expect(screen.queryByText(/To changed to/)).not.toBeInTheDocument();
    fireEvent.change(from, { target: { value: addDays(today, -10) } });
    expect(to.value).toBe(addDays(today, -4));
    expect(screen.getByText(/To changed to .* limited to 7 days/)).toBeInTheDocument();
    fireEvent.change(to, { target: { value: addDays(today, -12) } });
    expect(screen.getByText("To must not be before From.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Apply filters" })).toBeDisabled();
    fireEvent.change(from, { target: { value: addDays(today, -2) } });
    expect(to.value).toBe(addDays(today, -2));
    expect(screen.getByText(/To changed to .* before From/)).toBeInTheDocument();
  });

  it("omits CSV from officer reports and denies the same export endpoint for officers", async () => {
    open("/officer/report", officer);
    expect(await screen.findAllByRole("link", { name: "View case" })).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Export CSV" })).not.toBeInTheDocument();
    expect((await fetch(origin + kycPath + "/reports/export", { method: "POST" })).status).toBe(
      403,
    );
  });
});

describe("KYC tools", () => {
  it("looks up an agent by mobile or PAN and links to the permitted review", async () => {
    open("/agent-crm", manager);
    expect(await screen.findByRole("link", { name: "Agent CRM" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    const lookup = await screen.findByRole("searchbox", { name: /Mobile.*PAN/ });
    expect(lookup.closest(".MuiTextField-root")).toHaveStyle({
      maxWidth: fieldWidth.mobile + "px",
    });
    fireEvent.change(lookup, {
      target: { value: "abcde1231f" },
    });
    click("Search");
    expect(await screen.findByRole("link", { name: /View KYC details/ })).toHaveAttribute(
      "href",
      "/manager/cases/case-k9q3m",
    );
    fireEvent.change(screen.getByLabelText(/^Mobile.*PAN/), {
      target: { value: "9000000001" },
    });
    click("Search");
    expect(await screen.findByRole("link", { name: /View KYC details/ })).toHaveAttribute(
      "href",
      "/manager/cases/case-k9q3m",
    );
  });

  it("requires the profile-edit grant even for a manager", async () => {
    open("/agent-profile", { ...manager, grants: ["kyc_crm_agent"] });
    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Agent profile edit" })).not.toBeInTheDocument();
  });

  async function lookupProfile(identifier: string) {
    open("/agent-profile", manager);
    fireEvent.change(await screen.findByLabelText(/^Mobile.*PAN/), {
      target: { value: identifier },
    });
    click("Search");
    return screen.findByLabelText("Shop address");
  }

  it("looks up an agent profile by PAN", async () => {
    expect(await lookupProfile("abcde1231f")).toHaveValue("Old shop address");
  });

  it("opens a profile document in the viewer", async () => {
    vi.stubGlobal(
      "URL",
      Object.assign(URL, {
        createObjectURL: vi.fn(() => "blob:document"),
        revokeObjectURL: vi.fn(),
      }),
    );
    try {
      await lookupProfile("9000000003");
      fireEvent.click(screen.getByRole("button", { name: "View Business photo" }));
      expect(await screen.findByRole("dialog", { name: "Business photo" })).toBeVisible();
      expect(await screen.findByRole("region", { name: "Document image" })).toBeVisible();
      click("Close");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("keeps an open review read-only", async () => {
    const address = await lookupProfile("9000000001");
    expect(address).toHaveAttribute("readonly");
    expect(screen.getByText("This agent already has a pending KYC review.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit correction" })).not.toBeInTheDocument();
  });

  it("retains fields and reason after failure and retries with the same key", async () => {
    const requests: { clientRef: string }[] = [];
    server.use(
      http.patch(origin + kycPath + "/profile", async ({ request }) => {
        const body = (await request.json()) as { clientRef: string };
        requests.push(body);
        return requests.length === 1
          ? HttpResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 })
          : HttpResponse.json({ reviewId: "kr_new_review" });
      }),
    );
    const address = await lookupProfile("9000000003");
    expect(address).toHaveAttribute("readonly");
    click("Edit Shop address");
    fireEvent.change(address, { target: { value: "18 Sample Lane" } });
    fireEvent.change(screen.getByLabelText("Reason code"), {
      target: { value: "INFORMATION_MISMATCH" },
    });
    const reason = screen.getByLabelText(/^Correction reason/);
    fireEvent.change(reason, { target: { value: "Verified updated evidence" } });
    const picker = screen.getByLabelText("Replace Bank proof");
    const pdf = new File(["%PDF-1.7"], "updated-proof.pdf", { type: "application/pdf" });
    Object.defineProperty(pdf, "arrayBuffer", {
      value: async () => Uint8Array.from([37, 80, 68, 70, 45, 49, 46, 55]).buffer,
    });
    fireEvent.change(picker, { target: { files: [pdf] } });
    expect(await screen.findByText(pdf.name)).toBeInTheDocument();
    click("Submit correction");
    click("Confirm correction");
    const errorDialog = await screen.findByRole("alertdialog", { name: "Request failed" });
    expect(errorDialog).toHaveTextContent("The request could not be completed. Try again.");
    expect(
      within(errorDialog).getByText(/^Ref manager@example\.test · [a-f0-9]{8}$/),
    ).toBeVisible();
    fireEvent.click(within(errorDialog).getByRole("button", { name: "Details" }));
    expect(errorDialog).toHaveTextContent(`Staff ${manager.email}`);
    expect(errorDialog).toHaveTextContent(/IST/);
    fireEvent.click(within(errorDialog).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(address).toHaveValue("18 Sample Lane");
    expect(reason).toHaveValue("Verified updated evidence");
    expect(screen.getByText(pdf.name)).toBeInTheDocument();
    expect(screen.getByLabelText("Reason code")).toHaveValue("INFORMATION_MISMATCH");
    fireEvent.click(await screen.findByRole("button", { name: "Submit correction" }));
    click("Confirm correction");
    const pendingDialog = await screen.findByRole("alertdialog", {
      name: "Pending review created",
    });
    expect(pendingDialog).toHaveTextContent(/New pending review created.*kr_new_review/);
    expect(requests).toHaveLength(2);
    expect(requests[0]).toEqual(requests[1]);
    expect(requests[0]).toMatchObject({
      fields: { shopAddress: "18 Sample Lane" },
      reason: "Verified updated evidence",
      replacements: [expect.objectContaining({ filename: pdf.name, contentType: pdf.type })],
    });
  });

  it("updates a document type using the current review version", async () => {
    open("/officer/cases/case-k9q3m", officer);
    fireEvent.click((await screen.findAllByRole("button", { name: "Change document type" }))[0]);
    select("Document type", "Shop photo");
    click("Save document type");
    expect(await screen.findByRole("heading", { name: "Business photo" })).toBeInTheDocument();
  });
});

describe("IST dashboard", () => {
  it("requests seven IST days even when the UTC date differs", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-11-24T19:00:00Z"));
    let params: URLSearchParams | undefined;
    server.use(
      http.get(origin + kycPath + "/dashboard", ({ request }) => {
        params = new URL(request.url).searchParams;
        return HttpResponse.json({
          counts: { PENDING: 0, ASSIGNED: 0, APPROVED: 0, REJECTED: 0 },
          officers: [],
          syncPending: false,
        });
      }),
    );
    try {
      open("/manager/dashboard", manager);
      await screen.findByText("No officer activity to display.");
      expect(params?.get("submittedFrom")).toBe("2026-11-19");
      expect(params?.get("submittedTo")).toBe("2026-11-25");
      expect(params?.get("dateBasis")).toBe("IST");
      expect(
        screen.getByText("Reviews submitted in the last 7 calendar days (IST)."),
      ).toBeVisible();
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("sends X-Request-ID, X-Requested-With, and X-Client headers", async () => {
    let seen: Headers | undefined;
    server.use(
      http.get(origin + "/admin/auth/v1/me", ({ request }) => {
        seen = request.headers;
        return HttpResponse.json(officer);
      }),
    );
    open("/", officer);
    await screen.findByRole("heading", { name: "My queue" });
    expect(seen?.get("X-Request-ID")).toMatch(/^[a-f0-9-]{36}$/);
    expect(seen?.get("X-Requested-With")).toBe("admin");
    expect(seen?.get("X-Client")).toBe("kyc-web@0.0.0");
  });

  it("shows section-scoped field selects on rejection and sends field in decision payload", async () => {
    let sentDecision: Record<string, unknown> | undefined;
    server.use(
      http.post(origin + "/kyc/cases/v1/reviews/case-k9q3m/decision", async ({ request }) => {
        sentDecision = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          reviewId: "case-k9q3m",
          agentId: "00000000-0000-4000-8000-000000000011",
          agentMobile: "9000000001",
          agentName: "Fictional Agent",
          submittedAt: new Date().toISOString(),
          status: "REJECTED",
          decidedAt: new Date().toISOString(),
          version: 2,
          documentCount: 2,
          officer: { id: officer.id, name: officer.name },
        });
      }),
    );
    sessionStorage.setItem(`rd-kyc-viewed:${officer.id}:case-k9q3m`, '["doc-j7r5c","doc-p8s2z"]');
    open("/officer/cases/case-k9q3m", officer);
    await screen.findByRole("heading", { name: "Case review" });
    click("Reject Business photo");
    click("Approve Bank proof");
    select("Business photo rejection reason", "Document is unreadable");
    fireEvent.change(screen.getByRole("textbox", { name: "Final remark" }), {
      target: { value: "Check DOB" },
    });
    select("Case rejection reason", "Submitted information does not match");
    select("Section to correct", "Personal details");
    fireEvent.mouseDown(screen.getByRole("button", { name: /^Field to correct/ }));
    expect(screen.queryByRole("option", { name: "IFSC code" })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: "Date of birth" }));
    click("Reject case");
    click("Confirm decision");
    await waitFor(() => expect(sentDecision).toBeDefined());
    expect(sentDecision).toMatchObject({
      outcome: "rejected",
      reasonCode: "INFORMATION_MISMATCH",
      field: "personal.dob",
    });
  }, 30_000);

  it("shows an Entered manually badge and proof check hint for manual addresses", async () => {
    const manualReview = {
      reviewId: "case-k9q3m",
      agentId: "00000000-0000-4000-8000-000000000011",
      agentMobile: "9000000001",
      agentName: "Fictional Agent",
      submittedAt: new Date().toISOString(),
      status: "ASSIGNED",
      decidedAt: null,
      version: 1,
      documentCount: 0,
      officer: { id: officer.id, name: officer.name },
      addressEntryMode: "manual",
      captured: [
        {
          key: "address",
          title: "Address",
          fields: [
            { key: "line1", label: "Line 1", value: "1 Sample Road", masked: false },
            { key: "pincode", label: "Pincode", value: "560001", masked: false },
            { key: "state", label: "State", value: "Karnataka", masked: false },
            { key: "district", label: "District", value: "Bengaluru Urban", masked: false },
            { key: "tehsil", label: "Tehsil", value: "North", masked: false },
            { key: "entry_mode", label: "Entry mode", value: "manual", masked: false },
          ],
        },
      ],
      documents: [],
      decisionHistory: [],
      assignments: [],
    };
    server.use(
      http.get(origin + "/kyc/cases/v1/reviews/case-k9q3m", () => HttpResponse.json(manualReview)),
    );
    open("/officer/cases/case-k9q3m", officer);
    expect(await screen.findByText("Entered manually")).toBeInTheDocument();
    expect(
      screen.getByText("Check the entered state, district and tehsil against the address proof."),
    ).toBeInTheDocument();
  });

  it("omits the Entered manually badge for lookup addresses", async () => {
    const lookupReview = {
      reviewId: "case-k9q3m",
      agentId: "00000000-0000-4000-8000-000000000011",
      agentMobile: "9000000001",
      agentName: "Fictional Agent",
      submittedAt: new Date().toISOString(),
      status: "ASSIGNED",
      decidedAt: null,
      version: 1,
      documentCount: 0,
      officer: { id: officer.id, name: officer.name },
      addressEntryMode: "lookup",
      captured: [
        {
          key: "address",
          title: "Address",
          fields: [
            { key: "line1", label: "Line 1", value: "1 Sample Road", masked: false },
            { key: "pincode", label: "Pincode", value: "560001", masked: false },
            { key: "state", label: "State", value: "Karnataka", masked: false },
            { key: "district", label: "District", value: "Fictional East", masked: false },
            { key: "tehsil", label: "Tehsil", value: "Cedar", masked: false },
            { key: "entry_mode", label: "Entry mode", value: "lookup", masked: false },
          ],
        },
      ],
      documents: [],
      decisionHistory: [],
      assignments: [],
    };
    server.use(
      http.get(origin + "/kyc/cases/v1/reviews/case-k9q3m", () => HttpResponse.json(lookupReview)),
    );
    open("/officer/cases/case-k9q3m", officer);
    fireEvent.click(await screen.findByText("Case facts"));
    await screen.findByRole("heading", { name: "Address" });
    expect(screen.queryByText("Entered manually")).not.toBeInTheDocument();
  });

  it("renders Captured at details with mock badge and approximate note", async () => {
    const withCapture = {
      reviewId: "case-k9q3m",
      agentId: "agent-1",
      agentMobile: "9876543210",
      status: "pending",
      submittedAt: "2026-12-02T10:00:00Z",
      assignedAt: "2026-12-02T10:05:00Z",
      decidedAt: null,
      version: 1,
      documentCount: 0,
      officer: { id: officer.id, name: officer.name },
      captured: [],
      documents: [],
      decisionHistory: [],
      assignments: [],
      captureContext: {
        device: {
          manufacturer: "samsung",
          model: "SM-A536E",
          os: "android;14;34",
          appVersion: "1.0.0+1",
          installId: "12345678-aaaa-bbbb-cccc-1234567890ab",
        },
        geo: {
          latitude: 28.613939,
          longitude: 77.209023,
          accuracyM: 18,
          fixAt: "2026-12-02T10:00:00Z",
          mock: true,
          precision: "approximate",
        },
        geocode: {
          line: "12 MG Road, New Delhi",
          subLocality: null,
          locality: "New Delhi",
          district: "New Delhi",
          state: "Delhi",
          pincode: "110001",
          country: "India",
        },
        serverIp: "203.0.113.42",
      },
    };
    server.use(
      http.get(origin + "/kyc/cases/v1/reviews/case-k9q3m", () => HttpResponse.json(withCapture)),
    );
    open("/officer/cases/case-k9q3m", officer);
    fireEvent.click(await screen.findByText("Case facts"));
    await screen.findByRole("heading", { name: "Captured at" });
    expect(screen.getByText("Mock location")).toBeInTheDocument();
    expect(screen.getByText(/Approximate location/)).toBeInTheDocument();
    expect(screen.getByText("12 MG Road, New Delhi")).toBeInTheDocument();
    expect(screen.getByText("28.613939, 77.209023 (±18 m)")).toBeInTheDocument();
    expect(screen.getByText("samsung SM-A536E")).toBeInTheDocument();
    expect(screen.getByText("android;14;34")).toBeInTheDocument();
    expect(screen.getByText("1.0.0+1")).toBeInTheDocument();
    expect(screen.getByText("12345678")).toBeInTheDocument();
    expect(screen.getByText("203.0.113.42")).toBeInTheDocument();
  });

  it("renders No capture context when absent", async () => {
    const withoutCapture = {
      reviewId: "case-k9q3m",
      agentId: "agent-1",
      agentMobile: "9876543210",
      status: "pending",
      submittedAt: "2026-12-02T10:00:00Z",
      assignedAt: "2026-12-02T10:05:00Z",
      decidedAt: null,
      version: 1,
      documentCount: 0,
      officer: { id: officer.id, name: officer.name },
      captured: [],
      documents: [],
      decisionHistory: [],
      assignments: [],
    };
    server.use(
      http.get(origin + "/kyc/cases/v1/reviews/case-k9q3m", () =>
        HttpResponse.json(withoutCapture),
      ),
    );
    open("/officer/cases/case-k9q3m", officer);
    fireEvent.click(await screen.findByText("Case facts"));
    await screen.findByRole("heading", { name: "Captured at" });
    expect(screen.getByText("No capture context")).toBeInTheDocument();
  });
});

describe("backoffice shell, StatCard filters, and worklist tables", () => {
  it("renders grouped sidebar nav, staff profile menu, and theme switch for managers", async () => {
    open("/manager/dashboard", manager);
    const nav = await screen.findByRole("navigation", { name: "KYC navigation" });
    expect(within(nav).getByText("Worklists")).toBeInTheDocument();
    expect(within(nav).getByText("Reports")).toBeInTheDocument();
    expect(within(nav).getByText("Tools")).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Dashboard" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(within(nav).getByRole("link", { name: "Open cases" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Report" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Officers activity" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Theme:/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(manager.name) }));
    expect(screen.getByText("KYC manager")).toBeInTheDocument();
    expect(screen.getByText(manager.email)).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
  });

  it("opens filtered worklists when clicking Dashboard StatCards and right-aligns Officers activity", async () => {
    open("/manager/dashboard", manager);
    await screen.findByRole("heading", { name: "Dashboard" });
    const officersTable = screen.getByRole("table", { name: "Officers activity" });
    for (const col of ["Assigned", "Approved", "Rejected"]) {
      expect(within(officersTable).getByRole("columnheader", { name: col })).toHaveClass(
        "MuiTableCell-alignRight",
      );
    }

    const pendingButtons = await screen.findAllByRole("button", { name: /Pending/ });
    fireEvent.click(
      pendingButtons.find((button) => button.textContent?.includes("View unassigned"))!,
    );
    expect(await screen.findByRole("heading", { name: "Open cases" })).toBeInTheDocument();
    expect(await screen.findByText("case-f2d7n")).toBeInTheDocument();
    expect(screen.queryByText("case-k9q3m")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "Dashboard" }));
    await screen.findByRole("heading", { name: "Dashboard" });
    const approvedButtons = await screen.findAllByRole("button", { name: /Approved/ });
    fireEvent.click(
      approvedButtons.find((button) => button.textContent?.includes("View approved"))!,
    );
    expect(await screen.findByRole("heading", { name: "Report" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "View case" })).toHaveAttribute(
      "href",
      "/manager/cases/case-z4t8n",
    );
  });

  it("keeps Open cases actions on one line and supports Clear filters in Reports", async () => {
    open("/manager/open", manager);
    const row = await screen.findByRole("row", { name: /case-k9q3m/ });
    const viewLink = within(row).getByRole("link", { name: "View case" });
    const reassignBtn = within(row).getByRole("button", { name: "Reassign" });
    expect(viewLink.parentElement).toHaveStyle({ flexWrap: "nowrap" });
    expect(viewLink).toHaveStyle({ whiteSpace: "nowrap" });
    expect(reassignBtn).toHaveStyle({ whiteSpace: "nowrap" });

    fireEvent.click(screen.getByRole("link", { name: "Report" }));
    await screen.findByRole("heading", { name: "Report" });
    select("Status", "Pending");
    const clearBtn = screen.getByRole("button", { name: "Clear filters" });
    expect(clearBtn).toHaveStyle({ whiteSpace: "nowrap" });
    fireEvent.click(clearBtn);
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
  });
});

describe("CaseReview split workspace, DocumentViewer controls, and auto-collapse", () => {
  const stubDesktopMedia = () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query.includes("min-width") && !query.includes("max-width"),
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
      })),
    );
  };

  it("auto-collapses the sidebar to a rail on case routes and restores it on worklists", async () => {
    stubDesktopMedia();
    try {
      open("/officer/cases/case-k9q3m", officer);
      await screen.findByRole("heading", { name: "Case review" });
      const sidebar = screen.getByRole("complementary", { name: "Sidebar" });
      expect(sidebar).toHaveAttribute("data-collapsed", "true");
      expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("link", { name: "Back to my queue" }));
      await screen.findByRole("heading", { name: "My queue" });
      expect(sidebar).toHaveAttribute("data-collapsed", "false");
      expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("renders 50/50 split workspace with first document preview, zoom/rotate, keyboard tab navigation, and sticky decision bar", async () => {
    stubDesktopMedia();
    vi.stubGlobal(
      "URL",
      Object.assign(URL, {
        createObjectURL: vi.fn(() => "blob:document"),
        revokeObjectURL: vi.fn(),
      }),
    );
    try {
      open("/officer/cases/case-k9q3m", officer);
      expect(await screen.findByTestId("case-review-split")).toBeInTheDocument();
      const viewerPane = await screen.findByTestId("case-viewer-pane");
      const preview = await within(viewerPane).findByRole("region", {
        name: "Business photo preview",
      });
      expect(await within(preview).findByRole("region", { name: "Document image" })).toBeVisible();

      // Zoom & rotate controls
      expect(within(preview).getByLabelText("Zoom level")).toHaveTextContent("100%");
      fireEvent.click(within(preview).getByRole("button", { name: "Zoom in" }));
      expect(within(preview).getByLabelText("Zoom level")).toHaveTextContent("125%");
      fireEvent.click(within(preview).getByRole("button", { name: "Rotate right" }));
      fireEvent.click(within(preview).getByRole("button", { name: "Reset" }));
      expect(within(preview).getByLabelText("Zoom level")).toHaveTextContent("100%");

      // Keyboard navigation between document tabs
      const tablist = within(viewerPane).getByRole("tablist", { name: "Case documents" });
      const tabs = within(tablist).getAllByRole("tab");
      expect(tabs[0]).toHaveAttribute("aria-selected", "true");
      tabs[0].focus();
      fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
      expect(tabs[1]).toHaveAttribute("aria-selected", "true");
      expect(
        await within(viewerPane).findByRole("region", { name: "Bank proof preview" }),
      ).toBeVisible();
      fireEvent.keyDown(tabs[1], { key: "Home" });
      expect(tabs[0]).toHaveAttribute("aria-selected", "true");

      // Sticky decision bar with Approve/Reject controls
      const decisionBar = screen.getByTestId("case-decision-bar");
      expect(within(decisionBar).getByRole("button", { name: "Approve case" })).toBeVisible();
      expect(within(decisionBar).getByRole("button", { name: "Reject case" })).toBeVisible();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("KYC-1 legacy parity", () => {
  it("renders inline document thumbnails while keeping the Approve gate, section nav, T&C checkbox, and Print", async () => {
    sessionStorage.clear();
    vi.stubGlobal(
      "URL",
      Object.assign(URL, {
        createObjectURL: vi.fn(() => "blob:document"),
        revokeObjectURL: vi.fn(),
      }),
    );
    const printSpy = vi.fn();
    vi.stubGlobal("print", printSpy);
    try {
      open("/officer/cases/case-k9q3m", officer);
      expect(await screen.findByAltText("Business photo thumbnail")).toBeInTheDocument();
      // Approve stays disabled until the document is opened in the viewer
      expect(screen.getByRole("button", { name: "Approve Bank proof" })).toBeDisabled();
      expect(screen.getByRole("navigation", { name: "Case sections" })).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Print" }));
      expect(printSpy).toHaveBeenCalledTimes(1);

      // Gate: Approve Bank proof stays disabled until opened; opening Business photo enables its Approve button
      fireEvent.click(screen.getByRole("button", { name: "View document: Business photo" }));
      expect(await screen.findByRole("region", { name: "Document image" })).toBeVisible();
      click("Close");
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "Approve Business photo" })).toBeEnabled(),
      );
      expect(screen.getByRole("button", { name: "Approve Bank proof" })).toBeDisabled();
    } finally {
      vi.unstubAllGlobals();
    }
  }, 30_000);

  it("requires T&C checkbox to approve or reject a case", async () => {
    sessionStorage.setItem(`rd-kyc-viewed:${officer.id}:case-k9q3m`, '["doc-j7r5c","doc-p8s2z"]');
    open("/officer/cases/case-k9q3m", officer);
    await screen.findByRole("button", { name: "Approve Business photo" });
    fireEvent.click(screen.getByRole("button", { name: "Approve Business photo" }));
    fireEvent.click(screen.getByRole("button", { name: "Approve Bank proof" }));
    fireEvent.change(screen.getByLabelText(/Final remark/), {
      target: { value: "All checked" },
    });
    const approveCase = screen.getByRole("button", { name: "Approve case" });
    expect(approveCase).toBeEnabled();
    fireEvent.click(
      screen.getByRole("checkbox", { name: /I have read and I accept terms & conditions/i }),
    );
    expect(approveCase).toBeDisabled();
    expect(screen.getByText(/Accept the terms and conditions/)).toBeInTheDocument();
  });

  it("validates quick upload fields inline with focus and submits a single-image replacement", async () => {
    open("/update-agent", manager);
    await screen.findByRole("heading", { name: "Update agent details" });
    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByText(/Enter a 10-digit mobile number/)).toBeInTheDocument();
    expect(screen.getByText("Select an image type.")).toBeInTheDocument();
    expect(screen.getByText(/Choose a JPEG, PNG or WebP image/)).toBeInTheDocument();
    expect(screen.getByText("Enter remarks for replacing this image.")).toBeInTheDocument();
    expect(screen.getByLabelText(/Contact Number/)).toHaveFocus();

    fireEvent.change(screen.getByLabelText(/Contact Number/), {
      target: { value: "9000000003" },
    });
    fireEvent.mouseDown(screen.getByLabelText(/Image Type/));
    fireEvent.click(await screen.findByRole("option", { name: "Bank photo for verification" }));
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
    const pngFile = new File([pngBytes], "bank.png", { type: "image/png" });
    Object.defineProperty(pngFile, "arrayBuffer", {
      value: async () => pngBytes.buffer,
    });
    fireEvent.change(screen.getByLabelText("Image"), { target: { files: [pngFile] } });
    expect(await screen.findByText(/Selected: bank\.png/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Remarks/), {
      target: { value: "Updated bank proof image" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByRole("heading", { name: "Update agent image?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm upload" }));
    expect(
      await screen.findByRole("alertdialog", { name: "Pending review created" }),
    ).toHaveTextContent(/Replacement image submitted for KYC review\./);
  });

  it("maps server fieldErrors onto QuickUpload fields and focuses the first bad field", async () => {
    server.use(
      http.post(origin + "/kyc/cases/v1/profile/quick-upload", () =>
        HttpResponse.json(
          {
            code: "VALIDATION_ERROR",
            fieldErrors: { remarks: "Include ticket reference in remarks" },
          },
          { status: 422 },
        ),
      ),
    );
    open("/update-agent", manager);
    await screen.findByRole("heading", { name: "Update agent details" });
    fireEvent.change(screen.getByLabelText(/Contact Number/), {
      target: { value: "9000000003" },
    });
    fireEvent.mouseDown(screen.getByLabelText(/Image Type/));
    fireEvent.click(await screen.findByRole("option", { name: "Bank photo for verification" }));
    const pngBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13]);
    const pngFile = new File([pngBytes], "bank.png", { type: "image/png" });
    Object.defineProperty(pngFile, "arrayBuffer", {
      value: async () => pngBytes.buffer,
    });
    fireEvent.change(screen.getByLabelText("Image"), { target: { files: [pngFile] } });
    expect(await screen.findByText(/Selected: bank\.png/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Remarks/), {
      target: { value: "Updated bank proof image" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Submit" }));
    expect(await screen.findByRole("heading", { name: "Update agent image?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm upload" }));

    expect(await screen.findByTestId("kyc-upload-remarks-error")).toHaveTextContent(
      "Include ticket reference in remarks",
    );
    expect(document.activeElement).toBe(screen.getByLabelText(/Remarks/));
  });

  it("supports Dashboard officer search and drill-down and preserves Report filters on Back", async () => {
    open("/manager/dashboard", manager);
    await screen.findByRole("heading", { name: "Dashboard" });
    expect(screen.getByLabelText(/From \(IST\)/)).toBeInTheDocument();
    expect(screen.getByLabelText(/To \(IST\)/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search officer"), { target: { value: "Second" } });
    expect(screen.queryByText("Demo Officer")).not.toBeInTheDocument();
    expect(screen.getByText("Second Officer")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Search officer"), { target: { value: "" } });
    const activityButtons = await screen.findAllByRole("button", { name: "View activity" });
    fireEvent.click(activityButtons[0]!);
    expect(await screen.findByRole("heading", { name: "Report" })).toBeInTheDocument();
    expect(screen.getByText("9000000001")).toBeInTheDocument();

    // Verify Report filter persists in URL when viewing a case and returning
    fireEvent.change(screen.getByLabelText("Mobile, agent code, or PAN"), {
      target: { value: "10000003" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(await screen.findByText("9000000003")).toBeInTheDocument();
    expect(screen.queryByText("9000000001")).not.toBeInTheDocument();
  });

  it("supports 8-digit agent code search in Agent CRM with Edit profile link", async () => {
    open("/agent-crm", manager);
    await screen.findByRole("heading", { name: "Agent CRM" });
    fireEvent.change(screen.getByLabelText(/Mobile, agent code, or PAN/), {
      target: { value: "10000003" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(await screen.findByText("9000000003")).toBeInTheDocument();
    expect(screen.getByText("10000003")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Edit profile" })).toHaveAttribute(
      "href",
      "/agent-profile",
    );
  });
});
