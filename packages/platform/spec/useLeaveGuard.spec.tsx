import { act, render, screen, fireEvent } from "@testing-library/react";
import { createMemoryRouter, Link, MemoryRouter, RouterProvider } from "react-router-dom";
import { describe, expect, it } from "vitest";
import {
  getActiveLeaveGuards,
  releaseLeaveGuards,
  useActiveLeaveGuards,
  useLeaveGuard,
  type LeaveGuardOptions,
} from "../src/useLeaveGuard";

function GuardedPage({ active, options }: { active: boolean; options?: LeaveGuardOptions }) {
  const guard = useLeaveGuard(active, options);
  return (
    <div>
      <h1>Guarded</h1>
      <Link to="/other">Go other</Link>
      <Link to="/guarded?tab=two">Switch tab</Link>
      {guard}
    </div>
  );
}

function renderWithDataRouter(active: boolean, options?: LeaveGuardOptions) {
  const router = createMemoryRouter(
    [
      { path: "/guarded", element: <GuardedPage active={active} options={options} /> },
      { path: "/other", element: <h1>Other page</h1> },
    ],
    { initialEntries: ["/guarded"] },
  );
  const view = render(<RouterProvider router={router} />);
  return { router, ...view };
}

describe("useLeaveGuard", () => {
  it("allows navigation when inactive", async () => {
    const { router } = renderWithDataRouter(false);
    fireEvent.click(screen.getByRole("link", { name: "Go other" }));
    expect(await screen.findByRole("heading", { name: "Other page" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/other");
  });

  it("blocks in-app navigation when active and stays on Stay", async () => {
    const { router } = renderWithDataRouter(true, {
      title: "QR still live",
      message: "Payment may still arrive.",
    });
    fireEvent.click(screen.getByRole("link", { name: "Go other" }));
    expect(await screen.findByRole("dialog", { name: "QR still live" })).toBeTruthy();
    expect(screen.getByText("Payment may still arrive.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Stay" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(router.state.location.pathname).toBe("/guarded");
  });

  it("proceeds when Leave is clicked", async () => {
    const { router } = renderWithDataRouter(true);
    fireEvent.click(screen.getByRole("link", { name: "Go other" }));
    expect(await screen.findByRole("dialog", { name: "Leave this page?" })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Leave" }));
    expect(await screen.findByRole("heading", { name: "Other page" })).toBeTruthy();
    expect(router.state.location.pathname).toBe("/other");
  });

  it("does not close on Escape key", async () => {
    renderWithDataRouter(true);
    fireEvent.click(screen.getByRole("link", { name: "Go other" }));
    const dialog = await screen.findByRole("dialog", { name: "Leave this page?" });
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Leave this page?" })).toBeTruthy();
  });

  it("does not block same-route search-param changes by default", async () => {
    const { router } = renderWithDataRouter(true);
    fireEvent.click(screen.getByRole("link", { name: "Switch tab" }));
    await act(async () => {});
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(router.state.location.search).toBe("?tab=two");
  });

  it("blocks same-route search-param changes when blockSearch is true", async () => {
    renderWithDataRouter(true, { blockSearch: true });
    fireEvent.click(screen.getByRole("link", { name: "Switch tab" }));
    expect(await screen.findByRole("dialog", { name: "Leave this page?" })).toBeTruthy();
  });

  it("adds and removes beforeunload handler based on active", () => {
    const { rerender } = renderWithDataRouter(true);
    const activeEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(activeEvent);
    expect(activeEvent.defaultPrevented).toBe(true);

    rerender(
      <RouterProvider
        router={createMemoryRouter(
          [{ path: "/guarded", element: <GuardedPage active={false} /> }],
          { initialEntries: ["/guarded"] },
        )}
      />,
    );
    const inactiveEvent = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(inactiveEvent);
    expect(inactiveEvent.defaultPrevented).toBe(false);
  });

  it("degrades safely to beforeunload-only outside a data router", () => {
    render(
      <MemoryRouter>
        <GuardedPage active={true} />
      </MemoryRouter>,
    );
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });

  it("registers and unregisters active guards on toggle and unmount", () => {
    function Observer() {
      const active = useActiveLeaveGuards();
      return <div data-testid="count">{active.length}</div>;
    }
    const { rerender, unmount } = render(
      <MemoryRouter>
        <Observer />
        <GuardedPage active={false} options={{ title: "Draft", message: "Unsaved draft." }} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("count").textContent).toBe("0");
    expect(getActiveLeaveGuards()).toHaveLength(0);

    rerender(
      <MemoryRouter>
        <Observer />
        <GuardedPage active={true} options={{ title: "Draft", message: "Unsaved draft." }} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("count").textContent).toBe("1");
    expect(getActiveLeaveGuards()[0]).toMatchObject({
      title: "Draft",
      message: "Unsaved draft.",
    });

    rerender(
      <MemoryRouter>
        <Observer />
        <GuardedPage active={false} options={{ title: "Draft", message: "Unsaved draft." }} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("count").textContent).toBe("0");

    rerender(
      <MemoryRouter>
        <Observer />
        <GuardedPage active={true} options={{ title: "QR live", message: "Payment pending." }} />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("count").textContent).toBe("1");

    unmount();
    expect(getActiveLeaveGuards()).toHaveLength(0);
  });

  it("clears guards and removes beforeunload when released", () => {
    render(
      <MemoryRouter>
        <GuardedPage active={true} options={{ title: "QR live", message: "Payment pending." }} />
      </MemoryRouter>,
    );
    expect(getActiveLeaveGuards()).toHaveLength(1);

    act(() => {
      releaseLeaveGuards();
    });
    expect(getActiveLeaveGuards()).toHaveLength(0);

    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });
});
