import { rspack } from "@rspack/core";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { createRspackConfig } from "@rd/config/rspack";

const require = createRequire(import.meta.url);
export default (_, argv) => {
  const config = createRspackConfig({
    name: "sales-web",
    directory: import.meta.dirname,
    port: 4320,
    mode: argv.mode,
    federation: false,
    title: "Sales",
  });
  // The shared production budget plugin uses a fixed list. This app checks its own budget.
  if (argv.mode === "production") {
    config.plugins.shift();
    // Keep the bootstrap dependencies in fewer chunks for better gzip compression.
    config.optimization.splitChunks.maxSize = 750000;
  }
  if (argv.mode === "development") {
    config.plugins.push(
      new rspack.DefinePlugin({
        "process.env.SALES_MOCK": JSON.stringify(process.env.SALES_MOCK ?? ""),
      }),
    );
  }
  // LocationGate only needs the geo state, not the agent endpoints.
  config.resolve.alias["@rd/api-client$"] =
    import.meta.dirname + "/../../packages/api-client/src/base-api.ts";
  config.resolve.alias["@mui/icons-material"] =
    dirname(require.resolve("@mui/icons-material/package.json")) + "/esm";
  config.module.rules.push(
    { test: /\.css$/, type: "css/auto" },
    { test: /\.woff2$/, type: "asset/resource" },
  );
  return config;
};
