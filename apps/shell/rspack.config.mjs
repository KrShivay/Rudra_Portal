import { createRspackConfig } from "@rd/config/rspack";
import { resolve } from "node:path";
export default (_, argv) => {
  const config = createRspackConfig({
    name: "shell",
    directory: import.meta.dirname,
    port: 4200,
    mode: argv.mode,
    head: '<link rel="stylesheet" href="/portal-tokens.css"><script src="/theme-init.js"></script>',
    publicAssets: [
      {
        from: resolve(import.meta.dirname, "../../packages/tokens/portal.css"),
        to: "portal-tokens.css",
      },
    ],
  });
  config.module.rules.push(
    { test: /\.css$/, type: "css/auto" },
    { test: /\.woff2$/, type: "asset/resource" },
  );
  return config;
};
