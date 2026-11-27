import { afterEach, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { getContrastRatio } from "@mui/material/styles";
import { BRAND, fintech } from "@rd/tokens";
import {
  BrandPanel,
  createPortalTheme,
  EmptyState,
  ErrorState,
  PageHeader,
  ServiceTile,
  Skeleton,
  StatCard,
  ThemeModeProvider,
  ThemeModeSwitch,
  ThemeProvider,
} from "../src/index";

afterEach(() => {
  localStorage.removeItem("rd-theme-mode");
  delete document.documentElement.dataset.rdTheme;
  vi.unstubAllGlobals();
});

it.each(["light", "dark"] as const)("meets AA contrast for core %s text and inputs", (mode) => {
  const { palette } = createPortalTheme(mode);
  const { text, primary, success, warning, error, info } = palette;
  const colors = fintech[mode];
  for (const surface of [
    palette.background.paper,
    palette.background.default,
    colors["surface-raised"],
  ]) {
    for (const foreground of [
      text.primary,
      text.secondary,
      colors["text-tertiary"],
      colors["brand-text"],
      success.main,
      warning.main,
      error.main,
      info.main,
    ]) {
      expect(getContrastRatio(foreground, surface)).toBeGreaterThanOrEqual(4.5);
    }
    for (const key of ["control-border", "brand-text", "chart-1"] as const) {
      expect(getContrastRatio(colors[key], surface)).toBeGreaterThanOrEqual(3);
    }
  }
  for (const swatch of [primary, success, warning, error, info]) {
    expect(getContrastRatio(swatch.contrastText, swatch.main)).toBeGreaterThanOrEqual(4.5);
  }
  expect(
    getContrastRatio(mode === "dark" ? colors.background : primary.contrastText, primary.dark),
  ).toBeGreaterThanOrEqual(4.5);
  for (const status of ["success", "pending", "failed", "reversed", "info", "neutral"] as const) {
    const background = colors[`status-${status}-bg`];
    const rgba = background.match(/^rgba\((.*)\)$/);
    const [r, g, b, alpha] = rgba?.[1].split(",").map(Number) ?? [];
    const surface = [1, 3, 5].map((start) => parseInt(colors.surface.slice(start, start + 2), 16));
    const composite = rgba
      ? `rgb(${[r, g, b].map((channel, i) => channel * alpha + surface[i] * (1 - alpha)).join(", ")})`
      : background;
    expect(getContrastRatio(colors[`status-${status}-fg`], composite)).toBeGreaterThanOrEqual(4.5);
  }
});

it("persists explicit selections and follows changes in system appearance", () => {
  let dark = true;
  const system = new EventTarget();
  Object.defineProperty(system, "matches", { get: () => dark });
  vi.stubGlobal("matchMedia", () => system);
  const view = render(
    <ThemeModeProvider>
      <ThemeModeSwitch />
    </ThemeModeProvider>,
  );
  expect(document.documentElement).toHaveAttribute("data-rd-theme", "dark");
  expect(document.documentElement).toHaveAttribute("data-rd-dark");
  fireEvent.click(screen.getByRole("button", { name: "Theme: System" }));
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Light" }));
  expect(localStorage.getItem("rd-theme-mode")).toBe("light");
  view.unmount();
  render(
    <ThemeModeProvider>
      <ThemeModeSwitch />
    </ThemeModeProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Theme: Light" }));
  fireEvent.click(screen.getByRole("menuitemradio", { name: "System" }));
  expect(document.documentElement).toHaveAttribute("data-rd-theme", "dark");
  expect(document.documentElement).toHaveAttribute("data-rd-dark");
  dark = false;
  act(() => {
    system.dispatchEvent(new Event("change"));
  });
  expect(document.documentElement).toHaveAttribute("data-rd-theme", "light");
  expect(document.documentElement).not.toHaveAttribute("data-rd-dark");
});

it("renders headings, INR amounts and an unavailable service with a disabled control", () => {
  const onClick = vi.fn();
  render(
    <ThemeProvider>
      <BrandPanel />
      <PageHeader title="Dashboard" />
      <StatCard label="Available balance" amount={124850.5} />
      <ServiceTile label="AEPS" icon={<span>Icon</span>} disabled onClick={onClick} />
      <Skeleton sx={{ height: 24 }} />
    </ThemeProvider>,
  );
  expect(screen.getByText(BRAND.name)).toBeVisible();
  expect(screen.getByRole("heading", { level: 1, name: "Dashboard" })).toBeVisible();
  expect(screen.getByText("₹1,24,850.50")).toBeVisible();
  const tile = screen.getByRole("button", { name: "AEPS Unavailable" });
  expect(tile).toBeDisabled();
  fireEvent.click(tile);
  expect(onClick).not.toHaveBeenCalled();
});

it("renders empty and error states with a retry action", () => {
  const retry = vi.fn();
  render(
    <ThemeProvider>
      <EmptyState title="No activity">Transactions will appear here.</EmptyState>
      <ErrorState title="Could not load activity" onRetry={retry} />
    </ThemeProvider>,
  );
  expect(screen.getByText("No activity")).toBeVisible();
  expect(screen.getByRole("alert")).toHaveTextContent("Could not load activity");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledOnce();
});
