import { fireEvent, screen } from "@testing-library/react";
import { expect, it } from "vitest";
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
