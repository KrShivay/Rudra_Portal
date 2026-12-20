import { act, fireEvent, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { setLanguage } from "@rd/ui";
import { open } from "./harness";
import { Component as ProfilePage } from "../src/ProfilePage";

it("accepts and withdraws network credit consent from Profile", async () => {
  await open(ProfilePage, { url: "/profile", requireActive: true });
  expect(await screen.findByText("Consent not accepted")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Accept consent" }));
  expect(await screen.findByText("Credit consent accepted.")).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: "Withdraw consent" }));
  expect(await screen.findByText("Credit consent withdrawn.")).toBeVisible();
});

it("shows SMS OTP attempts and accepts and withdraws reversal consent in Hindi", async () => {
  act(() => setLanguage("hi"));
  try {
    await open(ProfilePage, { url: "/profile", requireActive: true });
    const accept = await screen.findByTestId("network-reversal-consent-accept");
    expect(accept).toHaveTextContent("रिवर्सल की सहमति दें");
    fireEvent.click(accept);
    const otp = await screen.findByTestId("network-reversal-consent-code");
    expect(screen.getByTestId("network-reversal-consent-resend")).toBeDisabled();
    fireEvent.change(otp, { target: { value: "654321" } });
    fireEvent.click(screen.getByTestId("network-reversal-consent-verify"));
    expect(await screen.findByTestId("network-reversal-consent-attempts")).toHaveTextContent(
      "इस कोड के शेष प्रयास: 2",
    );
    fireEvent.change(otp, { target: { value: "123456" } });
    fireEvent.click(screen.getByTestId("network-reversal-consent-verify"));
    expect(await screen.findByTestId("network-reversal-consent-updated")).toHaveTextContent(
      "रिवर्सल की सहमति दी गई।",
    );
    fireEvent.click(await screen.findByTestId("network-reversal-consent-withdraw"));
    expect(await screen.findByTestId("network-reversal-consent-updated")).toHaveTextContent(
      "रिवर्सल की सहमति वापस ली गई।",
    );
  } finally {
    act(() => setLanguage("en"));
  }
});
