import { vitestPreset } from "@rd/config/vitest";

export default {
  ...vitestPreset,
  test: {
    ...vitestPreset.test,
    environment: "node",
    setupFiles: [],
  },
};
