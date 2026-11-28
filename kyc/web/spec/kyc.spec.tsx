import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { MemoryRouter } from "react-router-dom";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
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
    await signIn("kyc-demo");
    expect(await screen.findByRole("heading", { name: "My queue" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: "Review case" })).toHaveAttribute(
      "href",
      "/officer/cases/case-k9q3m",
    );
    click("Sign out");
    expect(await screen.findByRole("heading", { name: "Sign in" })).toBeInTheDocument();
    expect((await fetch(origin + "/v1/me")).status).toBe(401);
  });

  it("displays invalid credentials and keeps the sign-in form", async () => {
    open();
    await signIn("incorrect");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The email or password is incorrect.",
    );
    expect(screen.getByRole("heading", { name: "Sign in" })).toBeInTheDocument();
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
    expect(screen.getByRole("link", { name: "My report" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Report" })).not.toBeInTheDocument();
    click("Tools");
    expect(screen.getByRole("link", { name: "Agent CRM" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Document verification" })).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("dialog", { name: "KYC tools" }), {
      key: "Escape",
      code: "Escape",
    });
    fireEvent.click(await screen.findByRole("link", { name: "Back to KYC home" }));
    expect(await screen.findByRole("heading", { name: "My queue" })).toBeInTheDocument();
  });
});

describe("case actions", () => {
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
      fireEvent.click(await screen.findByRole("button", { name: "View Business photo" }));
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
      fireEvent.click(await screen.findByRole("button", { name: "View Business photo" }));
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
    server.events.on("request:match", saved);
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
      expect(saved).toHaveBeenCalledTimes(3);
    } finally {
      server.events.removeListener("request:match", saved);
    }
  });

  it("requires rejection reasons and confirms the final decision", async () => {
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
      expect(within(dialog).getByRole("button", { name: "Confirm reassignment" })).toBeDisabled();
      await within(dialog).findByRole("button", { name: /^Officer/ });
      select("Officer", "Second Officer");
      expect(within(dialog).getByRole("button", { name: "Confirm reassignment" })).toBeDisabled();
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
    expect(screen.getByRole("columnheader", { name: "Age" })).toHaveAttribute(
      "aria-sort",
      "descending",
    );
  });

  it("rejects an invalid reference and explains an empty search", async () => {
    open("/officer/queue", officer);
    await screen.findByText("case-k9q3m");
    const field = screen.getByRole("searchbox", { name: "Case reference" });
    fireEvent.change(field, { target: { value: "bad ref" } });
    expect(screen.getByRole("button", { name: "Search" })).toBeDisabled();
    fireEvent.change(field, { target: { value: "nothing" } });
    click("Search");
    expect(await screen.findByText("No cases match these filters.")).toBeInTheDocument();
  });

  it("shows the round-robin note, searches by agent mobile and hints when a reference belongs to another officer", async () => {
    open("/officer/queue", officer);
    expect(
      await screen.findByText("New cases are shared between officers in turn."),
    ).toBeInTheDocument();
    await screen.findByText("case-k9q3m");

    const mobile = screen.getByRole("searchbox", { name: "Agent mobile" });
    fireEvent.change(mobile, { target: { value: "12345" } });
    expect(screen.getByRole("button", { name: "Search" })).toBeDisabled();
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

    const row = screen.getByRole("row", { name: /case-k9q3m/ });
    fireEvent.click(within(row).getByRole("button", { name: "Reassign" }));
    const dialog = screen.getByRole("dialog", { name: "Reassign case" });
    await within(dialog).findByRole("button", { name: /^Officer/ });
    select("Officer", "Second Officer");
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Reason" }), {
      target: { value: "Load balancing" },
    });
    click("Confirm reassignment");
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
    click("Approve Business photo");
    expect(screen.getByText("1 of 2 documents reviewed")).toBeInTheDocument();
    click("Approve Bank proof");
    fireEvent.change(screen.getByRole("textbox", { name: "Final remark" }), {
      target: { value: "Checked." },
    });
    click("Approve case");
    const dialog = screen.getByRole("dialog", { name: "Approve this case?" });
    expect(
      within(dialog).getByText(/You have not opened: Business photo, Bank proof/),
    ).toBeVisible();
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
    );
    try {
      open("/officer/cases/case-k9q3m", officer);
      fireEvent.click(await screen.findByRole("button", { name: "View Business photo" }));
      expect(
        await screen.findByText("The document could not be verified or opened."),
      ).toBeVisible();
      expect(screen.getAllByText("Not opened by you yet")).toHaveLength(2);
      click("Try again");
      expect(await screen.findByRole("region", { name: "Document image" })).toBeVisible();
      click("Close");
      expect(screen.getByText("Opened by you")).toBeInTheDocument();
      expect(sessionStorage.getItem(`rd-kyc-viewed:${officer.id}:case-k9q3m`)).toBe(
        '["doc-j7r5c"]',
      );
      click("Approve Business photo");
      click("Approve Bank proof");
      fireEvent.change(screen.getByRole("textbox", { name: "Final remark" }), {
        target: { value: "Checked." },
      });
      click("Approve case");
      const dialog = screen.getByRole("dialog", { name: "Approve this case?" });
      expect(within(dialog).getByText(/You have not opened: Bank proof\./)).toBeVisible();
    } finally {
      vi.unstubAllGlobals();
    }
  });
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
    fireEvent.change(screen.getByRole("searchbox", { name: "Agent mobile" }), {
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
  it("looks up an agent and links to the permitted review", async () => {
    open("/agent-crm", manager);
    fireEvent.change(await screen.findByLabelText(/^Agent mobile/), {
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
    click("Tools");
    expect(screen.queryByRole("link", { name: "Agent profile edit" })).not.toBeInTheDocument();
  });

  async function lookupProfile(mobile: string) {
    open("/agent-profile", manager);
    fireEvent.change(await screen.findByLabelText(/^Agent mobile/), { target: { value: mobile } });
    click("Search");
    return screen.findByLabelText("Shop address");
  }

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
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(address).toHaveValue("18 Sample Lane");
    expect(reason).toHaveValue("Verified updated evidence");
    expect(screen.getByText(pdf.name)).toBeInTheDocument();
    expect(screen.getByLabelText("Reason code")).toHaveValue("INFORMATION_MISMATCH");
    click("Submit correction");
    click("Confirm correction");
    expect(
      await screen.findByText(/New pending review created.*kr_new_review/),
    ).toBeInTheDocument();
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
    fireEvent.change(screen.getByLabelText(/^Document type/), { target: { value: "shop_photo" } });
    click("Save document type");
    expect(await screen.findByText(/Type: shop_photo/)).toBeInTheDocument();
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
      http.get(origin + "/v1/me", ({ request }) => {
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
      http.post(origin + "/v1/kyc/reviews/case-k9q3m/decision", async ({ request }) => {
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
  });
});
