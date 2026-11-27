import { createRspackConfig } from "@rd/config/rspack";
export default (_, argv) =>
  createRspackConfig({
    name: "bbps",
    directory: import.meta.dirname,
    port: 4204,
    mode: argv.mode,
    exposes: { "./routes": "./src/routes.ts" },
  });
