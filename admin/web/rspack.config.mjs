import { createRequire } from "node:module";
import { dirname } from "node:path";
import { createRspackConfig } from "@rd/config/rspack";
const require = createRequire(import.meta.url);
export default (_, argv) => {
  const config = createRspackConfig({
    name: "admin-web",
    directory: import.meta.dirname,
    port: 4300,
    mode: argv.mode,
    federation: false,
    title: "Back office",
  });
  config.resolve.alias["@mui/icons-material"] =
    dirname(require.resolve("@mui/icons-material/package.json")) + "/esm";
  config.resolve.alias["react-redux"] = dirname(require.resolve("react-redux/package.json"));
  config.module.rules.push(
    { test: /\.css$/, type: "css/auto" },
    { test: /\.woff2$/, type: "asset/resource" },
  );
  if (argv.mode === "production") {
    // Keep async vendors in two balanced chunks well under maxAssetSize (525 KB) instead of
    // letting maxSize (which counts untree-shaken source) shatter the bundle into 12 chunks.
    config.optimization = {
      ...config.optimization,
      splitChunks: {
        chunks: "async",
        cacheGroups: {
          default: false,
          defaultVendors: false,
          mui: {
            test: /[\\/]node_modules[\\/](@mui|@emotion|@popperjs|stylis)[\\/]/,
            name: "mui",
            chunks: "async",
            enforce: true,
            priority: 20,
          },
          vendors: {
            test: /[\\/]node_modules[\\/]/,
            name: "vendors",
            chunks: "async",
            enforce: true,
            priority: 10,
          },
        },
      },
    };
  }
  return config;
};
