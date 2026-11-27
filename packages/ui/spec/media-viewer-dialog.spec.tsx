import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MediaViewerDialog } from "../src";

it("opens an image, adjusts the view, resets and closes", () => {
  const close = vi.fn();
  render(<MediaViewerDialog open title="Slip" kind="image" src="blob:slip" onClose={close} />);
  expect(screen.getByRole("dialog", { name: "Slip" })).toBeVisible();
  const image = screen.getByRole("img", { name: "Slip" });
  fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
  expect(image.parentElement).toHaveStyle({ width: "150%" });
  fireEvent.click(screen.getByRole("button", { name: "Rotate right" }));
  expect(image).toHaveStyle({ transform: "rotate(90deg)" });
  fireEvent.click(screen.getByRole("button", { name: "Reset view" }));
  expect(image).toHaveStyle({ transform: "rotate(0deg)" });
  expect(image.parentElement).toHaveStyle({ width: "100%" });
  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(close).toHaveBeenCalledTimes(1);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(close).toHaveBeenCalledTimes(2);
});

it("renders PDFs in an iframe", () => {
  render(<MediaViewerDialog open title="PDF" kind="pdf" src="blob:pdf" onClose={() => {}} />);
  expect(screen.getByTitle("PDF").tagName).toBe("IFRAME");
});
