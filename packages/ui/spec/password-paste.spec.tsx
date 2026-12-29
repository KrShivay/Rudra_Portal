import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { expect, it } from "vitest";
import {
  AadhaarField,
  isValidNewPassword,
  SensitiveInput,
  setLanguage,
  ThemeProvider,
} from "../src";

function Field({ blockPaste = false }: { blockPaste?: boolean }) {
  const [value, setValue] = useState("");
  return (
    <ThemeProvider>
      <SensitiveInput
        label="Secret"
        testId="secret"
        blockPaste={blockPaste}
        autoComplete="new-password"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
    </ThemeProvider>
  );
}

const beforeInput = (inputType: string) =>
  new InputEvent("beforeinput", { inputType, bubbles: true, cancelable: true });
const dispatch = (element: Element, event: Event) => {
  let allowed = true;
  act(() => {
    allowed = element.dispatchEvent(event);
  });
  return allowed;
};

it("refuses paste and drop on a password field and announces why", () => {
  render(<Field blockPaste />);
  const input = screen.getByTestId("secret");
  expect(screen.getByTestId("secret-paste-status")).toBeEmptyDOMElement();
  expect(fireEvent.paste(input)).toBe(false);
  expect(screen.getByTestId("secret-paste-status")).toHaveTextContent(
    "Paste is off for passwords. Please type it.",
  );
  expect(screen.getByTestId("secret-paste-hint")).toBeVisible();
  expect(fireEvent.drop(input)).toBe(false);
  expect(dispatch(input, beforeInput("insertFromPaste"))).toBe(false);
  expect(dispatch(input, beforeInput("insertFromDrop"))).toBe(false);
});

it("leaves typing, autofill and the visibility toggle alone", () => {
  render(<Field blockPaste />);
  const input = screen.getByTestId("secret");
  fireEvent.paste(input);
  expect(dispatch(input, beforeInput("insertText"))).toBe(true);
  expect(dispatch(input, beforeInput("insertReplacementText"))).toBe(true);
  fireEvent.change(input, { target: { value: "kv7!mq2z" } });
  expect(input).toHaveValue("kv7!mq2z");
  expect(screen.queryByTestId("secret-paste-hint")).not.toBeInTheDocument();
  fireEvent.click(screen.getByTestId("secret-visibility"));
  expect(input).toHaveAttribute("type", "text");
  expect(fireEvent.paste(input)).toBe(false);
});

it("localises the hint in Hindi", async () => {
  await act(async () => setLanguage("hi"));
  render(<Field blockPaste />);
  fireEvent.paste(screen.getByTestId("secret"));
  await waitFor(() =>
    expect(screen.getByTestId("secret-paste-hint")).toHaveTextContent("पेस्ट नहीं"),
  );
  await act(async () => setLanguage("en"));
});

it("keeps paste and drop working on account-number and Aadhaar fields", () => {
  render(<Field />);
  render(
    <ThemeProvider>
      <AadhaarField value="" onChange={() => {}} testId="aadhaar" />
    </ThemeProvider>,
  );
  for (const id of ["secret", "aadhaar"]) {
    const input = screen.getByTestId(id);
    expect(fireEvent.paste(input)).toBe(true);
    expect(fireEvent.drop(input)).toBe(true);
    expect(dispatch(input, beforeInput("insertFromPaste"))).toBe(true);
  }
  expect(screen.queryByTestId("secret-paste-status")).not.toBeInTheDocument();
});

it.each([
  ["abcdef12", true],
  ["abcdefghij1234567890", true],
  [`a1${"😀".repeat(18)}`, true],
  ["abcde12", false],
  ["abcdefghij12345678901", false],
  ["abcdefgh", false],
  ["12345678", false],
  ["abcd\t1234", false],
])("applies the new password rule to %s", (value, valid) => {
  expect(isValidNewPassword(value)).toBe(valid);
});

it("preserves an explicit FormHelperTextProps data-testid on error", () => {
  render(
    <ThemeProvider>
      <SensitiveInput
        label="Confirm account"
        testId="confirm-account"
        value="123"
        error
        helperText="Mismatch"
        FormHelperTextProps={{ ...({ "data-testid": "custom-confirm-error" } as object) }}
        onChange={() => {}}
      />
    </ThemeProvider>,
  );
  expect(screen.getByTestId("custom-confirm-error")).toHaveTextContent("Mismatch");
});
