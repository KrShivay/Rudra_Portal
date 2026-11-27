import { createRspackConfig } from "@rd/config/rspack";
export default (_, argv) => {
  const config = createRspackConfig({
    name: "dashboard",
    directory: import.meta.dirname,
    port: 4201,
    mode: argv.mode,
    exposes: { "./routes": "./src/routes.ts" },
  });
  if (argv.mode === "production") {
    // Production assets use release-pinned URLs. Prefer smaller IDs for this remote.
    config.optimization = {
      ...config.optimization,
      moduleIds: "natural",
      chunkIds: "total-size",
    };
  }
  return config;
};
