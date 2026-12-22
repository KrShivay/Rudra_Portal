import { createRspackConfig } from "@rd/config/rspack";

export default (_, argv) =>
  createRspackConfig({
    name: "devices",
    directory: import.meta.dirname,
    port: 4213,
    mode: argv.mode,
    exposes: { "./routes": "./src/routes.ts" },
  });
