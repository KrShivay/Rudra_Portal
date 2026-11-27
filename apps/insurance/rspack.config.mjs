import { createRspackConfig } from "@rd/config/rspack";

export default (_, argv) =>
  createRspackConfig({
    name: "insurance",
    directory: import.meta.dirname,
    port: 4210,
    mode: argv.mode,
    exposes: { "./routes": "./src/routes.ts" },
  });
