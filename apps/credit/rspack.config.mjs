import { createRspackConfig } from "@rd/config/rspack";
export default (_, argv) =>
  createRspackConfig({
    name: "credit",
    directory: import.meta.dirname,
    port: 4202,
    mode: argv.mode,
    exposes: { "./routes": "./src/routes.ts" },
  });
