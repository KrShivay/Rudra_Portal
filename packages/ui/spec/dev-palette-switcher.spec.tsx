import { afterEach, describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { palettes } from "@rd/tokens";
import { createTheme, DevPaletteSwitcher, ThemeModeProvider } from "../src/index";

afterEach(() => {
  localStorage.removeItem("rd-dev-palette");
  delete document.documentElement.dataset.rdPalette;
});

describe("DevPaletteSwitcher", () => {
  it("renders nothing when disabled", () => {
    const { container } = render(
      <ThemeModeProvider>
        <DevPaletteSwitcher enabled={false} />
      </ThemeModeProvider>,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("applies preset immediately and resets when enabled", () => {
    render(
      <ThemeModeProvider>
        <DevPaletteSwitcher enabled />
      </ThemeModeProvider>,
    );
    fireEvent.click(screen.getByTestId("dev-palette-switcher-trigger"));
    const emeraldCard = screen.getByTestId("dev-palette-card-emerald-green");
    expect(emeraldCard).toBeVisible();
    fireEvent.click(emeraldCard);
    expect(document.documentElement.dataset.rdPalette).toBe("emerald-green");
    expect(localStorage.getItem("rd-dev-palette")).toBe("emerald-green");

    fireEvent.click(screen.getByTestId("dev-palette-reset"));
    expect(document.documentElement.dataset.rdPalette).toBeUndefined();
    expect(localStorage.getItem("rd-dev-palette")).toBeNull();
  });

  it("derives theme states from brandColors in createTheme", () => {
    const petrol = palettes.palettes["petrol-teal"].light;
    const theme = createTheme(petrol, "light");
    expect(theme.palette.primary.main).toBe(petrol.primary);
    expect(theme.palette.primary.dark).toBe(petrol["primary-hover"]);
    expect(theme.palette.primary.contrastText).toBe(petrol["on-primary"]);
    expect(theme.palette.secondary.main).toBe(petrol.secondary);
    expect(theme.palette.action.selected).toBe(petrol["primary-subtle"]);
  });
});
