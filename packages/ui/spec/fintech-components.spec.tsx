import { useState } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import {
  CommandPalette,
  CopyButton,
  KeyValueList,
  PageHeader,
  Panel,
  ResendTimer,
  SegmentedTabs,
  ServicePaymentHeader,
  setLanguage,
  StatCard,
  StatusBadge,
  ThemeProvider,
  useCommandShortcut,
} from "../src/index";

it("lays out page and panel content with their navigation and action slots", () => {
  render(
    <ThemeProvider>
      <PageHeader
        title="Overview"
        subtitle="Transactions today"
        status={<StatusBadge status="success" label="Active" />}
        breadcrumbs={
          <nav aria-label="Breadcrumbs">
            <a href="/">Home</a>
          </nav>
        }
        actions={<button>Export</button>}
        tabs={<span>Service tabs</span>}
      />
      <Panel title="Volume" description="Past week" actions={<button>Choose dates</button>} dense>
        Chart content
      </Panel>
    </ThemeProvider>,
  );
  expect(screen.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible();
  expect(screen.getByText("Active")).toBeVisible();
  expect(screen.getByText("Transactions today")).toBeVisible();
  expect(screen.getByRole("navigation", { name: "Breadcrumbs" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Export" })).toBeVisible();
  expect(screen.getByText("Service tabs")).toBeVisible();
  const panel = within(screen.getByRole("region", { name: "Volume" }));
  expect(panel.getByText("Past week")).toBeVisible();
  expect(panel.getByRole("button", { name: "Choose dates" })).toBeVisible();
  expect(panel.getByText("Chart content")).toBeVisible();
});

it("renders a KPI with a delta, chart and action, and hides stale values while loading", () => {
  const { rerender } = render(
    <ThemeProvider>
      <StatCard
        label="Volume"
        value="₹1,20,000"
        caption="Last 7 days"
        delta={{ value: "12%", direction: "up", label: "vs yesterday" }}
        sparkline={[10, 20, 30]}
        actionLink={{ href: "/reports", label: "See reports" }}
      />
    </ThemeProvider>,
  );
  expect(screen.getByText("₹1,20,000")).toBeVisible();
  expect(screen.getByText("↑ 12% vs yesterday")).toBeVisible();
  expect(screen.getByText("Last 7 days")).toBeVisible();
  expect(screen.getByRole("img", { name: /Volume trend/ })).toBeVisible();
  expect(screen.getByRole("link", { name: "See reports" })).toHaveAttribute("href", "/reports");
  rerender(
    <ThemeProvider>
      <StatCard label="Volume" value="₹1,20,000" loading />
    </ThemeProvider>,
  );
  expect(screen.getByRole("heading", { name: "Volume" }).closest("[aria-busy=true]")).toBeVisible();
  expect(screen.queryByText("₹1,20,000")).not.toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
});

it.each([
  ["success", "Success"],
  ["pending", "Pending"],
  ["failed", "Failed"],
  ["reversed", "Reversed"],
  ["info", "Info"],
  ["neutral", "Neutral"],
] as const)("renders readable text for %s status", (status, text) => {
  render(
    <ThemeProvider>
      <StatusBadge status={status} />
    </ThemeProvider>,
  );
  expect(screen.getByText(text)).toBeVisible();
});

it("copies only configured receipt rows and announces success or failure", async () => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error());
  vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { clipboard: { writeText } }));
  try {
    const { container } = render(
      <ThemeProvider>
        <KeyValueList
          rows={[
            { label: "ID", value: "ref-01", copyText: "ref-01" },
            { label: "Fee", value: "₹25" },
          ]}
        />
        <CopyButton label="Copy account" text="123456" />
      </ThemeProvider>,
    );
    expect(screen.getByText("ID", { selector: "dt" })).toBeVisible();
    expect(screen.getByText("ID", { selector: "dt" })).toHaveStyle({ fontWeight: "600" });
    expect(screen.getByText("₹25", { selector: "dd" })).toBeVisible();
    expect(screen.getByText("₹25", { selector: "dd" })).toHaveStyle({
      fontWeight: "400",
      textAlign: "start",
    });
    expect(screen.queryByRole("button", { name: "Copy Fee" })).not.toBeInTheDocument();
    const copyButton = screen.getByRole("button", { name: "Copy ID" });
    expect(copyButton).toHaveClass("MuiIconButton-root");
    expect(copyButton).not.toHaveTextContent("Copy");
    await act(async () => fireEvent.click(copyButton));
    expect(writeText).toHaveBeenNthCalledWith(1, "ref-01");
    const live = [...container.querySelectorAll('[aria-live="polite"]')];
    expect(live[0]).toHaveTextContent("Copied to clipboard");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy account" })));
    expect(writeText).toHaveBeenNthCalledWith(2, "123456");
    expect(live[1]).toHaveTextContent("Could not copy to clipboard");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("uses roving focus, skips disabled tabs and controls which panel is selected", () => {
  function View() {
    const [value, setValue] = useState("today");
    return (
      <ThemeProvider>
        <SegmentedTabs
          label="Activity period"
          value={value}
          onChange={setValue}
          tabs={[
            { label: "Today", value: "today", id: "today-tab", panelId: "today-panel" },
            { label: "Week", value: "week", disabled: true },
            { label: "Month", value: "month", id: "month-tab", panelId: "month-panel" },
          ]}
        />
        <section role="tabpanel" id={`${value}-panel`} aria-labelledby={`${value}-tab`}>
          Activity
        </section>
      </ThemeProvider>
    );
  }

  render(<View />);
  const tabs = within(screen.getByRole("tablist", { name: "Activity period" }));
  const today = tabs.getByRole("tab", { name: "Today", selected: true });
  const month = tabs.getByRole("tab", { name: "Month" });
  act(() => today.focus());
  fireEvent.keyDown(today, { key: "ArrowRight" });
  expect(month).toHaveFocus();
  expect(month).toHaveAttribute("aria-controls", "month-panel");
  fireEvent.click(month);
  expect(month).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tabpanel", { name: "Month" })).toBeVisible();
});

it("opens with either shortcut, selects by keyboard and requires an explicit close", () => {
  const reports = vi.fn();
  const transaction = vi.fn();
  function View() {
    const [open, setOpen] = useState(false);
    useCommandShortcut(() => setOpen(true));
    return (
      <ThemeProvider>
        <CommandPalette
          open={open}
          onClose={() => setOpen(false)}
          items={[
            { id: "reports", group: "Pages", label: "Reports", onSelect: reports },
            {
              id: "txn-01",
              group: "Transactions",
              label: "Find transaction",
              keywords: ["TXN-01"],
              onSelect: transaction,
            },
          ]}
        />
      </ThemeProvider>
    );
  }

  render(<View />);
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  const dialog = screen.getByRole("dialog", { name: "Search commands" });
  const search = within(dialog).getByRole("combobox", { name: "Search" });
  expect(search).toHaveFocus();
  expect(within(dialog).getByRole("group", { name: "Transactions" })).toBeVisible();
  fireEvent.keyDown(search, { key: "ArrowDown" });
  expect(
    within(dialog).getByRole("option", { name: "Find transaction", selected: true }),
  ).toBeVisible();
  fireEvent.keyDown(search, { key: "ArrowUp" });
  expect(within(dialog).getByRole("option", { name: "Reports", selected: true })).toBeVisible();
  fireEvent.change(search, { target: { value: "missing" } });
  expect(within(dialog).getByRole("status")).toHaveTextContent("No commands found");
  fireEvent.change(search, { target: { value: "txn-01" } });
  expect(within(dialog).queryByRole("option", { name: "Reports" })).not.toBeInTheDocument();
  fireEvent.keyDown(search, { key: "Enter" });
  expect(transaction).toHaveBeenCalledOnce();
  expect(reports).not.toHaveBeenCalled();

  fireEvent.keyDown(window, { key: "K", metaKey: true });
  const reopened = screen.getByRole("combobox", { name: "Search" });
  expect(reopened).toHaveValue("");
  fireEvent.keyDown(reopened, { key: "Escape" });
  fireEvent.click(screen.getByRole("dialog").parentElement!);
  expect(reopened).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Close search" }));
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
});

it("keeps long revealOptions tab sets nowrap and scrollable while short sets stay compact", () => {
  render(
    <ThemeProvider>
      <ServicePaymentHeader
        icon={<span>I</span>}
        title="AePS"
        description="Banking"
        navigation={
          <SegmentedTabs
            testId="long-tabs"
            revealOptions
            label="Services"
            value="withdrawal"
            onChange={() => {}}
            tabs={[
              { value: "withdrawal", label: "Cash withdrawal" },
              { value: "aadhaar_pay", label: "Aadhaar Pay" },
              { value: "today", label: "Today" },
            ]}
          />
        }
      />
      <SegmentedTabs
        testId="short-tabs"
        label="Mode"
        value="a"
        onChange={() => {}}
        tabs={[
          { value: "a", label: "Prepaid" },
          { value: "b", label: "Postpaid" },
        ]}
      />
    </ThemeProvider>,
  );
  expect(screen.getByTestId("long-tabs")).toHaveClass("rd-segmented-tabs--reveal");
  expect(screen.getByTestId("long-tabs-tab-withdrawal")).toHaveStyle({ whiteSpace: "nowrap" });
  expect(screen.getByTestId("short-tabs")).not.toHaveClass("rd-segmented-tabs--reveal");
});

it("localizes ResendTimer countdown, resend button, and limit state in English and Hindi", async () => {
  const { rerender } = render(
    <ThemeProvider>
      <ResendTimer issuedAt={Date.now()} resendIn={30} sendsLeft={2} onResend={() => {}} />
    </ThemeProvider>,
  );
  expect(screen.getByRole("timer")).toHaveTextContent(/Resend in 0:[23]\d/);
  act(() => setLanguage("hi"));
  try {
    expect(await screen.findByText(/0:[23]\d में फिर से भेजें/)).toBeVisible();
    rerender(
      <ThemeProvider>
        <ResendTimer
          issuedAt={Date.now() - 40_000}
          resendIn={30}
          sendsLeft={2}
          onResend={() => {}}
        />
      </ThemeProvider>,
    );
    expect(screen.getByRole("button", { name: "OTP फिर से भेजें" })).toBeVisible();
    rerender(
      <ThemeProvider>
        <ResendTimer issuedAt={Date.now()} resendIn={30} sendsLeft={0} onResend={() => {}} />
      </ThemeProvider>,
    );
    expect(screen.getByRole("status")).toHaveTextContent("अब और कोड नहीं भेजे जा सकते");
  } finally {
    act(() => setLanguage("en"));
  }
});
