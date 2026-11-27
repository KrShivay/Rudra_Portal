import { builtinEnvironments } from "vitest/runtime";

export default {
  ...builtinEnvironments.jsdom,
  name: "jsdom-node-fetch",
  async setup(global, options) {
    const { AbortController, AbortSignal } = global;
    const environment = await builtinEnvironments.jsdom.setup(global, options);
    global.AbortController = AbortController;
    global.AbortSignal = AbortSignal;
    return environment;
  },
};
