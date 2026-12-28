import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { KycApi } from "../src/api";
import { AuthForm } from "../src/auth";

it.each([false, true])(
  "blocks paste and keeps the toggle on every password field (change: %s)",
  (mustChange) => {
    const changePassword = vi.fn();
    render(
      <AuthForm
        api={{ changePassword } as unknown as KycApi}
        onSignedIn={vi.fn()}
        mustChange={mustChange}
      />,
    );
    const ids = ["kyc-auth-password", ...(mustChange ? ["kyc-auth-new-password"] : [])];
    for (const id of ids) {
      expect(fireEvent.paste(screen.getByTestId(id)), id).toBe(false);
      expect(fireEvent.drop(screen.getByTestId(id)), id).toBe(false);
      expect(screen.getByTestId(`${id}-visibility`)).toBeInTheDocument();
    }
    expect(screen.getByTestId("kyc-auth-password")).toHaveAttribute("maxlength", "1024");
    if (!mustChange) return;
    const next = screen.getByTestId("kyc-auth-new-password");
    expect(next).toHaveAttribute("maxlength", "20");
    fireEvent.change(screen.getByTestId("kyc-auth-password"), { target: { value: "current" } });
    fireEvent.change(next, { target: { value: "lettersonly" } });
    fireEvent.click(screen.getByTestId("kyc-auth-submit"));
    expect(next).toHaveAccessibleDescription(
      "Use 8–20 characters, at least one letter and one digit.",
    );
    expect(changePassword).not.toHaveBeenCalled();
  },
);
