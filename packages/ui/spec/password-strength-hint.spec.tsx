import { act, render, screen, waitFor } from "@testing-library/react";
import { expect, it } from "vitest";
import { PasswordStrengthHint, setLanguage, ThemeProvider } from "../src";

const hint = (value: string) => (
  <ThemeProvider>
    <PasswordStrengthHint testId="hint" value={value} />
  </ThemeProvider>
);

it("stays a mounted polite region and never calls a password safe", () => {
  const view = render(hint(""));
  const region = screen.getByTestId("hint");
  expect(region).toHaveAttribute("aria-live", "polite");
  expect(region).toBeEmptyDOMElement();
  for (const [value, text] of [
    ["lettersonly", "Not there yet"],
    ["abcdef12", "Longer is harder to guess"],
    ["abcdefghij12", "Avoid names and dates"],
  ] as const) {
    view.rerender(hint(value));
    expect(screen.getByTestId("hint")).toBe(region);
    expect(region).toHaveTextContent(text);
    expect(region).not.toHaveTextContent(value);
    expect(region).not.toHaveTextContent(/safe|strong|secure/i);
  }
});

it("reads in Hindi", async () => {
  await act(async () => setLanguage("hi"));
  render(hint("abcdef12"));
  await waitFor(() => expect(screen.getByTestId("hint")).toHaveTextContent("नियम पूरा है"));
  await act(async () => setLanguage("en"));
});
