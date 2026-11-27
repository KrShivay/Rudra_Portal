import { createRequire } from "node:module";
import { dirname } from "node:path";
import { vitestPreset } from "@rd/config/vitest";

const icons =
  dirname(createRequire(import.meta.url).resolve("@mui/icons-material/package.json")) + "/esm";
export default {
  ...vitestPreset,
  resolve: {
    ...vitestPreset.resolve,
    alias: [...vitestPreset.resolve.alias, { find: "@mui/icons-material", replacement: icons }],
  },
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
