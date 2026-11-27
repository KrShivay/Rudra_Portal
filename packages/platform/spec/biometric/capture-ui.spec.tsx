import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BiometricCapturePanel, useBiometricCapture } from "../../src/biometric";

const options = { fType: 0, fCount: 1, env: "P", timeoutMs: 1000 } as const;
const ready = '<RDService status="READY" info="Morpho"/>';
const pid =
  '<PidData><Resp errCode="0" qScore="80"/><DeviceInfo dpId="Morpho" rdsId="rd" mi="model" dc="code"/><Data>fake-sensitive-pid</Data></PidData>';
const fetchMock = vi.fn<typeof fetch>();

function pendingResponse() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function mockResponses(captureResponse: () => Promise<Response>, discoveryResponse = ready) {
  fetchMock.mockImplementation(async (url, init) => {
    if (init?.method === "CAPTURE") return captureResponse();
    if (String(url) === "http://127.0.0.1:11100/") return new Response(discoveryResponse);
    throw new TypeError("Connection refused");
  });
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

it("detects, captures and clears the PID on reset", async () => {
  const captureResponse = pendingResponse();
  mockResponses(() => captureResponse.promise);
  const { result } = renderHook(useBiometricCapture);
  expect(result.current.status).toBe("idle");

  let discovery: ReturnType<typeof result.current.detect>;
  act(() => {
    discovery = result.current.detect();
  });
  expect(result.current.status).toBe("detecting");
  await act(async () => {
    await discovery;
  });
  expect(result.current).toMatchObject({ status: "ready", device: { name: "Morpho L0" } });

  let capture: ReturnType<typeof result.current.capture>;
  act(() => {
    capture = result.current.capture(options);
  });
  expect(result.current.status).toBe("capturing");
  await expect(result.current.capture(options)).resolves.toBeUndefined();
  expect(fetchMock.mock.calls.filter(([, init]) => init?.method === "CAPTURE")).toHaveLength(1);
  await act(async () => {
    captureResponse.resolve(new Response(pid));
    await capture;
  });
  expect(result.current).toMatchObject({ status: "captured", pidData: pid, qScore: 80 });

  act(() => result.current.reset());
  expect(result.current.status).toBe("idle");
  expect(result.current.pidData).toBeUndefined();
  expect(result.current.device).toBeUndefined();
  expect(result.current.qScore).toBeUndefined();
});

it("aborts capture on reset and ignores a late response", async () => {
  const captureResponse = pendingResponse();
  mockResponses(() => captureResponse.promise);
  const { result } = renderHook(useBiometricCapture);
  await act(async () => {
    await result.current.detect();
  });

  let capture: ReturnType<typeof result.current.capture>;
  act(() => {
    capture = result.current.capture(options);
  });
  const signal = fetchMock.mock.lastCall?.[1]?.signal;
  act(() => result.current.reset());
  expect(signal?.aborted).toBe(true);

  await act(async () => {
    captureResponse.resolve(new Response(pid));
    await expect(capture).resolves.toBeUndefined();
  });
  expect(result.current.status).toBe("idle");
  expect(result.current.pidData).toBeUndefined();
});

it("aborts discovery when the hook unmounts", async () => {
  fetchMock.mockImplementation(() => new Promise(() => {}));
  const { result, unmount } = renderHook(useBiometricCapture);
  let detection!: ReturnType<typeof result.current.detect>;
  act(() => {
    detection = result.current.detect();
  });
  const signal = fetchMock.mock.lastCall?.[1]?.signal;
  unmount();
  expect(signal?.aborted).toBe(true);
  await expect(detection).resolves.toBeUndefined();
});

it("shows detection errors and makes the installation guide available", async () => {
  mockResponses(async () => new Response(pid), '<RDService status="NOTREADY" info="Morpho"/>');
  const { result } = renderHook(useBiometricCapture);
  await act(async () => {
    await result.current.detect();
  });
  expect(result.current).toMatchObject({ status: "error", error: { code: "RD_NOT_READY" } });

  render(
    <BiometricCapturePanel
      biometric={result.current}
      options={options}
      installHref="/support/rd"
    />,
  );
  expect(screen.getByRole("alert")).toHaveTextContent("The RD service is busy or unavailable.");
  expect(screen.getByRole("button", { name: "Detect scanner again" })).toBeEnabled();
  expect(screen.getByRole("link", { name: "RD service installation help" })).toHaveAttribute(
    "href",
    "/support/rd",
  );
});

it("styles the capture controls and disables the action during detection and capture", async () => {
  const discoveryResponse = pendingResponse();
  const captureResponse = pendingResponse();
  fetchMock.mockImplementation((_url, init) =>
    init?.method === "CAPTURE" ? captureResponse.promise : discoveryResponse.promise,
  );

  function Panel() {
    const biometric = useBiometricCapture();
    return (
      <BiometricCapturePanel biometric={biometric} options={options} installHref="/support/rd" />
    );
  }

  render(<Panel />);
  const action = screen.getByRole("button", { name: "Detect device" });
  const guide = screen.getByRole("link", { name: "How to install the RD service" });
  expect(action).toHaveStyle({ display: "inline-flex", minHeight: "44px", cursor: "pointer" });
  expect(guide).toHaveStyle({ display: "inline-flex", minHeight: "44px", textDecoration: "none" });

  fireEvent.click(action);
  expect(action).toBeDisabled();
  expect(action).toHaveStyle({ cursor: "default" });
  expect(screen.getByRole("status")).toHaveTextContent("Stage: Detecting scanner");
  expect(guide).toHaveAttribute("href", "/support/rd");
  discoveryResponse.resolve(new Response(ready));

  const capture = await screen.findByRole("button", { name: "Capture" });
  expect(capture).toBeEnabled();
  fireEvent.click(capture);
  expect(capture).toBeDisabled();
  captureResponse.resolve(new Response(pid));
  expect(await screen.findByRole("button", { name: "Capture again" })).toBeEnabled();
});

it("prompts for a finger, handles retry and announces quality without rendering PID data", async () => {
  const captureResponse = vi
    .fn<() => Promise<Response>>()
    .mockResolvedValueOnce(
      new Response('<PidData><Resp errCode="730" errInfo="Private vendor detail"/></PidData>'),
    )
    .mockResolvedValueOnce(new Response(pid));
  mockResponses(captureResponse);

  function Panel() {
    const biometric = useBiometricCapture();
    return (
      <BiometricCapturePanel biometric={biometric} options={options} installHref="/support/rd" />
    );
  }

  render(<Panel />);
  fireEvent.click(screen.getByRole("button", { name: "Detect device" }));
  expect(await screen.findByText("Morpho L0")).toBeVisible();
  expect(screen.getByRole("status")).toHaveTextContent("Place finger on the scanner.");
  fireEvent.click(screen.getByRole("button", { name: "Capture" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Capture failed.");
  expect(screen.queryByText(/Private vendor detail/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Capture again" }));
  expect(await screen.findByText("Biometric captured. Quality 80/100.")).toBeVisible();
  expect(screen.queryByText(/fake-sensitive-pid/)).toBeNull();
});

it.each(["CAPTURE_TIMEOUT", "CAPTURE_FAILED", "POOR_QUALITY"] as const)(
  "offers capture again for %s",
  (code) => {
    const capture = vi.fn();
    const device = { id: "morpho-l0", name: "Morpho L0", port: 11100 } as NonNullable<
      ReturnType<typeof useBiometricCapture>["device"]
    >;
    const biometric = {
      status: "error",
      device,
      error: code === "POOR_QUALITY" ? { ok: false, code, qScore: 20 } : { ok: false, code },
      detect: vi.fn(),
      capture,
      reset: vi.fn(),
    } as unknown as ReturnType<typeof useBiometricCapture>;
    render(
      <BiometricCapturePanel biometric={biometric} options={options} installHref="/support/rd" />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Capture needs attention");
    fireEvent.click(screen.getByRole("button", { name: "Capture again" }));
    expect(capture).toHaveBeenCalledWith(options);
    expect(screen.queryByRole("button", { name: "Detect scanner again" })).toBeNull();
  },
);
