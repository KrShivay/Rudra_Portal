import js from "@eslint/js";
import ts from "typescript-eslint";
import hooks from "eslint-plugin-react-hooks";
import globals from "globals";
import requireTestId from "./eslint-rules/require-test-id.mjs";
const boundaries = {
  patterns: ["@rd/shell", "@rd/dashboard", "**/apps/**", "**/shell/**", "**/dashboard/**"],
};
// UI rule 2: modals close only on an explicit action, so screens use the guarded @rd/ui Dialog.
const guardedDialog = "Use Dialog from @rd/ui (no backdrop or Escape close).";
const config = ts.config(
  { ignores: ["dist/**", "node_modules/**", "**/generated*.ts", "public/mockServiceWorker.js"] },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      "no-restricted-imports": [
        "error",
        {
          ...boundaries,
          paths: [
            { name: "@mui/material", importNames: ["Dialog"], message: guardedDialog },
            { name: "@mui/material/Dialog", message: guardedDialog },
          ],
        },
      ],
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
    },
  },
  {
    files: ["**/*.tsx"],
    plugins: { "react-hooks": hooks },
    rules: hooks.configs.recommended.rules,
  },
);
export default config;

function webConfig(severity) {
  return [
    ...config,
    {
      files: ["**/*.{jsx,tsx}"],
      ignores: ["**/{spec,specs,test,tests,__tests__,__specs__}/**", "**/*.{spec,test}.{jsx,tsx}"],
      plugins: { rd: { rules: { "require-test-id": requireTestId } } },
      rules: { "rd/require-test-id": severity },
    },
  ];
}

export const webAppConfig = webConfig("error");
export const shellConfig = webConfig("error");

// @rd/ui wraps the MUI Dialog itself, so it keeps only the package boundaries.
export const uiPackageConfig = [
  ...config,
  { rules: { "no-restricted-imports": ["error", boundaries] } },
];
