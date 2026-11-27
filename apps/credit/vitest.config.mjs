import { vitestPreset } from "@rd/config/vitest";

export default {
  ...vitestPreset,
  test: {
    ...vitestPreset.test,
    server: {
      deps: {
        ...vitestPreset.test.server.deps,
        inline: [...vitestPreset.test.server.deps.inline, /react-hook-form/],
      },
    },
  },
};
