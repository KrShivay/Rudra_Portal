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
  },
  ssr: {
    ...vitestPreset.ssr,
    noExternal: [...vitestPreset.ssr.noExternal, /@reduxjs\/toolkit/, /use-sync-external-store/],
  },
};
