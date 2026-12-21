import { rspack } from "@rspack/core";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { createRspackConfig } from "@rd/config/rspack";

const require = createRequire(import.meta.url);
export default (_, argv) => {
  const config = createRspackConfig({
    name: "kyc-web",
    directory: import.meta.dirname,
    port: 4310,
    mode: argv.mode,
    federation: false,
    title: "KYC",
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
        "process.env.KYC_MOCK": JSON.stringify(process.env.KYC_MOCK ?? ""),
      }),
    );
  }
  config.resolve.alias["@mui/icons-material"] =
    dirname(require.resolve("@mui/icons-material/package.json")) + "/esm";
  config.module.rules.push(
    { test: /\.css$/, type: "css/auto" },
    { test: /\.woff2$/, type: "asset/resource" },
  );
  return config;
};
