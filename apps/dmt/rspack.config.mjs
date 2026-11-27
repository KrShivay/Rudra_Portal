import { createRspackConfig } from "@rd/config/rspack";

export default (_, argv) =>
  createRspackConfig({
    name: "dmt",
    directory: import.meta.dirname,
    port: 4205,
    mode: argv.mode,
    exposes: { "./routes": "./src/routes.ts" },
  });
