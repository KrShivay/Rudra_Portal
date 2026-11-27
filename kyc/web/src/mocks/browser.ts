import { setupWorker } from "msw/browser";
import { createMocks } from "./handlers";

export async function startMocks(origin: string) {
  const worker = setupWorker(...createMocks(origin).handlers);
  await worker.start({ onUnhandledRequest: "bypass", quiet: true });
}
