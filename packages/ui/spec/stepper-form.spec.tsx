import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { StepperForm, ThemeProvider, type StepperFormProps } from "../src/index";

function view({
  validate,
  onSubmit = () => {},
  busy = false,
  hideActions,
}: Pick<StepperFormProps, "onSubmit" | "busy" | "hideActions"> & {
  validate?: () => boolean | Promise<boolean>;
}) {
  function Form() {
    const [activeStep, setActiveStep] = useState(0);
    return (
      <StepperForm
        steps={[
          { label: "Details", content: <input aria-label="Amount" />, validate },
          { label: "Confirm", content: <p>Review payment</p> },
        ]}
        activeStep={activeStep}
        onStepChange={setActiveStep}
        onSubmit={onSubmit}
        submitLabel="Pay now"
        busy={busy}
        hideActions={hideActions}
      />
    );
  }
  return (
    <ThemeProvider>
      <Form />
    </ThemeProvider>
  );
}

it("blocks Next when validation fails, then focuses the new step and supports Back and submit", async () => {
  const validate = vi
    .fn()
    .mockResolvedValueOnce(false)
    .mockResolvedValueOnce(true)
    .mockReturnValue(true);
  const submit = vi.fn();
  render(view({ validate, busy: false, onSubmit: submit }));
  expect(screen.getByRole("region", { name: "Progress" })).toHaveTextContent("Step 1 of 2");
  expect(screen.getByRole("textbox", { name: "Amount" })).toBeVisible();
  expect(screen.queryByText("Review payment")).toBeNull();

  const next = screen.getByRole("button", { name: "Next" });
  await act(async () => fireEvent.click(next));
  expect(validate).toHaveBeenCalledOnce();
  expect(screen.queryByRole("heading", { name: "Confirm" })).toBeNull();

  fireEvent.click(next);
  await waitFor(() => expect(screen.getByRole("heading", { name: "Confirm" })).toHaveFocus());
  expect(screen.queryByRole("textbox", { name: "Amount" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(screen.getByRole("heading", { name: "Details" })).toHaveFocus();

  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.click(await screen.findByRole("button", { name: "Pay now" }));
  expect(submit).toHaveBeenCalledOnce();
});

it("disables actions while busy and shows busyLabel on tapped Next during async validation", async () => {
  let resolveValidation!: (value: boolean) => void;
  const validate = vi.fn(
    () =>
      new Promise<boolean>((resolve) => {
        resolveValidation = resolve;
      }),
  );
  const { rerender } = render(view({ validate, busy: false, onSubmit: vi.fn() }));
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  const checking = await screen.findByRole("button", { name: "Checking…", busy: true });
  expect(checking).toBeDisabled();
  await act(async () => resolveValidation(true));
  await waitFor(() => expect(screen.getByRole("heading", { name: "Confirm" })).toHaveFocus());

  rerender(view({ busy: true, onSubmit: vi.fn() }));
  expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
});

it("can leave navigation to the active step", () => {
  render(view({ hideActions: true, busy: false, onSubmit: vi.fn() }));
  expect(screen.getByRole("textbox", { name: "Amount" })).toBeVisible();
  expect(screen.queryByRole("button")).toBeNull();
});

it("keeps Back usable while busy when backDisabled is false", () => {
  const onStepChange = vi.fn();
  render(
    <ThemeProvider>
      <StepperForm
        steps={[
          { label: "Details", content: <p>Details</p> },
          { label: "Amount", content: <p>Amount</p> },
          { label: "Confirm", content: <p>Review payment</p> },
        ]}
        activeStep={1}
        onStepChange={onStepChange}
        onSubmit={() => {}}
        submitLabel="Pay now"
        busy
        backDisabled={false}
      />
    </ThemeProvider>,
  );
  const back = screen.getByRole("button", { name: /back/i });
  expect(back).toBeEnabled();
  expect(screen.getByRole("button", { name: /next/i })).toBeDisabled();
  fireEvent.click(back);
  expect(onStepChange).toHaveBeenCalledWith(0);
});

it("spaces the step once and fills the card only when asked", () => {
  const form = (fill?: boolean) => (
    <ThemeProvider>
      <StepperForm
        steps={[{ label: "Details", content: <p>Content</p> }]}
        activeStep={0}
        onStepChange={() => {}}
        onSubmit={() => {}}
        submitLabel="Pay now"
        busy={false}
        fill={fill}
      />
    </ThemeProvider>
  );
  const parts = () => [
    screen.getByRole("region", { name: "Details" }),
    screen.getByRole("button", { name: "Pay now" }).parentElement!,
  ];
  const { rerender } = render(form());
  expect(getComputedStyle(parts()[0]!).gap).toBe("0px");
  expect(parts().map((part) => getComputedStyle(part).maxWidth)).toEqual(["560px", "560px"]);
  rerender(form(true));
  expect(parts().map((part) => getComputedStyle(part).maxWidth)).toEqual(["none", "none"]);
});
