import { rspack } from "@rspack/core";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { checkBundleBudget } from "./bundle-budget.mjs";
const require = createRequire(import.meta.url);
const { ModuleFederationPlugin } = require("@module-federation/rspack");

function remotePage() {
  const { name } = require("../tokens/brand.json");
  const brand = name.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  const html = readFileSync(new URL("./remote-direct.html", import.meta.url), "utf8");
  return {
    inject: false,
    templateContent: html.replaceAll("__BRAND_NAME__", () => brand),
  };
}

function remotePageCss(content) {
  const { color, portalColor, font } = require("../tokens/tokens.json");
  const values = {
    ...color,
    ...portalColor,
    "font-brand": font.family.brand,
    "font-body": font.family.body,
    "font-semibold": font.weight.semibold,
    "line-tight": font.leading.tight,
    "line-normal": font.leading.normal,
  };
  return content.toString().replace(/var\(--rd-([a-z0-9-]+)\)/g, (_, token) => {
    if (!Object.hasOwn(values, token)) throw new Error(`Unknown remote page token: ${token}`);
    return values[token].replace(/\{([^}]+)\}/g, (_, alias) => color[alias]);
  });
}

// One shared scope for all v2 apps. Prefix entries also share package subpaths.
export const sharedVersions = {
  react: "18.3.1",
  "react-dom": "18.3.1",
  "react-router": "6.30.6",
  "react-router-dom": "6.30.6",
  "@mui/material": "5.14.1",
  "@mui/base": "5.0.0-beta.8",
  "@mui/system": "5.18.0",
  "@mui/styled-engine": "5.18.0",
  "@mui/utils": "5.17.1",
  "@emotion/cache": "11.14.0",
  "@emotion/react": "11.11.1",
  "@emotion/styled": "11.11.0",
  "@reduxjs/toolkit": "2.14.0",
  "react-redux": "8.1.3",
  "@rd/platform": "0.0.0",
  "@rd/api-client": "0.0.0",
  "@rd/ui": "0.0.0",
  "@rd/history": "0.0.0",
};
export const sharedSingletons = Object.fromEntries(
  Object.entries(sharedVersions).flatMap(([name, version]) =>
    [name, name + "/"].map((key) => [
      key,
      {
        singleton: true,
        requiredVersion: version,
        strictVersion: name === "react" || name === "@rd/platform",
      },
    ]),
  ),
);
export function createRspackConfig({
  name,
  directory,
  port,
  mode = "development",
  exposes = {},
  federation = true,
  title = "Agent portal",
  head = "",
  publicAssets = [],
}) {
  const appRequire = createRequire(directory + "/package.json");
  const productionRemote = mode === "production" && federation && Object.keys(exposes).length > 0;
  return {
    context: directory,
    mode,
    performance: {
      hints: mode === "production" ? "error" : false,
      maxEntrypointSize: 250000,
      maxAssetSize: 525000,
    },
    // CLI lazy compilation needs HMR; runtime federation uses ordinary async chunks.
    lazyCompilation: false,
    entry: "./src/index.ts",
    output: {
      path: directory + "/dist",
      publicPath: "auto",
      uniqueName: "v2_" + name,
      clean: true,
      ...(!federation && mode === "production"
        ? { filename: "[name].[contenthash].js", chunkFilename: "[name].[contenthash].js" }
        : {}),
    },
    // maxSize counts module source before tree-shaking: the whole @rd/ui barrel (~190 KB) made
    // rspack split admin-web chunks early and lose gzip efficiency, although the unused UI is dropped.
    ...(mode === "production"
      ? {
          optimization: {
            // Shorter export names keep the shared fallbacks inside their budget.
            mangleExports: "size",
            ...(!federation && { splitChunks: { chunks: "async", maxSize: 500000 } }),
          },
        }
      : {}),
    resolve: {
      extensions: [".tsx", ".ts", ".js", ".json"],
      // Keep legacy React peers out of every v2 package subpath, including JSX runtimes.
      alias: {
        react: dirname(appRequire.resolve("react/package.json")),
        "react-dom": dirname(appRequire.resolve("react-dom/package.json")),
      },
    },
    module: {
      rules: [
        {
          test: /\.svg$/,
          oneOf: [{ resourceQuery: /^\?raw$/, type: "asset/source" }, { type: "asset/resource" }],
        },
        { test: /\.png$/, type: "asset/resource" },
        {
          test: /\.[jt]sx?$/,
          exclude: /node_modules/,
          use: [
            {
              loader: "builtin:swc-loader",
              options: {
                jsc: {
                  target: "es2022",
                  parser: { syntax: "typescript", tsx: true },
                  transform: { react: { runtime: "automatic" } },
                },
              },
            },
          ],
        },
      ],
    },
    plugins: [
      ...(mode === "production"
        ? [
            {
              apply: (compiler) => {
                compiler.hooks.afterEmit.tap("BundleBudget", (compilation) => {
                  try {
                    checkBundleBudget(name, directory + "/dist");
                  } catch (error) {
                    compilation.errors.push(error);
                  }
                });
              },
            },
          ]
        : []),
      new rspack.HtmlRspackPlugin(
        productionRemote
          ? remotePage()
          : {
              // Root-relative entry scripts so deep links (/recover/password) load /main.js.
              publicPath: "/",
              templateContent: `<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>${head}</head><body><div id="root"></div></body></html>`,
            },
      ),
      new rspack.CopyRspackPlugin({
        patterns: [
          {
            from: directory + "/public",
            // Production deploys inject /config.json at release time via prepare-frontend.mjs.
            ...(mode === "production"
              ? { globOptions: { ignore: ["**/config.json"] }, noErrorOnMissing: true }
              : {}),
          },
          ...publicAssets,
          ...(productionRemote
            ? [
                {
                  from: fileURLToPath(new URL("./remote-direct.css", import.meta.url)),
                  to: "remote-direct.css",
                  transform: remotePageCss,
                },
              ]
            : []),
          ...(mode === "development"
            ? [{ from: require.resolve("msw/mockServiceWorker.js"), to: "mockServiceWorker.js" }]
            : []),
        ],
      }),
      ...(federation
        ? [
            new ModuleFederationPlugin({
              name: "v2_" + name,
              filename: "remoteEntry.js",
              manifest: true,
              dev: {
                disableLiveReload: true,
                disableHotTypesReload: true,
                disableDynamicRemoteTypeHints: true,
              },
              exposes,
              shared: sharedSingletons,
              dts: {
                generateTypes: productionRemote
                  ? { abortOnError: true, compileInChildProcess: false }
                  : false,
                consumeTypes: false,
              },
            }),
          ]
        : []),
    ],
    watchOptions: { ignored: ["**/node_modules/**", "**/dist/**"] },
    devServer: {
      host: "127.0.0.1",
      port,
      hot: false,
      liveReload: false,
      historyApiFallback: true,
      headers: { "Access-Control-Allow-Origin": "*" },
      static: { directory: directory + "/public" },
      client: { overlay: true },
    },
    devtool: mode === "development" ? "source-map" : false,
  };
}
