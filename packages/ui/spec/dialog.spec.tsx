import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { Dialog } from "../src";

it("ignores Escape by default so transaction dialogs close only on an explicit action", () => {
  const close = vi.fn();
  render(
    <Dialog open onClose={close}>
      Pay
    </Dialog>,
  );
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(close).not.toHaveBeenCalled();
});

it("closes on Escape when dismissible", () => {
  const close = vi.fn();
  render(
    <Dialog open dismissible onClose={close}>
      Menu
    </Dialog>,
  );
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(close).toHaveBeenCalledWith(expect.anything(), "escapeKeyDown");
});
