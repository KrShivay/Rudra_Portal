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
  return config;
};
