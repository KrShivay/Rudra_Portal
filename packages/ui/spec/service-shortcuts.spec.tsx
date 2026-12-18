import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ServiceShortcuts, ThemeProvider, type ServiceShortcut } from "../src/index";

const makeItem = (
  id: string,
  label: string,
  overrides: Partial<ServiceShortcut> = {},
): ServiceShortcut => ({
  id,
  label,
  hint: `${label} hint`,
  icon: "smartphone",
  disabled: false,
  onClick: vi.fn(),
  ...overrides,
});

it("renders star toggles with accessible names, aria-pressed and keyboard reachability", () => {
  const onToggle = vi.fn();
  const onClick = vi.fn();
  render(
    <ThemeProvider>
      <ServiceShortcuts
        idPrefix="svc"
        onAll={vi.fn()}
        sections={[
          {
            label: "Favourites",
            items: [
              makeItem("bbps", "Bill payments", {
                favourite: true,
                shortcut: "1",
                onToggleFavourite: () => onToggle("bbps"),
                onClick,
              }),
            ],
          },
          {
            label: "Most used",
            items: [
              makeItem("recharge", "Recharge", {
                favourite: false,
                shortcut: "2",
                onToggleFavourite: () => onToggle("recharge"),
              }),
            ],
          },
        ]}
      />
    </ThemeProvider>,
  );

  const favGroup = screen.getByRole("group", { name: "Favourites" });
  const mostUsedGroup = screen.getByRole("group", { name: "Most used" });

  const removeStar = within(favGroup).getByRole("button", { name: "Remove from favourites" });
  expect(removeStar).toHaveAttribute("aria-pressed", "true");
  expect(removeStar.tabIndex).not.toBe(-1);

  const addStar = within(mostUsedGroup).getByRole("button", { name: "Add to favourites" });
  expect(addStar).toHaveAttribute("aria-pressed", "false");
  expect(addStar.tabIndex).not.toBe(-1);

  fireEvent.click(addStar);
  expect(onToggle).toHaveBeenCalledWith("recharge");
  expect(onClick).not.toHaveBeenCalled();

  fireEvent.click(within(favGroup).getByRole("button", { name: /^Bill payments/ }));
  expect(onClick).toHaveBeenCalledOnce();
});

it("omits group headers when rendering unlabelled sections", () => {
  render(
    <ThemeProvider>
      <ServiceShortcuts
        idPrefix="flat"
        onAll={vi.fn()}
        items={[makeItem("recharge", "Recharge"), makeItem("bbps", "Bill payments")]}
      />
    </ThemeProvider>,
  );
  expect(screen.queryByRole("group")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Recharge/ })).toBeVisible();
  expect(screen.getByRole("button", { name: /^Bill payments/ })).toBeVisible();
});

it("shows a tagged hint as a chip with a test ID and keeps it as the description", () => {
  render(
    <ThemeProvider>
      <ServiceShortcuts
        idPrefix="svc"
        onAll={vi.fn()}
        items={[
          makeItem("pg", "Payment gateway", { disabled: true, tag: true, hint: "Not enabled" }),
        ]}
      />
    </ThemeProvider>,
  );
  expect(screen.getByTestId("service-shortcut-tag-pg")).toHaveTextContent("Not enabled");
  expect(screen.getByRole("button", { name: /Payment gateway/ })).toHaveAccessibleDescription(
    "Not enabled",
  );
});
