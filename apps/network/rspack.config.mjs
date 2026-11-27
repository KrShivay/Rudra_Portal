import { createRspackConfig } from "@rd/config/rspack";

export default (_, argv) =>
  createRspackConfig({
    name: "network",
    directory: import.meta.dirname,
    port: 4212,
    mode: argv.mode,
    exposes: { "./routes": "./src/routes.ts" },
  });
