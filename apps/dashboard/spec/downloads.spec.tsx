import { fireEvent, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, expect, it, vi } from "vitest";
import { apiUrl, open } from "./harness";
import { Component as Downloads } from "../src/DownloadsPage";

const fileUrl = `${apiUrl}/portal/downloads/v1/10000000-0000-4000-8000-000000000001/file`;

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(URL, "createObjectURL");
  Reflect.deleteProperty(URL, "revokeObjectURL");
});

it("shows category metadata and filters by category and search text", async () => {
  await open(Downloads, { url: "/downloads", requireActive: true });
  expect(await screen.findByRole("heading", { name: "Downloads" })).toBeVisible();
  expect(await screen.findByText("Bank deposit form")).toBeVisible();
  expect(screen.getByText("Recharge guide")).toBeVisible();
  expect(screen.getAllByText(/PDF · \d+ B/)).toHaveLength(2);
  fireEvent.click(screen.getByRole("tab", { name: "Service guides" }));
  expect(screen.queryByText("Bank deposit form")).toBeNull();
  fireEvent.change(screen.getByRole("searchbox", { name: "Search downloads" }), {
    target: { value: "deposit" },
  });
  expect(screen.getByText("No downloads match your search.")).toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: "All categories" }));
  expect(screen.getByText("Bank deposit form")).toBeVisible();
  expect(screen.queryByText("Recharge guide")).toBeNull();
});

it("saves the POST response as a file and releases the object URL", async () => {
  const save = vi.fn();
  const createObjectURL = vi.fn(() => "blob:fixture");
  const revokeObjectURL = vi.fn();
  Object.assign(URL, { createObjectURL, revokeObjectURL });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    save(this.download, this.getAttribute("href"));
  });
  const send = vi.fn();
  await open(Downloads, {
    requireActive: true,
    handlers: [
      http.post(fileUrl, ({ request }) => {
        send(request.method, request.headers.get("x-requested-with"), new URL(request.url).search);
        return new HttpResponse("%PDF-1.4", { headers: { "Content-Type": "application/pdf" } });
      }),
    ],
  });
  const timeout = vi.spyOn(globalThis, "setTimeout");
  fireEvent.click(await screen.findByRole("button", { name: "Download Bank deposit form" }));
  await waitFor(() => expect(save).toHaveBeenCalledWith("Bank deposit form.pdf", "blob:fixture"));
  expect(send).toHaveBeenCalledWith("POST", "portal", "");
  expect(createObjectURL).toHaveBeenCalledWith(
    expect.objectContaining({ type: "application/pdf" }),
  );
  // Released later so the browser keeps the download name.
  const revoke = timeout.mock.calls.find(([, delay]) => delay === 30_000)?.[0] as () => void;
  timeout.mockRestore();
  expect(revokeObjectURL).not.toHaveBeenCalled();
  revoke();
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:fixture");
});

it("shows a retryable failure when the file is no longer available", async () => {
  await open(Downloads, {
    requireActive: true,
    handlers: [http.post(fileUrl, () => HttpResponse.json({ code: "NOT_FOUND" }, { status: 404 }))],
  });
  const button = await screen.findByRole("button", { name: "Download Bank deposit form" });
  fireEvent.click(button);
  expect(await screen.findByText("Unable to download this file. Try again.")).toBeVisible();
  expect(button).toBeEnabled();
});

it("shows only entitled categories and handles an empty list", async () => {
  const view = await open(Downloads, { auth: "recharge-not-enabled", requireActive: true });
  expect(await screen.findByText("Bank deposit form")).toBeVisible();
  expect(screen.queryByRole("tab", { name: "Service guides" })).toBeNull();
  view.unmount();

  await open(Downloads, { auth: "empty-list", requireActive: true });
  expect(await screen.findByText("No downloads available.")).toBeVisible();
});

it("enables category overflow controls for a long list and selects the last category", async () => {
  const categories = Array.from({ length: 8 }, (_, index) => `Category ${index + 1}`);
  await open(Downloads, {
    url: "/downloads",
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/portal/downloads/v1`, () =>
        HttpResponse.json({
          groups: categories.map((category, index) => ({
            category,
            items: [
              {
                id: `10000000-0000-4000-8000-00000000001${index}`,
                title: `Document ${index + 1}`,
                description: `Guide for ${category}`,
                service: "general",
                contentType: "application/pdf",
                size: 512,
              },
            ],
          })),
        }),
      ),
    ],
  });
  const tabs = await screen.findByTestId("downloads-categories");
  expect(tabs).toHaveClass("rd-segmented-tabs--reveal");
  const lastTab = screen.getByRole("tab", { name: "Category 8" });
  fireEvent.click(lastTab);
  expect(lastTab).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText("Document 8")).toBeVisible();
  expect(screen.queryByText("Document 1")).toBeNull();
});
