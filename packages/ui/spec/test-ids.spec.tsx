import { TableCell, TableRow } from "@mui/material";
import { act, render, screen, within } from "@testing-library/react";
import { createRef, type ReactElement } from "react";
import { expect, it, vi } from "vitest";
import {
  AadhaarField,
  ApiOutcomeDialog,
  Button,
  DataTable,
  Dialog,
  EmptyState,
  FilterBar,
  FlowStepper,
  MaskedBalance,
  OtpForm,
  OtpInput,
  PageHeader,
  PagePagination,
  Panel,
  PaymentAmountField,
  PaymentBreakdown,
  PaymentOverview,
  PinInput,
  ReceiptCard,
  ResultDialog,
  SearchSelect,
  SegmentedTabs,
  SensitiveInput,
  ServicePaymentHeader,
  ServicePaymentLayout,
  StepperForm,
  SummaryCard,
  ThemeProvider,
  TpinDialog,
} from "../src";

const onChange = vi.fn();
const testId = "example-control";
const digits = Array.from({ length: 6 }, (_, index) => `${testId}-${index}`);
const support = { requestId: "req-42", occurredAt: 0, version: "1.0.0", build: "test" };
// MUI supplies IDs on its icons and focus-trap sentinels.
const sharedIds =
  '[data-testid]:not(svg.MuiSvgIcon-root[data-testid$="Icon"], [data-testid="sentinelStart"], [data-testid="sentinelEnd"])';

