import { vitestPreset } from "@rd/config/vitest";

export default {
  ...vitestPreset,
  test: {
    ...vitestPreset.test,
    server: {
      deps: {
        ...vitestPreset.test.server.deps,
        inline: [
          ...vitestPreset.test.server.deps.inline,
          /@reduxjs\/toolkit/,
          /use-sync-external-store/,
        ],
      },
    },
    environment: new URL("./spec/environment.mjs", import.meta.url).pathname,
  },
  ssr: {
    ...vitestPreset.ssr,
    noExternal: [...vitestPreset.ssr.noExternal, /@reduxjs\/toolkit/, /use-sync-external-store/],
  },
};
