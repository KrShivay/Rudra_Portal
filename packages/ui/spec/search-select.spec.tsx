import { useState } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { SearchSelect, type SearchSelectProps } from "../src";

const options = [
  { id: 1, name: "Acorn Bank", code: "ACRN" },
  { id: 2, name: "Cedar Bank", code: "CEDR" },
];
type Option = (typeof options)[number];

function view(props: Partial<SearchSelectProps<Option>> = {}) {
  return (
    <SearchSelect
      label="Bank"
      value={null}
      onChange={() => {}}
      options={options}
      getOptionLabel={(option) => option.name}
      getOptionKey={(option) => option.id}
      {...props}
    />
  );
}

const field = () => screen.getByRole("combobox", { name: "Bank" });
const type = (value: string) => fireEvent.change(field(), { target: { value } });

it("starts empty, filters by typed text, selects with the keyboard and clears the selection", () => {
  const changed = vi.fn();
  function Field() {
    const [value, setValue] = useState<Option | null>(null);
    return view({
      value,
      onChange: (option) => {
        setValue(option);
        changed(option);
      },
      getOptionSearchText: ({ name, code }) => `${name} ${code}`,
    });
  }

  render(<Field />);
  expect(field()).toHaveValue("");
  expect(field()).toHaveAttribute("autocomplete", "off");
  act(() => field().focus());
  expect(screen.getAllByRole("option")).toHaveLength(2);
  type("cedr");
  const matched = within(screen.getByRole("listbox")).getByRole("option", { name: "Cedar Bank" });
  expect(screen.queryByRole("option", { name: "Acorn Bank" })).toBeNull();
  expect(field()).toHaveAttribute("aria-activedescendant", matched.id);
  fireEvent.keyDown(field(), { key: "Enter" });
  expect(changed).toHaveBeenLastCalledWith(options[1]);
  expect(field()).toHaveValue("Cedar Bank");
  expect(screen.queryByRole("listbox")).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: "Clear" }));
  expect(changed).toHaveBeenLastCalledWith(null);
  expect(field()).toHaveValue("");
});

it("shows loading and custom no-results text", () => {
  const { rerender } = render(view({ loading: true }));
  act(() => field().focus());
  expect(screen.getByRole("status")).toHaveTextContent("Loading…");
  expect(screen.queryByRole("option")).toBeNull();
  rerender(view({ noOptionsText: "No matching banks" }));
  type("unmatched");
  expect(screen.getByRole("status")).toHaveTextContent("No matching banks");
});

it("disables the combobox and its controls, closes the popup and cancels a queued search", () => {
  vi.useFakeTimers();
  try {
    const onSearch = vi.fn();
    const { rerender } = render(view({ onSearch, testId: "bank-select" }));
    act(() => field().focus());
    type("ac");
    expect(field()).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("listbox")).toBeVisible();

    rerender(view({ disabled: true, onSearch, testId: "bank-select" }));
    expect(field()).toBeDisabled();
    expect(field()).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByTestId("bank-select-open")).toBeDisabled();
    expect(screen.getByTestId("bank-select-clear-search")).toBeDisabled();
    fireEvent.click(screen.getByTestId("bank-select-open"));
    expect(field()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    act(() => vi.advanceTimersByTime(300));
    expect(onSearch).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it("debounces trimmed server queries, skips short terms and shows server-filtered results", () => {
  vi.useFakeTimers();
  try {
    const onSearch = vi.fn();
    const { rerender, unmount } = render(view({ options: [], onSearch }));
    act(() => field().focus());
    type("a");
    act(() => vi.advanceTimersByTime(300));
    expect(screen.getByText("Type at least 2 characters")).toBeVisible();
    expect(onSearch).not.toHaveBeenCalled();

    type("ac");
    act(() => vi.advanceTimersByTime(200));
    type("  acorn  ");
    act(() => vi.advanceTimersByTime(299));
    expect(onSearch).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1));
    expect(onSearch).toHaveBeenCalledExactlyOnceWith("acorn");

    rerender(view({ options: [options[1]!], onSearch }));
    expect(screen.getByRole("option", { name: "Cedar Bank" })).toBeVisible();
    type("cedar");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(field()).toHaveValue("");
    expect(screen.getByRole("status")).toHaveTextContent("Type at least 2 characters");
    act(() => vi.advanceTimersByTime(300));
    expect(onSearch).toHaveBeenCalledTimes(1);

    type("cedar");
    unmount();
    act(() => vi.advanceTimersByTime(300));
    expect(onSearch).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});