const fixtures: Array<{
  name: string;
  component: (testId?: string) => ReactElement;
  tag: string;
  children?: string[];
  defaultIds?: string[];
}> = [
  { name: "Button", component: (id) => <Button testId={id}>Go</Button>, tag: "BUTTON" },
  {
    name: "AadhaarField",
    component: (id) => <AadhaarField testId={id} value="" onChange={onChange} />,
    children: [`${testId}-visibility`],
    tag: "INPUT",
  },
  {
    name: "SensitiveInput",
    component: (id) => <SensitiveInput testId={id} label="Password" />,
    children: [`${testId}-visibility`],
    tag: "INPUT",
  },
  {
    name: "PaymentAmountField",
    component: (id) => <PaymentAmountField testId={id} />,
    tag: "INPUT",
  },
  {
    name: "SearchSelect",
    component: (id) => (
      <SearchSelect
        testId={id}
        label="Bank"
        value={null}
        onChange={onChange}
        options={["Bank A"]}
        getOptionLabel={(option) => option}
        getOptionKey={(option) => option}
      />
    ),
    tag: "INPUT",
    children: [`${testId}-open`],
  },
  {
    name: "OtpInput",
    component: (id) => <OtpInput testId={id} label="Code" value="" onChange={onChange} />,
    tag: "INPUT",
    children: digits,
  },
  {
    name: "PinInput",
    component: (id) => <PinInput testId={id} label="PIN" value="" onChange={onChange} />,
    tag: "INPUT",
    children: [...digits, `${testId}-visibility`],
  },
  {
    name: "OtpForm",
    component: (id) => (
      <OtpForm
        testId={id}
        label="Code"
        submitLabel="Verify"
        otp=""
        onChange={onChange}
        onVerify={onChange}
        busy={false}
        resend={{ resendIn: 0, sendsLeft: 1, onResend: onChange }}
      />
    ),
    tag: "FORM",
    children: [`${testId}-input`, ...digits, `${testId}-submit`],
  },
  {
    name: "Dialog",
    component: (id) => (
      <Dialog open testId={id}>
        Content
      </Dialog>
    ),
    tag: "DIV",
  },
  {
    name: "ApiOutcomeDialog",
    component: (id) => (
      <ApiOutcomeDialog
        open
        testId={id}
        title="Failed"
        message="Try again"
        severity="error"
        support={support}
        onClose={onChange}
        onRetry={onChange}
        actions={[
          { id: "details", label: "विवरण", onClick: onChange },
          { label: "Help", onClick: onChange },
        ]}
      />
    ),
    tag: "DIV",
    children: [`${testId}-retry`, `${testId}-details`, `${testId}-action-1`, `${testId}-close`],
    defaultIds: [
      "support-details",
      "support-details-summary",
      "support-details-copy",
      "support-details-toggle",
    ],
  },
  {
    name: "ResultDialog",
    component: (id) => (
      <ResultDialog
        open
        testId={id}
        title="Result"
        status="success"
        actions={[{ label: "Finish", id: "finish", onClick: onChange }]}
        onClose={onChange}
      />
    ),
    tag: "DIV",
    children: [`${testId}-finish`],
  },
  {
    name: "DataTable",
    component: (id) => (
      <DataTable testId={id} title="Report" columns={["Status"]}>
        <TableRow key="first">
          <TableCell>Ready</TableCell>
        </TableRow>
        <>
          <tr key="second">
            <td>Pending</td>
          </tr>
        </>
      </DataTable>
    ),
    tag: "TABLE",
    children: [`${testId}-row-first`, `${testId}-row-second`],
  },
  { name: "FilterBar", component: (id) => <FilterBar testId={id} />, tag: "DIV" },
  { name: "Panel", component: (id) => <Panel testId={id} title="Panel" />, tag: "SECTION" },
  { name: "PageHeader", component: (id) => <PageHeader testId={id} title="Page" />, tag: "DIV" },
  {
    name: "FlowStepper",
    component: (id) => <FlowStepper testId={id} steps={["Start", "Finish"]} activeStep={0} />,
    tag: "SECTION",
    children: [`${testId}-step-0`, `${testId}-step-1`],
  },
  {
    name: "ReceiptCard",
    component: (id) => (
      <ReceiptCard
        testId={id}
        amountPaise={1000}
        rows={[{ label: "Operator reference", value: "reference-1" }]}
        transactionId="tx-1"
        completedAt="2026-12-16T00:00:00Z"
      />
    ),
    tag: "ARTICLE",
    children: [`${testId}-copy-detail-0`, `${testId}-copy-id`],
  },
  {
    name: "MaskedBalance",
    component: (id) => (
      <MaskedBalance testId={id} revealed amount={1000} onToggle={onChange} onRefresh={onChange} />
    ),
    tag: "SPAN",
    children: [`${testId}-amount`, `${testId}-toggle`, `${testId}-refresh`],
  },
  {
    name: "StepperForm",
    component: (id) => (
      <StepperForm
        testId={id}
        activeStep={1}
        onStepChange={onChange}
        onSubmit={onChange}
        submitLabel="Pay"
        busy={false}
        steps={[
          { label: "One", content: "First" },
          { label: "Two", content: "Second" },
        ]}
      />
    ),
    tag: "DIV",
    children: [`${testId}-heading`, `${testId}-back`, `${testId}-submit`],
  },
  {
    name: "StepperForm (next)",
    component: (id) => (
      <StepperForm
        testId={id}
        activeStep={0}
        onStepChange={onChange}
        onSubmit={onChange}
        submitLabel="Pay"
        busy={false}
        progress={null}
        steps={[
          { label: "One", content: "First" },
          { label: "Two", content: "Second" },
        ]}
      />
    ),
    tag: "DIV",
    children: [`${testId}-heading`, `${testId}-next`],
  },
  {
    name: "SegmentedTabs",
    component: (id) => (
      <SegmentedTabs
        testId={id}
        label="Kind"
        value="mobile"
        onChange={onChange}
        tabs={[
          { value: "mobile", label: "Mobile" },
          { value: "dth", label: "DTH" },
        ]}
      />
    ),
    tag: "DIV",
    children: [`${testId}-tab-mobile`, `${testId}-tab-dth`],
  },
  {
    name: "SummaryCard",
    component: (id) => <SummaryCard testId={id} title="Number" name="Name" onChange={onChange} />,
    tag: "SECTION",
    children: [`${testId}-change`],
  },
  {
    name: "TpinDialog",
    component: (id) => (
      <TpinDialog open testId={id} busy={false} onSubmit={onChange} onCancel={onChange} />
    ),
    tag: "DIV",
    children: [
      `${testId}-input`,
      ...digits.map((_, index) => `${testId}-input-${index}`),
      `${testId}-cancel`,
      `${testId}-confirm`,
    ],
  },
  {
    name: "PaymentOverview",
    component: (id) => <PaymentOverview testId={id} reportHref="/reports" loading={false} />,
    tag: "SECTION",
    children: [`${testId}-reports`],
  },
  {
    name: "PaymentBreakdown",
    component: (id) => <PaymentBreakdown testId={id} amount={1000} />,
    tag: "SECTION",
  },
  {
    name: "ServicePaymentHeader",
    component: (id) => (
      <ServicePaymentHeader
        testId={id}
        icon={null}
        title="Pay"
        description="Desc"
        navigation={null}
      />
    ),
    tag: "HEADER",
    children: [`${testId}-title`],
  },
  {
    name: "ServicePaymentLayout",
    component: (id) => <ServicePaymentLayout testId={id} form="Form" />,
    tag: "DIV",
  },
  {
    name: "EmptyState",
    component: (id) => (
      <EmptyState testId={id} title="Nothing" actionLabel="Retry" onAction={onChange} />
    ),
    tag: "DIV",
    children: [`${testId}-action`],
  },
  {
    name: "PagePagination",
    component: (id) => <PagePagination testId={id} page={2} onPageChange={onChange} />,
    tag: "DIV",
  },
];

