import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/**", "drizzle/**", "drizzle-sim/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // A promise returned without await inside try/finally can reject while the finally block
    // awaits I/O; Node then exits on the unhandled rejection.
    files: ["src/**/*.ts"],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: { "@typescript-eslint/return-await": ["error", "in-try-catch"] },
  },
);
