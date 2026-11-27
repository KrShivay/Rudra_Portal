import { createRspackConfig } from "@rd/config/rspack";

export default (_, argv) =>
  createRspackConfig({
    name: "aeps",
    directory: import.meta.dirname,
    port: 4206,
    mode: argv.mode,
    exposes: { "./routes": "./src/routes.ts" },
  });
