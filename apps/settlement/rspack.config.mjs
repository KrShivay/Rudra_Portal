import { createRspackConfig } from "@rd/config/rspack";

export default (_, argv) =>
  createRspackConfig({
    name: "settlement",
    directory: import.meta.dirname,
    port: 4207,
    mode: argv.mode,
    exposes: { "./routes": "./src/routes.ts" },
  });
