import eslint from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "server/migrations/**",
      "apps/desktop/src-tauri/gen/**",
      "apps/desktop/src-tauri/target/**",
      "archive/**",
      "output/**",
      "playwright-report/**",
      "test-results/**",
      ".playwright-cli/**",
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["apps/chrome-extension/**/*.js"],
    languageOptions: {
      globals: { chrome: "readonly", crypto: "readonly", document: "readonly", window: "readonly" },
    },
  },
  {
    files: ["apps/utools/**/*.js"],
    languageOptions: {
      globals: { window: "readonly" },
    },
  },
  {
    files: ["apps/web/public/service-worker.js"],
    languageOptions: {
      globals: { self: "readonly", caches: "readonly", fetch: "readonly", URL: "readonly" },
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
);