it.each(fixtures)(
  "$name forwards the expected test IDs",
  ({ component, tag, children = [], defaultIds = [] }) => {
    const view = render(<ThemeProvider>{component()}</ThemeProvider>);
    expect(view.baseElement.querySelectorAll(sharedIds)).toHaveLength(defaultIds.length);
    for (const id of defaultIds) expect(screen.getByTestId(id)).toBeInTheDocument();

    view.rerender(<ThemeProvider>{component(testId)}</ThemeProvider>);
    expect(screen.getByTestId(testId).tagName).toBe(tag);
    for (const child of children) expect(screen.getByTestId(child)).toBeInTheDocument();
    expect(view.baseElement.querySelectorAll(sharedIds)).toHaveLength(
      1 + children.length + defaultIds.length,
    );
  },
);

it("keeps legacy IDs, including on a polymorphic Button with a forwarded ref", () => {
  const linkRef = createRef<HTMLAnchorElement>();
  render(
    <ThemeProvider>
      <Button href="/example" ref={linkRef} data-testid="legacy-link">
        Go
      </Button>
      <Dialog open data-testid="legacy-dialog">
        Content
      </Dialog>
      <SensitiveInput inputProps={{ "data-testid": "legacy-input" }} />
      <PaymentAmountField testId="amount-input" inputProps={{ "data-testid": "legacy-amount" }} />
      <DataTable testId="example-table" title="Report" columns={["Status"]}>
        <TableRow key="first" data-testid="legacy-row">
          <TableCell>Ready</TableCell>
        </TableRow>
      </DataTable>
    </ThemeProvider>,
  );
  expect(linkRef.current).toBe(screen.getByTestId("legacy-link"));
  expect(linkRef.current).toHaveAttribute("href", "/example");
  expect(within(screen.getByTestId("legacy-dialog")).getByRole("dialog")).toBeVisible();
  expect(screen.getByTestId("legacy-input").tagName).toBe("INPUT");
  expect(screen.getByTestId("legacy-input-visibility")).toBeVisible();
  expect(screen.queryByTestId("legacy-amount")).toBeNull();
  expect(screen.getByTestId("amount-input").tagName).toBe("INPUT");
  expect(screen.getByTestId("legacy-row").tagName).toBe("TR");
});

it("keeps outcome action IDs stable when retry becomes enabled", () => {
  vi.useFakeTimers();
  try {
    render(
      <ThemeProvider>
        <ApiOutcomeDialog
          open
          testId={testId}
          severity="error"
          title="Failed"
          message="Try again"
          support={support}
          onClose={onChange}
          onRetry={onChange}
          retryAt={Date.now() + 1000}
          actions={[{ label: "Help", onClick: onChange }]}
        />
      </ThemeProvider>,
    );
    const dialog = screen.getByRole("alertdialog");
    expect(screen.getByTestId(testId)).toBe(dialog);
    expect(within(dialog).getByTestId(`${testId}-retry`)).toBeDisabled();
    expect(within(dialog).getByTestId(`${testId}-action-0`)).toHaveTextContent("Help");
    act(() => vi.advanceTimersByTime(1000));
    expect(within(dialog).getByTestId(`${testId}-retry`)).toBeEnabled();
    expect(within(dialog).getByTestId(`${testId}-action-0`)).toHaveTextContent("Help");
  } finally {
    vi.useRealTimers();
  }
});
