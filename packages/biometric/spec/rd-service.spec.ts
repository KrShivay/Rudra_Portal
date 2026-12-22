import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BIOMETRIC_DEVICES, matchBiometricDevice } from "../src/registry";

const captureOptions = { fType: 2, fCount: 1, env: "PP", timeoutMs: 1000 } as const;
const device = { id: "morpho-l0", name: "Morpho L0", port: 11100 } as const;
const fixture = (qScore = 'qScore="74"') =>
  `<PidData><Resp errCode="0" ${qScore}/><DeviceInfo dpId="Morpho" rdsId="service" mi="model" dc="device"/><Data type="X">fake-sensitive-pid</Data></PidData>`;
const ready = (info = "Morpho RD Service") => `<RDService status="READY" info="${info}"/>`;
const unavailable = '<RDService status="NOTREADY" info="Integra"/>';

let service: typeof import("../src/rd-service");
const fetchMock = vi.fn<typeof fetch>();

beforeEach(async () => {
  vi.resetModules();
  service = await import("../src/rd-service");
  fetchMock.mockReset().mockRejectedValue(new TypeError("Connection refused"));
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it.each([
  ["mantra-l0", "MANTRA Authentication Vendor Device Manager", "/rd/info", "/rd/capture"],
  ["mantra-l1", "Mantra MFS110 Authentication Vendor Device Manager", "/rd/info", "/rd/capture"],
  ["morpho-l0", "Morpho", "/getDeviceInfo", "/capture"],
  ["morpho-l1", "IDEMIA_L1_RDSERVICE", "/rd/info", "/rd/capture"],
  ["startek-l0", "StarTek", "/rd/info", "/rd/capture"],
  ["tatvik", "Tatvik TMF20", "/rd/info", "/rd/capture"],
  ["secugen", "SecuGen", "/rd/info", "/rd/capture"],
  ["aratek", "Integra", "/rd/info", "/rd/capture"],
  ["precision", "Precision - L1 Biometric", "/rd/info", "/rd/capture"],
  ["next", "NEXT RD service for L1 provided by Access Computech", "/rd/info", "/rd/capture"],
  ["startek-l1", "RD service for L1 provided by Access Computech", "/rd/info", "/rd/capture"],
  ["startek-l1", "StarTek L1 RD Service", "/rd/info", "/rd/capture"],
  ["visiontech", "VTK.L1", "/rd/info", "/rd/capture"],
  ["mantra-iris", "Mantra iris Authentication Vendor Device Manager", "/rd/info", "/rd/capture"],
] as const)("matches %s and escapes XML attributes", (id, info, infoPath, capturePath) => {
  const entry = BIOMETRIC_DEVICES[id];
  expect(matchBiometricDevice(info)).toBe(id);
  expect(entry).toMatchObject({ infoPath, capturePath });

  const wadh = `"'<&>\t\r\n injected="yes"`;
  const xml = entry.buildPidOptions({ ...captureOptions, wadh });
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  expect(doc.querySelector("parsererror")).toBeNull();
  const opts = doc.querySelector("PidOptions > Opts");
  expect(opts?.getAttribute("wadh")).toBe(wadh);
  expect(opts?.getAttribute("fType")).toBe("2");
  expect(opts?.getAttribute("fCount")).toBe(id === "mantra-iris" ? "0" : "1");
  expect(opts?.getAttribute("format")).toBe(id === "visiontech" ? "1" : "0");
  expect(opts?.getAttribute("env")).toBe("PP");
  expect(opts?.getAttribute("timeout")).toBe("1000");
  expect(opts?.hasAttribute("injected")).toBe(false);
});

it.each([
  ["mantra-l1", "Mantra L1", "Mantra MFS110 Authentication Vendor Device Manager"],
  ["startek-l1", "Startek L1", "RD service for L1 provided by Access Computech"],
] as const)("discovers the %s profile via RDSERVICE", async (id, name, info) => {
  fetchMock.mockResolvedValueOnce(new Response(ready(info)));
  await expect(service.discoverBiometricDevice()).resolves.toEqual({
    ok: true,
    device: { id, name, port: 11100 },
  });
});

it("supports HTTPS fallback when configured in discoverBiometricDevice", async () => {
  fetchMock.mockImplementation(async (url) => {
    if (String(url) === "https://127.0.0.1:11100/") {
      return new Response(ready("Mantra MFS110 Authentication Vendor Device Manager"));
    }
    throw new TypeError("Connection refused");
  });
  await expect(service.discoverBiometricDevice({ schemes: ["http", "https"] })).resolves.toEqual({
    ok: true,
    device: { id: "mantra-l1", name: "Mantra L1", port: 11100, protocol: "https" },
  });
});

it("fetches DEVICEINFO from the vendor infoPath", async () => {
  fetchMock.mockResolvedValueOnce(
    new Response('<DeviceInfo dpId="Morpho" rdsId="rd" rdsVer="2.0" mi="MSO1300" dc="dc-1"/>'),
  );
  await expect(service.fetchDeviceInfo(device)).resolves.toEqual({
    ok: true,
    deviceInfo: { dpId: "Morpho", rdsId: "rd", rdsVer: "2.0", mi: "MSO1300", mc: null, dc: "dc-1" },
  });
  expect(fetchMock).toHaveBeenCalledWith(
    "http://127.0.0.1:11100/getDeviceInfo",
    expect.objectContaining({ method: "DEVICEINFO" }),
  );
});

it("chooses the first ready supported device in port order and rechecks the cached port", async () => {
  fetchMock.mockImplementation(async (url) => {
    const port = new URL(String(url)).port;
    if (port === "11100") return new Response(unavailable);
    if (port === "11101") return new Response(ready("Unrecognized device"));
    if (port === "11102") return new Response('<RDService status="READY"');
    if (port === "11103") {
      await Promise.resolve();
      return new Response(ready("IDEMIA_L1_RDSERVICE"));
    }
    if (port === "11120") return new Response(ready());
    throw new TypeError("Connection refused");
  });
  const expected = { ok: true, device: { id: "morpho-l1", name: "Morpho L1", port: 11103 } };
  await expect(service.discoverBiometricDevice()).resolves.toEqual(expected);
  expect(fetchMock).toHaveBeenCalledTimes(21);
  expect(fetchMock).toHaveBeenCalledWith(
    "http://127.0.0.1:11120/",
    expect.objectContaining({ method: "RDSERVICE", redirect: "error", credentials: "omit" }),
  );
  fetchMock.mockClear();
  await expect(service.discoverBiometricDevice()).resolves.toEqual(expected);
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
    "http://127.0.0.1:11103/",
    expect.objectContaining({ method: "RDSERVICE" }),
  );

  fetchMock.mockImplementation(async (url) => {
    if (String(url) === "http://127.0.0.1:11120/") return new Response(ready());
    return new Response(unavailable);
  });
  await expect(service.discoverBiometricDevice()).resolves.toMatchObject({
    device: { id: "morpho-l0", port: 11120 },
  });
});

it("returns RD_NOT_READY when only a supported but unavailable device responds", async () => {
  fetchMock.mockResolvedValueOnce(new Response(unavailable));
  await expect(service.discoverBiometricDevice()).resolves.toEqual({
    ok: false,
    code: "RD_NOT_READY",
  });
});

it("times out parallel port probes and reports no supported device", async () => {
  vi.useFakeTimers();
  fetchMock.mockImplementation(() => new Promise(() => {}));
  const discovery = service.discoverBiometricDevice();
  await vi.advanceTimersByTimeAsync(500);
  await expect(discovery).resolves.toEqual({ ok: false, code: "DEVICE_NOT_FOUND" });
  expect(fetchMock.mock.calls.every(([, init]) => init?.signal?.aborted)).toBe(true);
});

it("cancels discovery and aborts all pending fetches", async () => {
  const controller = new AbortController();
  fetchMock.mockImplementation(() => new Promise(() => {}));
  const discovery = service.discoverBiometricDevice(controller.signal);
  controller.abort();
  await expect(discovery).rejects.toHaveProperty("name", "AbortError");
  expect(fetchMock.mock.calls.every(([, init]) => init?.signal?.aborted)).toBe(true);
});

it("captures from the vendor path and returns the original XML and device metadata", async () => {
  const pid = fixture();
  fetchMock.mockResolvedValue(new Response(pid));
  await expect(service.captureBiometric(device, captureOptions)).resolves.toEqual({
    ok: true,
    pidData: pid,
    qScore: 74,
    device: { ...device, dpId: "Morpho", rdsId: "service", mi: "model", dc: "device" },
  });
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith(
    "http://127.0.0.1:11100/capture",
    expect.objectContaining({
      method: "CAPTURE",
      headers: { "Content-Type": "text/xml; charset=utf-8" },
      body: BIOMETRIC_DEVICES["morpho-l0"].buildPidOptions(captureOptions),
    }),
  );
});

it("accepts a capture with no optional quality score", async () => {
  fetchMock.mockResolvedValue(new Response(fixture("")));
  await expect(service.captureBiometric(device, captureOptions)).resolves.toMatchObject({
    ok: true,
    qScore: null,
  });
});

it("rejects poor quality using the flow's threshold", async () => {
  fetchMock.mockResolvedValue(new Response(fixture()));
  await expect(
    service.captureBiometric(device, { ...captureOptions, minQuality: 75 }),
  ).resolves.toEqual({
    ok: false,
    code: "POOR_QUALITY",
    qScore: 74,
  });
});

it.each([
  ["700", "CAPTURE_TIMEOUT"],
  ["710", "RD_NOT_READY"],
  ["720", "RD_NOT_READY"],
  ["740", "RD_NOT_READY"],
] as const)("maps vendor response code %s", async (errCode, code) => {
  fetchMock.mockResolvedValue(new Response(`<PidData><Resp errCode="${errCode}"/></PidData>`));
  await expect(service.captureBiometric(device, captureOptions)).resolves.toEqual({
    ok: false,
    code,
  });
});

it("keeps vendor error details as structured fields", async () => {
  fetchMock.mockResolvedValue(
    new Response('<PidData><Resp errCode="730" errInfo="Capture failed"/></PidData>'),
  );
  await expect(service.captureBiometric(device, captureOptions)).resolves.toEqual({
    ok: false,
    code: "CAPTURE_FAILED",
    errCode: "730",
    errInfo: "Capture failed",
  });
});

it.each([
  "<PidData><Resp",
  '<other><Resp errCode="0"/></other>',
  '<PidData><Resp errCode="0"/><DeviceInfo/></PidData>',
  fixture('qScore="junk"'),
])("rejects malformed or incomplete capture XML", async (xml) => {
  fetchMock.mockResolvedValue(new Response(xml));
  await expect(service.captureBiometric(device, captureOptions)).resolves.toEqual({
    ok: false,
    code: "CAPTURE_FAILED",
  });
});

it("requires a detected device on an RD-service port", async () => {
  const missing = { ok: false, code: "DEVICE_NOT_FOUND" };
  await expect(service.captureBiometric(undefined, captureOptions)).resolves.toEqual(missing);
  await expect(
    service.captureBiometric({ ...device, port: 8080 }, captureOptions),
  ).resolves.toEqual(missing);
  expect(fetchMock).not.toHaveBeenCalled();
});

it("bounds response body reads by the capture timeout", async () => {
  vi.useFakeTimers();
  fetchMock.mockResolvedValue(new Response(new ReadableStream({})));
  const capture = service.captureBiometric(device, captureOptions);
  await vi.advanceTimersByTimeAsync(2000);
  await expect(capture).resolves.toEqual({ ok: false, code: "CAPTURE_TIMEOUT" });
  expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
});

it("keeps PID XML and encrypted data out of errors and console calls", async () => {
  const consoleCalls = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
    vi.spyOn(console, method).mockImplementation(() => {}),
  );
  const xml = fixture();
  fetchMock.mockRejectedValueOnce(new Error(xml));
  await expect(service.captureBiometric(device, captureOptions)).resolves.toEqual({
    ok: false,
    code: "CAPTURE_FAILED",
  });
  const encodedXml = xml.replaceAll("<", "&lt;").replaceAll('"', "&quot;");
  for (const diagnostic of [encodedXml, "Echoed fake-sensitive-pid"]) {
    fetchMock.mockResolvedValueOnce(
      new Response(
        `<PidData><Resp errCode="730" errInfo="${diagnostic}"/><Data>fake-sensitive-pid</Data></PidData>`,
      ),
    );
    const result = await service.captureBiometric(device, captureOptions);
    expect(result).toMatchObject({ ok: false, code: "CAPTURE_FAILED", errCode: "730" });
    expect(JSON.stringify(result)).not.toContain("fake-sensitive-pid");
  }
  const controller = new AbortController();
  fetchMock.mockImplementationOnce(() => new Promise(() => {}));
  const pending = service.captureBiometric(device, captureOptions, controller.signal);
  controller.abort(new Error(xml));
  await expect(pending).rejects.toMatchObject({
    name: "AbortError",
    message: "RD service request cancelled.",
  });
  for (const spy of consoleCalls) expect(spy).not.toHaveBeenCalled();
});
