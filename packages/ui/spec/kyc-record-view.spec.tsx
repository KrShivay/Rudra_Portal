import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Blob as NodeBlob } from "node:buffer";
import { expect, it, vi } from "vitest";
import { KycRecordView, ThemeProvider, type KycRecordData } from "../src/index";

const createObjectURL = vi.fn((_blob: Blob) => "blob:fixture");
const revokeObjectURL = vi.fn();
Object.assign(URL, { createObjectURL, revokeObjectURL });

const document = (over: Partial<KycRecordData["documents"][number]>) => ({
  documentId: "dabcdef0123456789abc",
  type: "anything",
  label: "Anything",
  contentType: "image/png",
  sizeBytes: 2048,
  uploadedAt: "2026-01-10T09:30:00Z",
  status: "accepted" as const,
  reason: null,
  ...over,
});
const record: KycRecordData = {
  captured: [
    {
      key: "brand_new_section",
      title: "A section the portal never heard of",
      fields: [
        { key: "x", label: "Odd field", value: "XXXX1234", masked: true },
        { key: "y", label: "Empty field", value: "", masked: false },
      ],
    },
  ],
  documents: [
    document({ documentId: "dimage0000000000001", label: "Selfie" }),
    document({
      documentId: "dpdf000000000000001",
      label: "Contract",
      contentType: "application/pdf",
      status: "rejected",
      reason: "Unsigned",
    }),
    document({
      documentId: "dzip000000000000001",
      label: "Bundle",
      contentType: "application/zip",
      status: "pending",
    }),
  ],
};

function show(
  loadDocument = vi.fn(
    async (_documentId: string) =>
      new NodeBlob(["%PDF-1.4"], { type: "application/octet-stream" }) as Blob,
  ),
) {
  render(
    <ThemeProvider>
      <KycRecordView record={record} loadDocument={loadDocument} />
    </ThemeProvider>,
  );
  return loadDocument;
}

it("renders unknown sections and masked values from the data alone", () => {
  show();
  expect(screen.getByText("A section the portal never heard of")).toBeVisible();
  expect(screen.getByText("Odd field")).toBeVisible();
  expect(screen.getByText("XXXX1234")).toBeVisible();
  expect(screen.getByText("—")).toBeVisible();
});

it("loads images at once, PDFs on demand, and offers only download for other types", async () => {
  const load = show();
  expect(await screen.findByRole("img", { name: "Selfie" })).toBeVisible();
  expect(load).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Unsigned")).toBeVisible();
  expect(screen.queryByRole("button", { name: "View Bundle" })).toBeNull();
  expect(screen.getByRole("button", { name: "Download Bundle" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "View Contract" }));
  const viewer = await screen.findByTitle("Contract (PDF)");
  expect(viewer).toHaveAttribute("src", "blob:fixture#toolbar=0&navpanes=0&scrollbar=0&view=FitH");
  expect(viewer).not.toHaveAttribute("sandbox");
  expect(createObjectURL).toHaveBeenLastCalledWith(
    expect.objectContaining({ type: "application/pdf" }),
  );
  expect(load).toHaveBeenCalledTimes(2);
  fireEvent.click(screen.getByRole("button", { name: "Hide Contract" }));
  expect(screen.queryByTitle("Contract (PDF)")).toBeNull();
  expect(revokeObjectURL).toHaveBeenCalledWith("blob:fixture");
});

it("keeps download available when a document advertised as PDF has invalid bytes", async () => {
  show(vi.fn(async () => new NodeBlob(["<html>"], { type: "application/pdf" }) as Blob));
  fireEvent.click(screen.getByRole("button", { name: "View Contract" }));
  expect(await screen.findByText("This document cannot be previewed.")).toBeVisible();
  expect(screen.queryByTitle("Contract (PDF)")).toBeNull();
  expect(screen.getByRole("button", { name: "Download Contract" })).toBeEnabled();
});

it("tells the user when a document cannot be loaded", async () => {
  show(vi.fn(async () => Promise.reject(new Error("nope"))));
  await waitFor(() => expect(screen.getByRole("alert")).toBeVisible());
  expect(screen.getByText("This document could not be loaded.")).toBeVisible();
});
