import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { open } from "./harness";
import { Component as ProfilePage } from "../src/ProfilePage";
import { Component as SecurityPage } from "../src/SecurityPage";

async function confirm(action: string, tpin: string) {
  fireEvent.click(screen.getByRole("button", { name: action }));
  await enterTpin(action, tpin);
}

async function enterTpin(action: string, tpin: string) {
  const dialog = within(await screen.findByRole("dialog", { name: action }));
  const input = dialog.getByLabelText("TPIN");
  expect(input).toHaveValue("");
  fireEvent.change(input, { target: { value: tpin } });
  fireEvent.click(dialog.getByRole("button", { name: "Confirm" }));
}

it("links from Profile to Security", async () => {
  await open(ProfilePage, { url: "/profile", requireActive: true });
  expect(await screen.findByRole("link", { name: "Login history and sessions" })).toHaveAttribute(
    "href",
    "/profile/security",
  );
});

it("shows masked sign-in activity in IST and refreshes after signing out other devices", async () => {
  const { router } = await open(SecurityPage, { url: "/profile/security", requireActive: true });
  const sessions = within(await screen.findByRole("table", { name: "Active sessions" }));
  const history = within(await screen.findByRole("table", { name: "Recent sign-in activity" }));
  expect(sessions.getByText("This device")).toBeVisible();
  expect(sessions.getByText("Safari · macOS")).toBeVisible();
  expect(history.getAllByText("192.0.×.×", { selector: "td" })).toHaveLength(2);
  expect(history.getAllByText(/ IST$/)).toHaveLength(3);
  expect(history.getByText("Second factor failed")).toBeVisible();

  await confirm("Log out all other devices", "111111");
  expect(await screen.findByText(/2 attempts left/)).toBeVisible();
  expect(sessions.getByText("Safari · macOS")).toBeVisible();
  await enterTpin("Log out all other devices", "135790");
  expect(await screen.findByText("Other devices signed out.")).toBeVisible();
  await waitFor(() => expect(sessions.queryByText("Safari · macOS")).toBeNull());
  expect(sessions.getByText("This device")).toBeVisible();
  expect(await history.findByText("Other devices signed out")).toBeVisible();
  expect(router.state.location.pathname).toBe("/profile/security");
});

it("signs the current browser out when logging out everywhere", async () => {
  const { router } = await open(SecurityPage, { url: "/profile/security", requireActive: true });
  await screen.findByRole("table", { name: "Active sessions" });
  await confirm("Log out everywhere", "135790");
  await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  expect(screen.queryByRole("heading", { name: "Security" })).toBeNull();
});
