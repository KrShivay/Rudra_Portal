import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Blob as NodeBlob, File as NodeFile } from "node:buffer";
import { afterEach, expect, it, vi } from "vitest";
import { http, HttpResponse } from "msw";
import { setLanguage } from "@rd/ui";
import { apiUrl, open } from "./harness";
import { Component as ProfilePage } from "../src/ProfilePage";
import { Component as DetailsPage } from "../src/ProfileDetailsPage";
import { Component as IibfPage } from "../src/IibfPage";
import { Component as ReferralsPage } from "../src/ReferralsPage";
import { Component as TermsPage } from "../src/ProfileTermsPage";
import { Component as PrintPage } from "../src/ProfilePrintPage";

// Node's File works with fetch and Blob.arrayBuffer; jsdom's does not.
const File = NodeFile as unknown as typeof globalThis.File;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const pdfBytes = () => new TextEncoder().encode("%PDF-1.4\n%%EOF\n");

it("links from Profile to every profile section", async () => {
  await open(ProfilePage, { url: "/profile", requireActive: true });
  expect(await screen.findByText("Agent code")).toBeVisible();
  expect(screen.getByText("10000001")).toBeVisible();
  for (const [name, href] of [
    ["My details", "/profile/details"],
    ["IIBF certificate", "/profile/iibf"],
    ["Referrals", "/profile/referrals"],
    ["Terms and conditions", "/profile/terms"],
    ["Print profile", "/profile/print"],
  ]) {
    expect(await screen.findByRole("link", { name })).toHaveAttribute("href", href);
  }
});

it("fills the location from the PIN code and saves details", async () => {
  await open(DetailsPage, { url: "/profile/details", requireActive: true });
  fireEvent.change(await screen.findByLabelText(/Business or shop name/), {
    target: { value: "Fixture Traders" },
  });
  fireEvent.change(screen.getByLabelText(/Address line 1/), {
    target: { value: "12 Market Road" },
  });
  fireEvent.change(screen.getByLabelText(/PIN code/), { target: { value: "999999" } });
  expect(await screen.findByText("We could not find this PIN code.")).toBeVisible();
  fireEvent.change(screen.getByLabelText(/PIN code/), { target: { value: "110001" } });
  const select = await screen.findByRole("button", { name: /Post office/ });
  await waitFor(() => expect(select).not.toHaveAttribute("aria-disabled", "true"));
  fireEvent.mouseDown(select);
  fireEvent.click(await screen.findByRole("option", { name: "Parliament Street" }));
  expect(screen.getByLabelText("District")).toHaveValue("New Delhi");
  expect(screen.getByLabelText("State")).toHaveValue("Delhi");
  fireEvent.click(screen.getByRole("button", { name: "Save details" }));
  expect(await screen.findByText("Details saved.")).toBeVisible();
  expect(screen.getByText(/IST$/)).toBeVisible();
});

it("blocks saving incomplete details with field messages", async () => {
  await open(DetailsPage, { url: "/profile/details", requireActive: true });
  fireEvent.click(await screen.findByRole("button", { name: "Save details" }));
  expect(await screen.findByText("Enter at least 2 characters.")).toBeVisible();
  expect(screen.getByText("Enter a 6 digit PIN code.")).toBeVisible();
  expect(screen.queryByText("Details saved.")).toBeNull();
});

it("uses the dashboard Hindi catalogue after changing the portal language", async () => {
  await open(DetailsPage, { url: "/profile/details", requireActive: true });
  const save = await screen.findByRole("button", { name: "Save details" });
  act(() => setLanguage("hi"));
  try {
    fireEvent.click(save);
    expect(await screen.findByText("कम से कम 2 अक्षर दर्ज करें।")).toBeVisible();
    expect(screen.getByText("6 अंकों का पिन कोड दर्ज करें।")).toBeVisible();
  } finally {
    act(() => setLanguage("en"));
  }
});

