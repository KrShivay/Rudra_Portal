import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import {
  AadhaarField,
  SensitiveInput,
  aadhaarError,
  digitsOnly,
  groupAadhaar,
  isValidAadhaar,
  ThemeProvider,
} from "../src/index";

it("masks Aadhaar by default, toggles visibility, re-masks on reset, and filters input to 12 digits", () => {
  const onChange = vi.fn();
  const { rerender } = render(
    <ThemeProvider>
      <AadhaarField value="234567890124" onChange={onChange} />
    </ThemeProvider>,
  );

  const input = screen.getByLabelText("Aadhaar number");
  expect(input).toHaveValue("2345 6789 0124");
  expect(input).toHaveAttribute("type", "password");
  expect(input).toHaveAttribute("inputmode", "numeric");
  expect(input).toHaveAttribute("autocomplete", "off");
  expect(input).toHaveAttribute("maxlength", "14");
  expect(input).toHaveAttribute("spellcheck", "false");
  expect(screen.getByText("12 digits")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Show Aadhaar number" }));
  expect(input).toHaveAttribute("type", "text");
  fireEvent.click(screen.getByRole("button", { name: "Hide Aadhaar number" }));
  expect(input).toHaveAttribute("type", "password");

  fireEvent.click(screen.getByRole("button", { name: "Show Aadhaar number" }));
  expect(input).toHaveAttribute("type", "text");
  rerender(
    <ThemeProvider>
      <AadhaarField value="" onChange={onChange} />
    </ThemeProvider>,
  );
  expect(input).toHaveAttribute("type", "password");

  fireEvent.change(input, { target: { value: "2345 6789-012499abc" } });
  expect(onChange).toHaveBeenCalledWith("234567890124");
});

it("masks SensitiveInput by default, toggles visibility, and re-masks on reset", () => {
  const onChange = vi.fn();
  const { rerender } = render(
    <ThemeProvider>
      <SensitiveInput
        label="Account number"
        value="1234567890"
        onChange={(e) => onChange(e.target.value)}
      />
    </ThemeProvider>,
  );
  const input = screen.getByLabelText("Account number");
  expect(input).toHaveAttribute("type", "password");
  fireEvent.click(screen.getByRole("button", { name: "Show Account number" }));
  expect(input).toHaveAttribute("type", "text");
  rerender(
    <ThemeProvider>
      <SensitiveInput label="Account number" value="" onChange={(e) => onChange(e.target.value)} />
    </ThemeProvider>,
  );
  expect(input).toHaveAttribute("type", "password");
});

it("shows error helper text and invalid state when error is set", () => {
  render(
    <ThemeProvider>
      <AadhaarField value="2345" onChange={vi.fn()} error="Enter the 12-digit Aadhaar number." />
    </ThemeProvider>,
  );

  const input = screen.getByLabelText("Aadhaar number");
  expect(input).toHaveValue("2345");
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(screen.getByText("Enter the 12-digit Aadhaar number.")).toBeVisible();
  expect(screen.queryByText("12 digits")).toBeNull();
});

it("exports groupAadhaar and digitsOnly helpers", () => {
  expect(groupAadhaar("")).toBe("");
  expect(groupAadhaar("23456")).toBe("2345 6");
  expect(groupAadhaar("234567890124")).toBe("2345 6789 0124");
  expect(digitsOnly("a1b2c3d4")).toBe("1234");
  expect(digitsOnly("a1b2c3d4", 3)).toBe("123");
});

it("validates Aadhaar numbers with first digit 2-9 and Verhoeff checksum", () => {
  expect(isValidAadhaar("234567890124")).toBe(true);
  expect(aadhaarError("234567890124")).toBeUndefined();

  expect(isValidAadhaar("234567890123")).toBe(false);
  expect(aadhaarError("234567890123")).toBe("This Aadhaar number is not valid. Check the digits.");

  expect(isValidAadhaar("034567890128")).toBe(false);
  expect(isValidAadhaar("134567890129")).toBe(false);
  expect(aadhaarError("034567890128")).toBe("This Aadhaar number is not valid. Check the digits.");
  expect(aadhaarError("134567890129")).toBe("This Aadhaar number is not valid. Check the digits.");

  expect(isValidAadhaar("23456789012")).toBe(false);
  expect(aadhaarError("23456789012")).toBe("Enter the 12-digit Aadhaar number.");
  expect(aadhaarError("")).toBe("Enter the 12-digit Aadhaar number.");
});
