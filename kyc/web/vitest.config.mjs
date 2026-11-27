import { vitestPreset } from "@rd/config/vitest";

export default {
  ...vitestPreset,
  test: {
    ...vitestPreset.test,
    environment: new URL("./spec/environment.mjs", import.meta.url).pathname,
  },
};
