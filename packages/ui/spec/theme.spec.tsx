import { expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { cssVar, fintech, palettes } from "@rd/tokens";
import { readFileSync } from "node:fs";
import { Autocomplete, InputBase, TextField } from "@mui/material";
import {
  ThemeProvider,
  createPortalTheme,
  Typography,
  Dialog,
  Snackbar,
  OtpInput,
  PinInput,
} from "../src/index";

it("disables browser autocomplete for text and OTP inputs and preserves credential overrides", () => {
  render(
    <ThemeProvider>
      <TextField label="Text" />
      <InputBase inputProps={{ "aria-label": "Input base" }} />
      <Autocomplete
        options={["One"]}
        renderInput={(params) => <TextField {...params} label="Choice" />}
      />
      <OtpInput label="OTP" value="" onChange={() => {}} />
      <PinInput label="PIN" value="" onChange={() => {}} />
      <TextField label="Password" type="password" autoComplete="new-password" />
    </ThemeProvider>,
  );
  for (const label of ["Text", "Input base", "Choice", "OTP", "PIN", "Password"]) {
    const input = screen.getByLabelText(label, { exact: true });
    expect(input).toHaveValue("");
    expect(input).toHaveAttribute(
      "autocomplete",
      ["PIN", "Password"].includes(label) ? "new-password" : "off",
    );
  }
});
it("builds distinct light/dark themes from the shared tokens", () => {
  const preset = palettes.palettes[palettes.default];
  expect(createPortalTheme("light").palette.primary.main).toBe(preset.light.primary);
  expect(createPortalTheme("dark").palette.primary.main).toBe(preset.dark.primary);
  expect(createPortalTheme("dark").palette.background.default).toBe(preset.dark.background);
});
it("expresses theme typography sizes and line-heights in rem with a 16px root basis", () => {
  const { typography } = createPortalTheme("light");
  expect(typography.htmlFontSize).toBe(16);
  expect(typography.pxToRem(16)).toBe("1rem");
  expect(typography.pxToRem(14)).toBe("0.875rem");
  expect(typography.body1.fontSize).toBe("0.875rem");
  expect(typography.body1.lineHeight).toBe("1.25rem");
  expect(typography.h1.fontSize).toBe("1.5rem");
  expect(typography.h1.lineHeight).toBe("2rem");
});
it("renders content and feedback wrappers within the theme", () => {
  render(
    <ThemeProvider>
      <Typography>Portal ready</Typography>
      <Dialog open aria-labelledby="notice-title">
        <h2 id="notice-title">Notice</h2>
        <p>Dialog content</p>
      </Dialog>
      <Snackbar open message="Saved" />
    </ThemeProvider>,
  );
  expect(screen.getByText("Portal ready")).toBeInTheDocument();
  expect(screen.getByRole("dialog", { name: "Notice" })).toHaveTextContent("Dialog content");
  expect(screen.getByText("Saved")).toBeInTheDocument();
});

it("uses border colour only on focused inputs (no focus box-shadow) and accessible dark disabled tokens", () => {
  const light = createPortalTheme("light");
  const dark = createPortalTheme("dark");
  const outlinedRoot = light.components?.MuiOutlinedInput?.styleOverrides?.root as Record<
    string,
    unknown
  >;
  expect(outlinedRoot["&.Mui-focused"]).toEqual({ boxShadow: "none" });
  expect(dark.palette.action.disabled).toBe(palettes.semantic.dark["disabled-text"]);
  expect(dark.palette.action.disabledBackground).toBe(palettes.semantic.dark["disabled-bg"]);
});

it("ships the same portal variables in CSS and TypeScript", () => {
  const css = readFileSync("../tokens/portal.css", "utf8");
  const [light, dark] = css.split(":root[data-rd-dark]");
  const preset = palettes.palettes[palettes.default];
  for (const [key, value] of Object.entries({ ...preset.light, ...palettes.semantic.light })) {
    expect(light).toContain(`--rd-p-${key}: ${value};`);
  }
  for (const [key, value] of Object.entries({ ...preset.dark, ...palettes.semantic.dark })) {
    expect(dark).toContain(`--rd-p-${key}: ${value};`);
  }
  expect(css).toContain("--rd-fx-primary: var(--rd-p-primary);");
  expect(Object.keys(fintech.light)).toEqual(Object.keys(fintech.dark));
  expect(cssVar("fx-muted")).toBe("var(--rd-fx-muted)");
  expect(cssVar("primary")).toBe("var(--rd-primary)");
});
