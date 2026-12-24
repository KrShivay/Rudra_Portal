import { fireEvent, render, screen, within } from "@testing-library/react";
import AssignmentOutlined from "@mui/icons-material/AssignmentOutlined";
import GroupsOutlined from "@mui/icons-material/GroupsOutlined";
import { Button, TableCell, TableRow, TextField } from "@mui/material";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BackofficeShell,
  DataTable,
  DataTableRowActions,
  DetailDrawer,
  FilterBar,
  KeyValueList,
  PaginationBar,
  StatCard,
  StatusBadge,
  ThemeModeProvider,
  ThemeModeSwitch,
  ThemeProvider,
} from "../src/index";

function setViewportWidth(width: number) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => {
      const minMatch = /\(min-width:\s*(\d+)px\)/.exec(query);
      const min = minMatch ? Number(minMatch[1]) : 0;
      return {
        matches: width >= min,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      };
    }),
  });
}

describe("BackofficeShell", () => {
  beforeEach(() => {
    window.localStorage.clear();
    setViewportWidth(1440);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  const navGroups = [
    {
      label: "Operations",
      items: [
        {
          label: "Credit requests",
          icon: <AssignmentOutlined fontSize="small" />,
          href: "/credit/requests",
          badge: 4,
          active: true,
        },
        {
          label: "Agents",
          icon: <GroupsOutlined fontSize="small" />,
          href: "/agents",
        },
      ],
    },
  ];

  it("renders brand mark, environment badge, grouped nav, active aria-current, and staff menu", () => {
    const onSignOut = vi.fn();
    render(
      <ThemeModeProvider>
        <BackofficeShell
          productName="Back office"
          environment="LOCAL"
          navGroups={navGroups}
          searchSlot={<button type="button">Search ⌘K</button>}
          themeSwitchSlot={<ThemeModeSwitch />}
          staff={{
            name: "Asha Rao",
            role: "Operations manager",
            email: "asha@rudra.test",
            onSignOut,
          }}
        >
          <div>Main workspace</div>
        </BackofficeShell>
      </ThemeModeProvider>,
    );

    expect(screen.getByText("Back office")).toBeVisible();
    expect(screen.getByText("LOCAL")).toBeVisible();
    expect(screen.getByRole("button", { name: "Search ⌘K" })).toBeVisible();
    expect(screen.getByRole("button", { name: /Theme:/ })).toBeVisible();

    const nav = screen.getByRole("navigation", { name: "Back-office navigation" });
    const activeLink = within(nav).getByRole("link", { name: /Credit requests/ });
    expect(activeLink).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByText("4")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /Asha Rao/ }));
    expect(screen.getByText("Operations manager")).toBeVisible();
    expect(screen.getByText("asha@rudra.test")).toBeVisible();
    fireEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });

  it("toggles sidebar collapse, persists preference, and respects autoCollapse without overwriting it", () => {
    const { rerender } = render(
      <ThemeProvider>
        <BackofficeShell productName="KYC" navGroups={navGroups} storageKey="test-bo-collapse">
          <div>Queue</div>
        </BackofficeShell>
      </ThemeProvider>,
    );

    const aside = screen.getByLabelText("Sidebar");
    expect(aside).toHaveAttribute("data-collapsed", "false");

    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(aside).toHaveAttribute("data-collapsed", "true");
    expect(window.localStorage.getItem("test-bo-collapse")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(aside).toHaveAttribute("data-collapsed", "false");
    expect(window.localStorage.getItem("test-bo-collapse")).toBe("false");

    rerender(
      <ThemeProvider>
        <BackofficeShell
          productName="KYC"
          navGroups={navGroups}
          storageKey="test-bo-collapse"
          autoCollapse
        >
          <div>Case review</div>
        </BackofficeShell>
      </ThemeProvider>,
    );
    expect(screen.getByLabelText("Sidebar")).toHaveAttribute("data-collapsed", "true");
    expect(window.localStorage.getItem("test-bo-collapse")).toBe("false");
  });

  it("opens and closes mobile drawer below 1024px", () => {
    setViewportWidth(900);
    render(
      <ThemeProvider>
        <BackofficeShell productName="Back office" navGroups={navGroups}>
          <div>Mobile content</div>
        </BackofficeShell>
      </ThemeProvider>,
    );

    expect(screen.queryByLabelText("Sidebar")).not.toBeInTheDocument();
    const openBtn = screen.getByRole("button", { name: "Open navigation" });
    fireEvent.click(openBtn);
    expect(screen.getByRole("navigation", { name: "Back-office navigation" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Close navigation" }));
    expect(
      screen.queryByRole("navigation", { name: "Back-office navigation" }),
    ).not.toBeInTheDocument();
  });

  it("renders a skip link that moves focus to the main workspace", () => {
    render(
      <ThemeProvider>
        <BackofficeShell productName="Admin" navGroups={navGroups}>
          <div>Main workspace</div>
        </BackofficeShell>
      </ThemeProvider>,
    );

    const skipLink = screen.getByTestId("backoffice-skip-link");
    const main = screen.getByRole("main");
    expect(skipLink).toHaveAttribute("href", `#${main.id}`);
    expect(main).toHaveAttribute("tabindex", "-1");

    fireEvent.click(skipLink);
    expect(main).toHaveFocus();
  });
});

describe("FilterBar", () => {
  it("renders filter controls, right-aligned actions, and conditional clear button", () => {
    const onClear = vi.fn();
    const { rerender } = render(
      <ThemeProvider>
        <FilterBar
          onClear={onClear}
          hasActiveFilters={false}
          actions={<button type="button">Export</button>}
        >
          <TextField label="Search" size="small" />
        </FilterBar>
      </ThemeProvider>,
    );

    expect(screen.getByRole("search", { name: "Filters" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Export" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();

    rerender(
      <ThemeProvider>
        <FilterBar
          onClear={onClear}
          hasActiveFilters
          actions={<button type="button">Export</button>}
        >
          <TextField label="Search" size="small" />
        </FilterBar>
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});

describe("DataTable", () => {
  it("supports column minWidths, right-aligned numeric columns, compact toggle, row actions, and pagination", () => {
    const onRowClick = vi.fn();
    const onView = vi.fn();
    render(
      <ThemeProvider>
        <DataTable
          title="Credit requests"
          showCompactToggle
          filters={{
            testId: "credit-filters",
            form: { label: "Search", onSubmit: (event) => event.preventDefault() },
            children: <TextField label="Agent" size="small" />,
            actions: <Button variant="outlined">Export CSV</Button>,
          }}
          columns={[
            { label: "Submitted", minWidth: 160 },
            { label: "Amount", numeric: true, minWidth: 120 },
            { label: "Actions", align: "right", minWidth: 80 },
          ]}
          pagination={<PaginationBar page={0} rowsPerPage={20} total={34} onPageChange={vi.fn()} />}
        >
          <TableRow onClick={onRowClick}>
            <TableCell>11 Dec 2026</TableCell>
            <TableCell align="right">₹1,234.00</TableCell>
            <TableCell align="right">
              <DataTableRowActions
                actions={[
                  { label: "View details", onClick: onView },
                  { label: "Delete", tone: "danger", disabled: true, onClick: vi.fn() },
                ]}
              />
            </TableCell>
          </TableRow>
        </DataTable>
      </ThemeProvider>,
    );

    const amountHeader = screen.getByRole("columnheader", { name: "Amount" });
    expect(amountHeader).toHaveStyle({ textAlign: "right" });

    const compactBtn = screen.getByRole("button", { name: "Compact rows" });
    const search = screen.getByTestId("credit-filters-submit");
    const exportButton = screen.getByRole("button", { name: "Export CSV" });
    expect(search).toHaveClass("MuiButton-contained", "MuiButton-sizeSmall");
    expect(search.closest("form")).toContainElement(screen.getByLabelText("Agent"));
    expect(search.closest("form")).not.toContainElement(exportButton);
    expect(exportButton.parentElement).toBe(compactBtn.parentElement);
    expect(compactBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(compactBtn);
    expect(compactBtn).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "Row actions" }));
    expect(onRowClick).not.toHaveBeenCalled();
    expect(screen.getByRole("menuitem", { name: "Delete" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "View details" }));
    expect(onView).toHaveBeenCalledTimes(1);
    expect(screen.getByText("1–20 of 34")).toBeVisible();
  });

  it("renders built-in loading, error with retry, and empty states", () => {
    const onRetry = vi.fn();
    const { rerender } = render(
      <ThemeProvider>
        <DataTable title="Queue" columns={["ID"]} loading />
      </ThemeProvider>,
    );
    expect(screen.getByRole("status", { name: "Loading" })).toBeVisible();

    rerender(
      <ThemeProvider>
        <DataTable title="Queue" columns={["ID"]} error="Network failure" onRetry={onRetry} />
      </ThemeProvider>,
    );
    expect(screen.getByText("Network failure")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(
      <ThemeProvider>
        <DataTable title="Queue" columns={["ID"]} empty="No matching requests" />
      </ThemeProvider>,
    );
    expect(screen.getByText("No matching requests")).toBeVisible();
  });
});

describe("DetailDrawer", () => {
  it("renders 640px drawer with Prev/Next steppers, deep link, footer, and close control", () => {
    const onClose = vi.fn();
    const onPrev = vi.fn();
    const onNext = vi.fn();

    render(
      <ThemeProvider>
        <DetailDrawer
          open
          onClose={onClose}
          title="Request CR-1042"
          subtitle="Submitted 11 Dec 2026"
          status={<StatusBadge status="pending" />}
          onPrev={onPrev}
          onNext={onNext}
          hasPrev={false}
          hasNext
          deepLinkHref="/credit/requests/CR-1042"
          copyLinkText="https://admin.test/credit/requests/CR-1042"
          footer={<button type="button">Approve</button>}
        >
          <div>Drawer body</div>
        </DetailDrawer>
      </ThemeProvider>,
    );

    const dialog = screen.getByRole("dialog", { name: "Request CR-1042" });
    expect(dialog).toBeVisible();
    expect(screen.getByText("Drawer body")).toBeVisible();
    expect(screen.getByRole("button", { name: "Approve" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Open full page" })).toHaveAttribute(
      "href",
      "/credit/requests/CR-1042",
    );
    expect(screen.getByRole("button", { name: "Copy link" })).toBeVisible();

    expect(screen.getByRole("button", { name: "Previous item" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Next item" }));
    expect(onNext).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Close drawer" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("KeyValueList grid layout & StatCard tone/click", () => {
  it("renders KeyValueList in 2-column grid layout with copy support", () => {
    render(
      <ThemeProvider>
        <KeyValueList
          layout="grid"
          columns={2}
          maxWidth={720}
          rows={[
            {
              label: "PAN",
              value: "ABCDE1234F",
              copyText: "ABCDE1234F",
              copyTestId: "kyc-copy-pan",
            },
            { label: "Status", value: "Verified" },
          ]}
        />
      </ThemeProvider>,
    );

    expect(screen.getByText("PAN", { selector: "dt" })).toBeVisible();
    expect(screen.getByText("ABCDE1234F", { selector: "dd" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Copy PAN" })).toBeVisible();
    expect(screen.getByTestId("kyc-copy-pan")).toBeVisible();
  });

  it("renders StatCard with tone and clickable active state or href", () => {
    const onClick = vi.fn();
    const { rerender } = render(
      <ThemeProvider>
        <StatCard label="Pending" value={12} tone="pending" active onClick={onClick} />
      </ThemeProvider>,
    );

    const cardButton = screen.getByRole("button", { name: /Pending/ });
    expect(cardButton).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(cardButton);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <ThemeProvider>
        <StatCard label="Approved" value={84} tone="success" href="/manager/open?status=APPROVED" />
      </ThemeProvider>,
    );
    expect(screen.getByRole("link", { name: /Approved/ })).toHaveAttribute(
      "href",
      "/manager/open?status=APPROVED",
    );
  });

  it("attaches opt-in mobileLabel attributes on DataTable only in mobileCards mode", () => {
    const { rerender } = render(
      <ThemeProvider>
        <DataTable
          title="Queue"
          mobileCards
          columns={[
            { label: "Submitted (IST)", mobileLabel: "Submitted" },
            "Amount",
            { label: "Status", mobileLabel: "Status" },
          ]}
        >
          <TableRow key="row-1">
            <TableCell>24 Dec</TableCell>
            <TableCell>₹500.00</TableCell>
            <TableCell>Pending</TableCell>
          </TableRow>
        </DataTable>
      </ThemeProvider>,
    );

    expect(screen.getByText("24 Dec").closest("td")).toHaveAttribute(
      "data-mobile-label",
      "Submitted",
    );
    expect(screen.getByText("₹500.00").closest("td")).not.toHaveAttribute("data-mobile-label");
    expect(screen.getByText("Pending").closest("td")).toHaveAttribute(
      "data-mobile-label",
      "Status",
    );

    rerender(
      <ThemeProvider>
        <DataTable
          title="Queue"
          columns={[
            { label: "Submitted (IST)", mobileLabel: "Submitted" },
            "Amount",
            { label: "Status", mobileLabel: "Status" },
          ]}
        >
          <TableRow key="row-1">
            <TableCell>24 Dec</TableCell>
            <TableCell>₹500.00</TableCell>
            <TableCell>Pending</TableCell>
          </TableRow>
        </DataTable>
      </ThemeProvider>,
    );

    expect(screen.getByText("24 Dec").closest("td")).not.toHaveAttribute("data-mobile-label");
  });
});
