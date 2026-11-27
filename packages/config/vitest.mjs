import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { dirname } from "node:path";
const require = createRequire(import.meta.url);
const muiAliases = Object.fromEntries(
  [
    "@mui/material",
    "@mui/system",
    "@mui/utils",
    "@mui/private-theming",
    "@mui/styled-engine",
    "@mui/base",
  ].map((name) => [
    name,
    dirname(require.resolve(name + "/package.json")) +
      (["@mui/system", "@mui/utils"].includes(name) ? "/esm" : ""),
  ]),
);
const esmAliases = Object.fromEntries(
  [
    "@emotion/react",
    "@emotion/styled",
    "@emotion/use-insertion-effect-with-fallbacks",
    "react-router",
    "react-router-dom",
    "react-redux",
  ].map((name) => {
    const manifest = require(name + "/package.json");
    return [name, dirname(require.resolve(name + "/package.json")) + "/" + manifest.module];
  }),
);
const inlineDeps = [/@mui\//, /@emotion\//, /react-router/, /react-redux/, /@reduxjs\/toolkit/];
export const vitestPreset = {
  test: {
    environment: "jsdom",
    include: ["spec/**/*.spec.{ts,tsx}"],
    setupFiles: [fileURLToPath(new URL("./setup.ts", import.meta.url))],
    restoreMocks: true,
    // Multi-step UI specs exceed 5 s when every workspace runs in parallel (frontend:test).
    testTimeout: 15_000,
    server: {
      deps: { fallbackCJS: false, inline: inlineDeps },
    },
  },
  ssr: {
    resolve: { mainFields: ["module", "main"] },
    noExternal: inlineDeps,
  },
  resolve: {
    mainFields: ["module", "main"],
    alias: [
      {
        // Deep icon imports otherwise load MUI's CommonJS renderer and legacy React.
        find: /^@mui\/icons-material\/(.+)$/,
        replacement: dirname(require.resolve("@mui/icons-material/package.json")) + "/esm/$1.js",
      },
      ...Object.entries(muiAliases).map(([name, directory]) => ({
        find: new RegExp("^" + name + "$"),
        replacement: directory + "/index.js",
      })),
      ...Object.entries(esmAliases).map(([name, replacement]) => ({
        find: new RegExp("^" + name + "$"),
        replacement,
      })),
      ...Object.entries({
        ...muiAliases,
        react: dirname(require.resolve("react/package.json")),
        "react-dom": dirname(require.resolve("react-dom/package.json")),
        "@testing-library/react": require
          .resolve("@testing-library/react")
          .replace(/index\.js$/, "@testing-library/react.esm.js"),
      }).map(([find, replacement]) => ({ find, replacement })),
    ],
    dedupe: ["react", "react-dom", "react-router", "react-router-dom", "@emotion/react"],
  },
};
