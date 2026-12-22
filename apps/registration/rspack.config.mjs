import { createRspackConfig } from "@rd/config/rspack";

export default (_, argv) =>
  createRspackConfig({
    name: "registration",
    directory: import.meta.dirname,
    port: 4214,
    mode: argv.mode,
    exposes: { "./routes": "./src/routes.ts" },
  });
