import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { App } from "../src/App";
import { createAdminStore } from "../src/store";

const origin = "https://admin.local";
const path = origin + "/kyc/cases/v1/reasons";
const server = setupServer(
  http.get(origin + "/admin/i18n/v1/public/locales", () => HttpResponse.json([])),
  http.get(origin + "/admin/i18n/v1/public/packs/:locale", () =>
    HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }),
  ),
  http.get(origin + "/admin/users/v1", () => HttpResponse.json([])),
);
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
});
afterAll(() => server.close());

function open(permissions: string[] = ["kyc.reasons.manage"]) {
  server.use(
    http.get(origin + "/admin/auth/v1/me", () =>
      HttpResponse.json({
        id: "00000000-0000-0000-0000-000000000001",
        email: "staff@backoffice.example",
        name: "Fictional Staff",
        role: "officer",
        permissions: permissions.map((permission) => ({ permission, scopes: null })),
        mustChange: false,
      }),
    ),
  );
  render(
    <Provider store={createAdminStore(origin)}>
      <MemoryRouter initialEntries={["/settings/kyc-reasons"]}>
        <App adminApiUrl={origin} />
      </MemoryRouter>
    </Provider>,
  );
}

type Body = Record<string, unknown>;

/** Records every write; `reply` may answer the first ones with a failure. */
function serve(reply: (attempt: number) => Response | undefined = () => undefined) {
  const writes: { url: string; body: Body }[] = [];
  let item = {
    code: "BLURRED",
    label: "Blurred image",
    labelEn: "Blurred image",
    labelHi: "धुंधली छवि",
    status: "active",
    scope: "both",
    version: 3,
  };
  const listed: string[] = [];
  const write = async ({ request }: { request: Request }) => {
    const body = (await request.json()) as Body;
    writes.push({ url: new URL(request.url).pathname, body });
    const failure = reply(writes.length);
    if (failure) return failure;
    const url = request.url;
    item = {
      ...item,
      ...(url.endsWith("/retire") ? { status: "retired" } : {}),
      ...(url.endsWith("/restore") ? { status: "active" } : {}),
      version: item.version + 1,
    };
    return HttpResponse.json(item);
  };
  server.use(
    http.get(path, ({ request }) => {
      listed.push(new URL(request.url).search);
      return HttpResponse.json({ items: [item] });
    }),
    http.post(path, write),
    http.put(path + "/:code", write),
    http.post(path + "/:code/retire", write),
    http.post(path + "/:code/restore", write),
  );
  return { writes, listed };
}

const type = (testId: string, value: string) =>
  fireEvent.change(screen.getByTestId(testId), { target: { value } });
const submit = () => fireEvent.click(screen.getByTestId("admin-kyc-reason-dialog-submit"));
const closed = () =>
  waitFor(() => expect(screen.queryByTestId("admin-kyc-reason-dialog")).toBeNull());

async function add(code: string) {
  fireEvent.click(await screen.findByTestId("admin-kyc-reason-add"));
  type("admin-kyc-reason-code", code);
  type("admin-kyc-reason-label-en", "Torn page");
  type("admin-kyc-reason-label-hi", "फटा पन्ना");
  type("admin-kyc-reason-note", "New case type");
  submit();
}

it("lists retired reasons too and adds one after a reason", async () => {
  const { writes, listed } = serve();
  open();
  expect(await screen.findByTestId("admin-kyc-reason-row-BLURRED")).toHaveTextContent("धुंधली छवि");
  expect(listed[0]).toBe("?includeRetired=true");
  await add("TORN_PAGE");
  await closed();
  expect(writes[0]!.body).toMatchObject({
    code: "TORN_PAGE",
    labelEn: "Torn page",
    labelHi: "फटा पन्ना",
    scope: "both",
    reason: "New case type",
    clientRef: expect.any(String),
  });
  expect(screen.getByTestId("admin-kyc-reasons-saved")).toBeInTheDocument();
});