it("checks the certificate file, uploads it and previews it", async () => {
  // jsdom does not implement object URLs.
  vi.stubGlobal("Blob", NodeBlob);
  vi.stubGlobal(
    "URL",
    Object.assign(URL, {
      createObjectURL: vi.fn(() => "blob:fixture-certificate"),
      revokeObjectURL: vi.fn(),
    }),
  );
  await open(IibfPage, { url: "/profile/iibf", requireActive: true });
  expect(await screen.findByText("Not uploaded")).toBeVisible();
  const input = screen.getByLabelText("IIBF certificate file");
  const upload = screen.getByRole("button", { name: "Upload certificate" });
  expect(upload).toBeDisabled();

  fireEvent.change(input, {
    target: { files: [new File(["x"], "note.txt", { type: "text/plain" })] },
  });
  expect(await screen.findByText("Upload a PNG, JPEG or PDF file.")).toBeVisible();
  fireEvent.change(input, {
    target: { files: [new File(["<html>"], "fake.pdf", { type: "application/pdf" })] },
  });
  expect(await screen.findByText("The file contents do not match its type.")).toBeVisible();
  expect(upload).toBeDisabled();

  fireEvent.change(input, {
    target: { files: [new File([pdfBytes()], "certificate.pdf", { type: "application/pdf" })] },
  });
  await waitFor(() => expect(upload).toBeEnabled());
  fireEvent.click(upload);
  expect(await screen.findByText("Certificate uploaded. It is pending review.")).toBeVisible();
  expect(await screen.findByText("Pending review")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "View certificate" }));
  const dialog = within(await screen.findByRole("dialog", { name: "IIBF certificate" }));
  const viewer = dialog.getByTitle("Uploaded IIBF certificate");
  expect(viewer).toHaveAttribute(
    "src",
    "blob:fixture-certificate#toolbar=0&navpanes=0&scrollbar=0&view=FitH",
  );
  expect(viewer).not.toHaveAttribute("sandbox");
  expect(dialog.getByRole("link", { name: "Download" })).toHaveAttribute(
    "download",
    "iibf-certificate.pdf",
  );
  fireEvent.click(dialog.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fixture-certificate"));
});

it.each([true, false])(
  "checks PDF bytes independently of the response type (valid: %s)",
  async (valid) => {
    vi.stubGlobal("Blob", NodeBlob);
    const createObjectURL = vi.fn((_blob: Blob) => "blob:download");
    Object.assign(URL, { createObjectURL, revokeObjectURL: vi.fn() });
    await open(IibfPage, {
      url: "/profile/iibf",
      requireActive: true,
      handlers: [
        http.get(`${apiUrl}/portal/profile/v1/me/profile/iibf`, () =>
          HttpResponse.json({ status: "approved", contentType: "application/pdf" }),
        ),
        http.get(
          `${apiUrl}/portal/profile/v1/me/profile/iibf/file`,
          () =>
            new HttpResponse(valid ? pdfBytes() : "<html>Incorrect file</html>", {
              headers: { "Content-Type": valid ? "application/octet-stream" : "application/pdf" },
            }),
        ),
      ],
    });
    fireEvent.click(await screen.findByRole("button", { name: "View certificate" }));
    const dialog = within(await screen.findByRole("dialog", { name: "IIBF certificate" }));
    expect(await dialog.findByRole("link", { name: "Download" })).toHaveAttribute(
      "href",
      "blob:download",
    );
    expect(createObjectURL.mock.calls[0]?.[0].type).toBe(
      valid ? "application/pdf" : "application/octet-stream",
    );
    if (valid) {
      expect(dialog.getByTitle("Uploaded IIBF certificate")).not.toHaveAttribute("sandbox");
    } else {
      expect(dialog.queryByTitle("Uploaded IIBF certificate")).toBeNull();
      expect(dialog.getByText("This certificate cannot be previewed.")).toBeVisible();
    }
  },
);

