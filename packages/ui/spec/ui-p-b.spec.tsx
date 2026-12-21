import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import {
  Button,
  Dialog,
  EmptyState,
  PaginationBar,
  StepperForm,
  ThemeProvider,
  formatDate,
  formatDateTime,
  statusLabel,
} from "../src/index";

it("Dialog ignores backdrop click and Escape and still closes from a button", () => {
  const onClose = vi.fn();
  render(
    <ThemeProvider>
      <Dialog open onClose={onClose} aria-labelledby="dlg-title">
        <h2 id="dlg-title">Confirm</h2>
        <Button onClick={onClose}>Close</Button>
      </Dialog>
    </ThemeProvider>,
  );

  const dialog = screen.getByRole("dialog", { name: "Confirm" });
  fireEvent.keyDown(dialog, { key: "Escape" });
  const backdrop = document.querySelector(".MuiBackdrop-root");
  if (backdrop) fireEvent.click(backdrop);
  expect(onClose).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Close" }));
  expect(onClose).toHaveBeenCalledOnce();
});

it("formats IST date and date-time consistently even near UTC midnight", () => {
  // 2026-12-10T18:35:00Z is 2026-12-11T00:05:00+05:30 in IST
  const nearMidnight = "2026-12-10T18:35:00Z";
  expect(formatDate(nearMidnight)).toBe("11 Dec 2026");
  expect(formatDateTime(nearMidnight)).toMatch(/^11 Dec 2026, 12:05\s*am IST$/i);

  const midday = "2026-12-11T05:34:00Z";
  expect(formatDate(midday)).toBe("11 Dec 2026");
  expect(formatDateTime(midday)).toMatch(/^11 Dec 2026, 11:04\s*am IST$/i);
});

it.each([
  ["active", "Active"],
  ["Active", "Active"],
  ["inactive", "Inactive"],
  ["success", "Success"],
  ["successful", "Success"],
  ["pending", "Pending"],
  ["failed", "Failed"],
  ["unknown", "Unknown"],
  ["something-new", "Unknown"],
  [undefined, "Unknown"],
])("statusLabel normalizes %s to %s", (input, expected) => {
  expect(statusLabel(input)).toBe(expected);
});

it("PaginationBar shows range text, disables ends, and triggers page changes", () => {
  const onPageChange = vi.fn();
  const { rerender } = render(
    <ThemeProvider>
      <PaginationBar page={0} rowsPerPage={25} total={312} onPageChange={onPageChange} />
    </ThemeProvider>,
  );
  expect(screen.getByText("1–25 of 312")).toBeVisible();
  const prev = screen.getByRole("button", { name: "Previous page" });
  const next = screen.getByRole("button", { name: "Next page" });
  expect(prev).toBeDisabled();
  expect(next).toBeEnabled();
  fireEvent.click(next);
  expect(onPageChange).toHaveBeenCalledWith(1);

  rerender(
    <ThemeProvider>
      <PaginationBar page={12} rowsPerPage={25} total={312} onPageChange={onPageChange} />
    </ThemeProvider>,
  );
  expect(screen.getByText("301–312 of 312")).toBeVisible();
  expect(screen.getByRole("button", { name: "Previous page" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Next page" })).toBeDisabled();
});

it("PaginationBar accepts a range and navigation flags without a total", () => {
  const onPageChange = vi.fn();
  render(
    <ThemeProvider>
      <PaginationBar
        testId="example-pagination"
        page={1}
        rowsPerPage={25}
        rangeLabel="26–40"
        hasPrevious={false}
        hasNext
        onPageChange={onPageChange}
        onRowsPerPageChange={vi.fn()}
      />
    </ThemeProvider>,
  );
  expect(screen.getByText("26–40")).toBeVisible();
  expect(screen.getByTestId("example-pagination")).toBeVisible();
  expect(screen.getByTestId("example-pagination-size")).toBeVisible();
  expect(screen.getByTestId("example-pagination-previous")).toBeDisabled();
  expect(screen.getByRole("button", { name: "Previous page" })).toBeDisabled();
  const next = screen.getByTestId("example-pagination-next");
  expect(next).toBeEnabled();
  fireEvent.click(next);
  expect(onPageChange).toHaveBeenCalledWith(2);
});

it("StepperForm supports a custom busyLabel", () => {
  render(
    <ThemeProvider>
      <StepperForm
        steps={[{ label: "Details", content: <div /> }]}
        activeStep={0}
        onStepChange={() => {}}
        onSubmit={() => {}}
        submitLabel="Submit"
        busy
        busyLabel="Saving…"
      />
    </ThemeProvider>,
  );
  expect(screen.getByRole("button", { name: "Saving…", busy: true })).toBeDisabled();
});

it("EmptyState renders description and optional action button", () => {
  const onAction = vi.fn();
  render(
    <ThemeProvider>
      <EmptyState
        title="No beneficiaries yet"
        description="Add a beneficiary to start transferring."
        actionLabel="Add beneficiary"
        onAction={onAction}
      />
    </ThemeProvider>,
  );
  expect(screen.getByText("No beneficiaries yet")).toBeVisible();
  expect(screen.getByText("Add a beneficiary to start transferring.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Add beneficiary" }));
  expect(onAction).toHaveBeenCalledOnce();
});
