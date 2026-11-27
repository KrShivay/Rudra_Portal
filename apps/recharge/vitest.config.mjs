import { vitestPreset } from "@rd/config/vitest";

const inline = [...vitestPreset.test.server.deps.inline, "react-hook-form"];

export default {
  ...vitestPreset,
  test: {
    ...vitestPreset.test,
    server: { deps: { ...vitestPreset.test.server.deps, inline } },
  },
  ssr: { ...vitestPreset.ssr, noExternal: inline },
};
