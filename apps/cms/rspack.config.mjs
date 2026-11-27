import { createRspackConfig } from "@rd/config/rspack";

export default (_, argv) =>
  createRspackConfig({
    name: "cms",
    directory: import.meta.dirname,
    port: 4211,
    mode: argv.mode,
    exposes: { "./routes": "./src/routes.ts" },
  });
