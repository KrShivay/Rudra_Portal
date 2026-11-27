import { createRspackConfig } from "@rd/config/rspack";
export default (_, argv) =>
  createRspackConfig({
    name: "recharge",
    directory: import.meta.dirname,
    port: 4203,
    mode: argv.mode,
    exposes: { "./routes": "./src/routes.ts" },
  });
