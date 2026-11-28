import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { BRAND } from "@rd/tokens";
import { ReceiptCard, ThemeProvider } from "../src/index";

it("renders an inline brand mark, payment details and the completion time in IST", () => {
  const completedAt = "2026-11-18T18:45:00Z";
  render(
    <ThemeProvider>
      <ReceiptCard
        title="Payment receipt"
        amountPaise={12550}
        rows={[
          { label: "Mobile number", value: "••••3210" },
          { label: "Operator reference", value: "OP-123" },
        ]}
        transactionId="txn-456"
        completedAt={completedAt}
      />
    </ThemeProvider>,
  );

  const article = screen.getByRole("article", { name: "Payment receipt" });
  const receipt = within(article);
  expect(receipt.getByText(BRAND.name)).toBeVisible();
  expect(article.querySelector('span[aria-hidden="true"] svg')).toBeInTheDocument();
  expect(article.querySelector("img")).toBeNull();
  expect(receipt.getByText("₹125.50")).toBeVisible();
  expect(receipt.getByText("Mobile number", { selector: "dt" })).toBeVisible();
  expect(receipt.getByText("••••3210", { selector: "dd" })).toBeVisible();
  expect(receipt.getByText("Operator reference", { selector: "dt" })).toBeVisible();
  expect(receipt.getByText("OP-123", { selector: "dd" })).toBeVisible();
  expect(receipt.getByText("Completed", { exact: true, selector: "span" })).toBeVisible();
  expect(receipt.getByText("Transaction ID", { selector: "footer dt" })).toBeVisible();
  expect(receipt.getByText("txn-456", { selector: "footer dd span" })).toHaveStyle({
    fontSize: "0.75rem",
  });
  expect(receipt.getByRole("button", { name: "Copy Transaction ID" })).toBeVisible();
  expect(
    receipt.getByText(/19 Nov 2026.*12:15\s*am IST/i, { selector: "footer time" }),
  ).toHaveAttribute("datetime", completedAt);
});
