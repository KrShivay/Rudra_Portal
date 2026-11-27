import { useCallback, useEffect, useRef, useState } from "react";
import {
  captureBiometric,
  discoverBiometricDevice,
  type CaptureError,
  type CaptureOptions,
  type CaptureResult,
  type DetectedBiometricDevice,
  type DiscoveryResult,
} from "./rd-service";

type CaptureState = {
  status: "idle" | "detecting" | "ready" | "capturing" | "captured" | "error";
  device?: DetectedBiometricDevice;
  pidData?: string;
  qScore?: number | null;
  error?: CaptureError;
};

export function useBiometricCapture() {
  const [state, setState] = useState<CaptureState>({ status: "idle" });
  const active = useRef<AbortController>();
  const device = useRef<DetectedBiometricDevice>();

  const cancel = useCallback(() => {
    active.current?.abort();
    active.current = undefined;
    device.current = undefined;
  }, []);
  useEffect(() => cancel, [cancel]);

  const reset = useCallback(() => {
    cancel();
    setState({ status: "idle" });
  }, [cancel]);

  const detect = useCallback(async (): Promise<DiscoveryResult | undefined> => {
    if (active.current) return;
    const operation = new AbortController();
    active.current = operation;
    device.current = undefined;
    setState({ status: "detecting" });
    const result = await discoverBiometricDevice(operation.signal).catch((): DiscoveryResult => ({
      ok: false,
      code: "DEVICE_NOT_FOUND",
    }));
    if (operation.signal.aborted) return;
    active.current = undefined;
    if (result.ok) {
      device.current = result.device;
      setState({ status: "ready", device: result.device });
    } else {
      setState({ status: "error", error: result });
    }
    return result;
  }, []);

  const capture = useCallback(
    async (options: CaptureOptions): Promise<CaptureResult | undefined> => {
      if (active.current) return;
      const currentDevice = device.current;
      if (!currentDevice) {
        const error = { ok: false, code: "DEVICE_NOT_FOUND" } as const;
        setState({ status: "error", error });
        return error;
      }
      const operation = new AbortController();
      active.current = operation;
      setState({ status: "capturing", device: currentDevice });
      const result = await captureBiometric(currentDevice, options, operation.signal).catch(
        (): CaptureResult => ({ ok: false, code: "CAPTURE_FAILED" }),
      );
      if (operation.signal.aborted) return;
      active.current = undefined;
      if (result.ok) {
        setState({
          status: "captured",
          device: result.device,
          pidData: result.pidData,
          qScore: result.qScore,
        });
      } else {
        if (result.code === "RD_NOT_READY") device.current = undefined;
        setState({ status: "error", device: device.current, error: result });
      }
      return result;
    },
    [],
  );

  return { ...state, detect, capture, reset };
}

export type BiometricCapture = ReturnType<typeof useBiometricCapture>;
