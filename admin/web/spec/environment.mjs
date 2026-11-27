import { createRequire } from "node:module";
import { builtinEnvironments } from "vitest/runtime";

// The hoisted workspace can give the CommonJS React Redux shim its own React.
const testRequire = createRequire(createRequire(import.meta.url).resolve("@rd/config/vitest"));
const shimRequire = createRequire(testRequire.resolve("use-sync-external-store/shim"));
testRequire("react");
testRequire.cache[shimRequire.resolve("react")] = testRequire.cache[testRequire.resolve("react")];

export default {
  ...builtinEnvironments.jsdom,
  name: "jsdom-node-fetch",
  async setup(global, options) {
    // React Router builds native Requests, which need Node's matching abort globals.
    const { AbortController, AbortSignal } = global;
    const environment = await builtinEnvironments.jsdom.setup(global, options);
    global.AbortController = AbortController;
    global.AbortSignal = AbortSignal;
    return environment;
  },
};
