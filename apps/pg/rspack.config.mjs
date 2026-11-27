import { createRspackConfig } from "@rd/config/rspack";

export default (_, argv) =>
  createRspackConfig({
    name: "pg",
    directory: import.meta.dirname,
    port: 4209,
    mode: argv.mode,
    exposes: { "./routes": "./src/routes.ts" },
  });
