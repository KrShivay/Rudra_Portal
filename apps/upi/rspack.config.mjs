import { createRspackConfig } from "@rd/config/rspack";

export default (_, argv) =>
  createRspackConfig({
    name: "upi",
    directory: import.meta.dirname,
    port: 4208,
    mode: argv.mode,
    exposes: { "./routes": "./src/routes.ts" },
  });
