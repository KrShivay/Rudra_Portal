import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CopyableId, PagePagination, StatusFilters, ThemeProvider } from "../src/index";

describe("StatusFilters", () => {
  it("hides itself when no specific status options are given", () => {
    const { container } = render(
      <ThemeProvider>
        <StatusFilters options={[]} value="" onChange={vi.fn()} />
      </ThemeProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders all-statuses and options, marks pressed state, and supports custom labels", () => {
    const onChange = vi.fn();
    render(
      <ThemeProvider>
        <StatusFilters
          options={[
            { value: "active", label: "सक्रिय" },
            { value: "inactive", label: "निष्क्रिय" },
          ]}
          value="active"
          onChange={onChange}
          all="सभी स्थितियाँ"
          label="स्थिति के अनुसार फ़िल्टर करें"
        />
      </ThemeProvider>,
    );

    expect(screen.getByRole("group", { name: "स्थिति के अनुसार फ़िल्टर करें" })).toBeVisible();
    expect(screen.getByRole("button", { name: "सभी स्थितियाँ" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.getByRole("button", { name: "सक्रिय" })).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(screen.getByRole("button", { name: "निष्क्रिय" }));
    expect(onChange).toHaveBeenCalledWith("inactive");

    fireEvent.click(screen.getByRole("button", { name: "सभी स्थितियाँ" }));
    expect(onChange).toHaveBeenCalledWith("");
  });
});

describe("CopyableId", () => {
  it("renders displayValue and copies the full value", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal(
      "navigator",
      Object.assign(Object.create(navigator), { clipboard: { writeText } }),
    );
    try {
      render(
        <ThemeProvider>
          <CopyableId
            value="40b14867-341e-414c-a68f-72cdf80ee0dc"
            displayValue="40b14867"
            label="staff ID"
            copyLabel="आईडी कॉपी करें"
          />
        </ThemeProvider>,
      );
      expect(screen.getByText("40b14867")).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "आईडी कॉपी करें" }));
      expect(writeText).toHaveBeenCalledWith("40b14867-341e-414c-a68f-72cdf80ee0dc");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("PagePagination", () => {
  it("hides when on page 1 with no next page, no range, and no rows-per-page handler", () => {
    const { container } = render(
      <ThemeProvider>
        <PagePagination page={1} hasMore={false} onPageChange={vi.fn()} />
      </ThemeProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("navigates 1-based pages and keeps range text inside the pagination nav", () => {
    const onPageChange = vi.fn();
    render(
      <ThemeProvider>
        <PagePagination
          page={2}
          hasMore
          range="21–40"
          rowsPerPage={20}
          onPageChange={onPageChange}
          onRowsPerPageChange={vi.fn()}
        />
      </ThemeProvider>,
    );

    const nav = screen.getByRole("navigation", { name: "Pagination" });
    expect(nav).toContainElement(screen.getByText("21–40"));
    expect(screen.getByText("21–40")).toHaveAttribute("aria-live", "polite");

    fireEvent.click(screen.getByRole("button", { name: "Previous page" }));
    expect(onPageChange).toHaveBeenCalledWith(1);

    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    expect(onPageChange).toHaveBeenCalledWith(3);
  });

  it("supports cursor mode and custom EN/HI labels", () => {
    const previous = vi.fn();
    const next = vi.fn();
    const { rerender } = render(
      <ThemeProvider>
        <PagePagination cursor={{ number: 1, previous, next }} nextCursor={null} />
      </ThemeProvider>,
    );
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();

    rerender(
      <ThemeProvider>
        <PagePagination
          cursor={{ number: 2, previous, next }}
          nextCursor="cur-3"
          pageLabel="पृष्ठ"
          previousLabel="पिछला पृष्ठ"
          nextLabel="अगला पृष्ठ"
        />
      </ThemeProvider>,
    );

    expect(screen.getByText("पृष्ठ 2")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "पिछला पृष्ठ" }));
    expect(previous).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "अगला पृष्ठ" }));
    expect(next).toHaveBeenCalledWith("cur-3");
  });
});
