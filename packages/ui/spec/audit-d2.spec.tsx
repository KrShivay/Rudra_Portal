import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import {
  PaymentAmountField,
  PaymentBreakdown,
  PaymentOverview,
  StepperForm,
  SegmentedTabs,
  ServicePaymentHeader,
  ThemeProvider,
} from "../src";

it("keeps default tab rendering and opts into wrapped, discoverable options", () => {
  const change = vi.fn();
  const tabs = [
    { value: "today", label: "Today" },
    { value: "month", label: "Previous calendar month" },
  ];
  const { rerender } = render(
    <ThemeProvider>
      <SegmentedTabs label="Date range" value="today" onChange={change} tabs={tabs} />
    </ThemeProvider>,
  );
  expect(screen.getByRole("tab", { name: "Previous calendar month" })).not.toHaveClass(
    "MuiTab-wrapped",
  );
  rerender(
    <ThemeProvider>
      <SegmentedTabs revealOptions label="Date range" value="today" onChange={change} tabs={tabs} />
    </ThemeProvider>,
  );
  const month = screen.getByRole("tab", { name: "Previous calendar month" });
  expect(month).toHaveClass("MuiTab-wrapped");
  fireEvent.click(month);
  expect(change).toHaveBeenCalledWith("month");
});

it("wraps service descriptions and keeps wallet impact at entry and review", () => {
  render(
    <ThemeProvider>
      <ServicePaymentHeader
        icon={null}
        title="Transfer"
        description="A description long enough to wrap on a narrow phone"
        navigation={null}
      />
      <PaymentAmountField value="100" available={125000} />
      <PaymentBreakdown amount={10200} />
      <PaymentOverview
        amount={10200}
        balance={{ available: 125000, held: 100 }}
        loading={false}
        reportHref="/reports"
      />
    </ThemeProvider>,
  );
  expect(screen.getByText("A description long enough to wrap on a narrow phone")).not.toHaveStyle({
    whiteSpace: "nowrap",
  });
  expect(screen.getByText(/Available to spend/)).toHaveTextContent("Available to spend ₹ ••••");
  expect(screen.getByText("Wallet debit").parentElement).toHaveTextContent("₹102.00");
  expect(screen.queryByText(/After this payment/)).toBeNull();
  expect(screen.queryByText("₹1,250.00")).toBeNull();
  expect(screen.queryByText("Wallet balance")).toBeNull();
  expect(screen.queryByText(/Held/)).toBeNull();
  expect(screen.getByRole("link", { name: "View reports" })).toHaveAttribute("href", "/reports");
  const amountInput = screen.getByLabelText("Amount (₹)");
  const outlinedRoot = amountInput.closest(".MuiOutlinedInput-root");
  expect(outlinedRoot).not.toHaveStyle({ fontSize: "2rem" });
  expect(amountInput).toHaveStyle({ fontWeight: 700 });
});

it("caps the ordinary form column and puts wrapping labels above their inputs", () => {
  render(
    <ThemeProvider>
      <StepperForm
        activeStep={0}
        onStepChange={() => {}}
        onSubmit={() => {}}
        submitLabel="Continue"
        busy={false}
        steps={[
          {
            label: "Customer",
            content: (
              <PaymentAmountField
                label="An amount label that needs more than one line on a narrow phone"
                value=""
              />
            ),
          },
        ]}
      />
    </ThemeProvider>,
  );
  const input = screen.getByLabelText(
    "An amount label that needs more than one line on a narrow phone",
  );
  expect(input.closest("section")).toHaveStyle({ maxWidth: "560px", width: "100%" });
});

it("UX-4.49 supports opt-in prominent wrapped tabs with icons without changing default tabs", () => {
  const change = vi.fn();
  const tabs = [
    { value: "prepaid", label: "Prepaid", icon: <span data-testid="icon-prepaid" /> },
    { value: "postpaid", label: "Postpaid", icon: <span data-testid="icon-postpaid" /> },
  ];
  const { rerender } = render(
    <ThemeProvider>
      <SegmentedTabs
        testId="recharge-tabs"
        label="Recharge type"
        value="prepaid"
        onChange={change}
        tabs={tabs}
      />
    </ThemeProvider>,
  );
  expect(screen.getByTestId("recharge-tabs")).not.toHaveClass("rd-segmented-tabs--prominent");
  rerender(
    <ThemeProvider>
      <SegmentedTabs
        testId="recharge-tabs"
        prominent
        wrap
        label="Recharge type"
        value="prepaid"
        onChange={change}
        tabs={tabs}
      />
    </ThemeProvider>,
  );
  expect(screen.getByTestId("recharge-tabs")).toHaveClass("rd-segmented-tabs--prominent");
  // Computed styles: the theme's own segmented tab rules must not win.
  expect(screen.getByTestId("recharge-tabs-tab-prepaid")).toHaveStyle({
    backgroundColor: "var(--rd-fx-brand-soft)",
    minHeight: "44px",
  });
  expect(screen.getByTestId("icon-prepaid")).toBeInTheDocument();
  expect(screen.getByTestId("icon-postpaid")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "Postpaid" }));
  expect(change).toHaveBeenCalledWith("postpaid");
});
