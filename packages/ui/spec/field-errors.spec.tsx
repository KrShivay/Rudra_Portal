import { useState } from "react";
import { TextField } from "@mui/material";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { extractFieldErrors, SearchSelect, ThemeProvider, useFieldErrors } from "../src/index";

function SampleForm({
  onServerError,
  onServerResponse,
}: {
  onServerError?: (set: (err: Record<string, string>) => void) => void;
  onServerResponse?: (apply: (err: unknown) => boolean) => void;
}) {
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [bank, setBank] = useState<string | null>(null);
  const {
    formRef,
    errorFor,
    helperFor,
    fieldProps,
    validate,
    clearError,
    showErrors,
    applyServerErrors,
  } = useFieldErrors<"name" | "mobile" | "bank">();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const ok = validate(() => ({
      name: name.trim() ? undefined : "Enter your name",
      mobile: /^\d{10}$/.test(mobile) ? undefined : "Enter a 10-digit mobile number",
      bank: bank ? undefined : "Select a bank",
    }));
    if (ok && onServerError) onServerError((err) => showErrors(err));
    if (ok && onServerResponse)
      onServerResponse((err) => applyServerErrors(err, { phone: "mobile" }));
  }

  return (
    <ThemeProvider>
      <form ref={formRef} onSubmit={submit} noValidate>
        <TextField
          name="name"
          label="Name"
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            clearError("name");
          }}
          error={errorFor("name")}
          helperText={helperFor("name")}
        />
        <TextField
          {...fieldProps("mobile", { testId: "sample-mobile" })}
          label="Mobile"
          value={mobile}
          onChange={(e) => {
            setMobile(e.target.value);
            clearError("mobile");
          }}
          inputProps={{ "data-testid": "sample-mobile" }}
        />
        <SearchSelect
          name="bank"
          label="Bank"
          value={bank}
          onChange={(v) => {
            setBank(v);
            clearError("bank");
          }}
          options={["SBI", "HDFC"]}
          getOptionLabel={(o) => o}
          getOptionKey={(o) => o}
          error={errorFor("bank")}
          helperText={helperFor("bank")}
        />
        <button type="submit">Continue</button>
      </form>
    </ThemeProvider>
  );
}

it("shows all field errors at once, scrolls and focuses the first invalid field, and clears on edit", () => {
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  render(<SampleForm />);

  fireEvent.click(screen.getByRole("button", { name: "Continue" }));

  expect(screen.getByText("Enter your name")).toBeVisible();
  expect(screen.getByText("Enter a 10-digit mobile number")).toBeVisible();
  expect(screen.getByText("Select a bank")).toBeVisible();
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Name" }));
  expect(scrollIntoView).toHaveBeenCalledWith({ block: "center" });

  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Asha" } });
  expect(screen.queryByText("Enter your name")).toBeNull();
  expect(screen.getByText("Enter a 10-digit mobile number")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Mobile" }));
});

it("focuses the second field when server errors target it", () => {
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  render(<SampleForm onServerError={(apply) => apply({ mobile: "Mobile already registered" })} />);

  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Asha" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Mobile" }), {
    target: { value: "9876543210" },
  });
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Bank" }));
  fireEvent.click(screen.getByRole("option", { name: "SBI" }));

  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(screen.getByText("Mobile already registered")).toBeVisible();
  expect(screen.getByTestId("sample-mobile-error")).toHaveTextContent("Mobile already registered");
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Mobile" }));
});

it("applies server fieldErrors via applyServerErrors and extractFieldErrors supports direct fieldErrors and invalidFields", () => {
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  let applied = false;
  render(
    <SampleForm
      onServerResponse={(apply) => {
        applied = apply({ data: { fieldErrors: { phone: "Phone is blocked" } } });
      }}
    />,
  );

  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Asha" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Mobile" }), {
    target: { value: "9876543210" },
  });
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Bank" }));
  fireEvent.click(screen.getByRole("option", { name: "SBI" }));

  fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  expect(applied).toBe(true);
  expect(screen.getByTestId("sample-mobile-error")).toHaveTextContent("Phone is blocked");
  expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Mobile" }));

  expect(extractFieldErrors({ fieldErrors: { email: "Bad email" } })).toEqual({
    email: "Bad email",
  });
  expect(
    extractFieldErrors(
      { data: { invalidFields: ["pan"] } },
      { pan: "panNumber" },
      (_code, path) => `Invalid ${path}`,
    ),
  ).toEqual({ panNumber: "Invalid pan" });
});
