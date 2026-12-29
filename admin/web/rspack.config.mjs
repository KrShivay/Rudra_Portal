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
    // Keep common async vendors below maxAssetSize and load Zod with the onboarding editor.
    config.optimization = {
      ...config.optimization,
      mangleExports: "size",
      splitChunks: {
        chunks: "async",
        cacheGroups: {
          // Share code used by multiple lazy pages, including the two config editors.
          default: { minChunks: 2, minSize: 0, reuseExistingChunk: true },
          defaultVendors: false,
          mui: {
            test: /[\\/]node_modules[\\/](@mui|@emotion|@popperjs|stylis)[\\/]/,
            name: "mui",
            chunks: "async",
            enforce: true,
            priority: 20,
          },
          onboardingValidation: {
            test: /[\\/]node_modules[\\/]zod[\\/]/,
            name: "onboarding-validation",
            chunks: "async",
            enforce: true,
            priority: 30,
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