it("shows why a certificate was rejected", async () => {
  await open(IibfPage, {
    url: "/profile/iibf",
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/portal/profile/v1/me/profile/iibf`, () =>
        HttpResponse.json({
          status: "rejected",
          contentType: "application/pdf",
          size: 20,
          uploadedAt: "2026-11-21T05:00:00Z",
          reviewReason: "Image is blurred",
        }),
      ),
    ],
  });
  expect(
    await screen.findByText("Rejected: Image is blurred. Upload a new certificate."),
  ).toBeVisible();
});

it("shows the referral code, the referred agents and masks their mobile numbers", async () => {
  await open(ReferralsPage, { url: "/profile/referrals", requireActive: true });
  expect(await screen.findByLabelText("Referral code")).toHaveTextContent("K7M2Q9XD");
  const table = within(await screen.findByRole("table", { name: "Referred agents" }));
  expect(table.getByText("Fictional Referral One")).toBeVisible();
  expect(table.getByText("••••••1111")).toBeVisible();
  expect(table.getAllByText(/ IST$/)).toHaveLength(2);
  expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
});

it("records the acceptance of each document", async () => {
  await open(TermsPage, { url: "/profile/terms", requireActive: true });
  // The terms of use are accepted at sign-in.
  const accept = await screen.findByRole("button", { name: "Accept referral terms" });
  expect(screen.queryByRole("button", { name: "Accept terms of use" })).toBeNull();
  expect(screen.getAllByText("Not accepted")).toHaveLength(1);
  fireEvent.click(accept);
  await waitFor(() => expect(screen.getAllByText(/Accepted on .* IST\./)).toHaveLength(2));
  expect(screen.queryByRole("button", { name: "Accept referral terms" })).toBeNull();
});

it("prints a one page profile sheet", async () => {
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  await open(PrintPage, { url: "/profile/print", requireActive: true });
  expect(await screen.findByText("Agent profile: Fictional Agent")).toBeVisible();
  expect(screen.getByText("IIBF certificate")).toBeVisible();
  expect(screen.getByText("K7M2Q9XD")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Print" }));
  expect(print).toHaveBeenCalledOnce();
});

it("shows all required profile field errors on empty submit, focuses first field, and maps server fieldErrors", async () => {
  const details = {
    ownerName: "Fictional Agent",
    mobileLast4: "3210",
    businessName: "",
    email: null,
    address: { line1: "", line2: null, pinCode: "", postOffice: "" },
    updatedAt: null,
  };
  await open(DetailsPage, {
    url: "/profile/details",
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/portal/profile/v1/me/profile/details`, () => HttpResponse.json(details)),
      http.put(`${apiUrl}/portal/profile/v1/me/profile/details`, () =>
        HttpResponse.json(
          {
            code: "VALIDATION_ERROR",
            detail: "Check the form fields.",
            fieldErrors: { line1: "Address line 1 is incomplete" },
          },
          { status: 422 },
        ),
      ),
    ],
  });
  const businessInput = await screen.findByLabelText(/Business or shop name/);
  fireEvent.click(screen.getByRole("button", { name: "Save details" }));
  expect(await screen.findByText("Enter at least 2 characters.")).toBeVisible();
  expect(screen.getByText("Enter at least 3 characters.")).toBeVisible();
  expect(screen.getByText("Enter a 6 digit PIN code.")).toBeVisible();
  expect(document.activeElement).toBe(businessInput);
});

it("distinguishes loading, empty and failed postal lookups and keeps typed address on retry", async () => {
  let attempt = 0;
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await open(DetailsPage, {
    url: "/profile/details",
    requireActive: true,
    handlers: [
      http.get(`${apiUrl}/portal/profile/v1/me/profile/postal/:pinCode`, async ({ params }) => {
        if (params.pinCode === "222222") {
          return HttpResponse.json({ pinCode: "222222", offices: [] });
        }
        attempt += 1;
        if (attempt === 1) {
          await hold;
          return HttpResponse.json({ code: "SERVICE_UNAVAILABLE" }, { status: 503 });
        }
        return HttpResponse.json({
          pinCode: "110001",
          offices: [{ postOffice: "Parliament Street", district: "New Delhi", state: "Delhi" }],
        });
      }),
    ],
  });
  const business = await screen.findByLabelText(/Business or shop name/);
  const line1 = screen.getByLabelText(/Address line 1/);
  const pin = screen.getByLabelText(/PIN code/);
  fireEvent.change(business, { target: { value: "Fixture Traders" } });
  fireEvent.change(line1, { target: { value: "12 Market Road" } });
  fireEvent.change(pin, { target: { value: "110001" } });

  expect((await screen.findAllByText("Checking PIN code…")).length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "Save details" }));
  expect(await screen.findByText("Wait for the PIN code lookup to finish.")).toBeVisible();
  expect(screen.queryByText("Choose a post office.")).toBeNull();

  release();
  expect(await screen.findByText("Could not look up this PIN code. Try again.")).toBeVisible();
  expect(screen.queryByText("We could not find this PIN code.")).toBeNull();
  expect(line1).toHaveValue("12 Market Road");
  expect(business).toHaveValue("Fixture Traders");
  expect(pin).toHaveValue("110001");

  fireEvent.click(screen.getByTestId("profile-details-pin-retry"));
  const select = await screen.findByRole("button", { name: /Post office/ });
  await waitFor(() => expect(select).not.toHaveAttribute("aria-disabled", "true"));
  expect(line1).toHaveValue("12 Market Road");
  expect(business).toHaveValue("Fixture Traders");

  fireEvent.change(pin, { target: { value: "222222" } });
  expect(await screen.findByText("We could not find this PIN code.")).toBeVisible();
  expect(screen.queryByTestId("profile-details-pin-retry")).toBeNull();
});
