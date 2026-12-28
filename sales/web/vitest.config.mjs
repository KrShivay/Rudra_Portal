import { vitestPreset } from "@rd/config/vitest";

export default {
  ...vitestPreset,
  resolve: {
    ...vitestPreset.resolve,
    alias: [
      {
        find: /^@rd\/api-client$/,
        replacement: import.meta.dirname + "/../../packages/api-client/src/base-api.ts",
      },
      ...vitestPreset.resolve.alias,
    ],
  },
  test: {
    ...vitestPreset.test,
    environment: new URL("./spec/environment.mjs", import.meta.url).pathname,
  },
};