it("edits labels without changing the code, then retires and restores", async () => {
  const { writes } = serve();
  open();
  fireEvent.click(await screen.findByTestId("admin-kyc-reason-edit-BLURRED"));
  expect(screen.queryByTestId("admin-kyc-reason-code")).toBeNull();
  type("admin-kyc-reason-label-en", "Unclear image");
  type("admin-kyc-reason-note", "Plainer words");
  submit();
  await closed();
  expect(writes[0]!.body).toMatchObject({ labelEn: "Unclear image", expectedVersion: 3 });

  fireEvent.click(screen.getByTestId("admin-kyc-reason-retire-BLURRED"));
  expect(screen.getByTestId("admin-kyc-reason-explain")).toHaveTextContent(
    "not offered for new decisions. Old cases still show it",
  );
  submit();
  expect(writes).toHaveLength(1);
  type("admin-kyc-reason-note", "No longer used");
  submit();
  await closed();
  expect(writes[1]).toMatchObject({
    url: "/kyc/cases/v1/reasons/BLURRED/retire",
    body: { expectedVersion: 4, reason: "No longer used" },
  });

  fireEvent.click(await screen.findByTestId("admin-kyc-reason-restore-BLURRED"));
  type("admin-kyc-reason-note", "Needed again");
  submit();
  await closed();
  expect(writes[2]!.url).toBe("/kyc/cases/v1/reasons/BLURRED/restore");
});

it("does not offer to retire the general reason", async () => {
  serve();
  server.use(
    http.get(path, () =>
      HttpResponse.json({
        items: [
          {
            code: "OTHER",
            label: "Other",
            labelEn: "Other",
            labelHi: "अन्य",
            status: "active",
            scope: "both",
            version: 1,
          },
        ],
      }),
    ),
  );
  open();
  expect(await screen.findByTestId("admin-kyc-reason-edit-OTHER")).toBeInTheDocument();
  expect(screen.queryByTestId("admin-kyc-reason-retire-OTHER")).toBeNull();
});

it("shows a duplicate code on the code field and uses a new reference next time", async () => {
  const { writes } = serve((attempt) =>
    attempt === 1
      ? HttpResponse.json({ code: "KYC_REASON_CODE_EXISTS" }, { status: 409 })
      : undefined,
  );
  open();
  await add("BLURRED");
  expect(await screen.findByText("This code is already used. Choose another.")).toBeInTheDocument();
  expect(screen.getByTestId("admin-kyc-reason-code")).toHaveAttribute("aria-invalid", "true");
  type("admin-kyc-reason-code", "TORN_PAGE");
  submit();
  await closed();
  expect(writes[1]!.body.clientRef).not.toBe(writes[0]!.body.clientRef);
});

it("keeps the reference when an attempt with an unknown result is retried", async () => {
  const { writes } = serve((attempt) =>
    attempt === 1 ? HttpResponse.json({ code: "UNAVAILABLE" }, { status: 503 }) : undefined,
  );
  open();
  await add("TORN_PAGE");
  await waitFor(() =>
    expect(screen.getByTestId("admin-kyc-reason-dialog-submit")).not.toBeDisabled(),
  );
  await waitFor(() => expect(writes).toHaveLength(1));
  submit();
  await waitFor(() => expect(writes).toHaveLength(2));
  expect(writes[1]!.body.clientRef).toBe(writes[0]!.body.clientRef);
});

it("reloads and asks for a fresh check when the version is stale", async () => {
  const { listed } = serve(() =>
    HttpResponse.json({ code: "KYC_REASON_VERSION_MISMATCH" }, { status: 409 }),
  );
  open();
  fireEvent.click(await screen.findByTestId("admin-kyc-reason-retire-BLURRED"));
  type("admin-kyc-reason-note", "No longer used");
  submit();
  expect(await screen.findByTestId("admin-kyc-reasons-stale")).toHaveTextContent("Check it again");
  await closed();
  expect(listed.length).toBeGreaterThan(1);
});

it("is neither linked nor routed without the permission", async () => {
  open(["admin.services.read"]);
  server.use(http.get(origin + "/admin/services/v1", () => HttpResponse.json([])));
  await screen.findByTestId("admin-services");
  expect(screen.queryByTestId("admin-kyc-reasons")).toBeNull();
  expect(screen.queryByRole("link", { name: "KYC rejection reasons" })).toBeNull();
});
