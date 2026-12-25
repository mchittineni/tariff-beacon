import js from "@eslint/js";
import astro from "eslint-plugin-astro";
import globals from "globals";
import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

export default defineConfig(
  { ignores: ["**/dist/", "**/.astro/", "**/coverage/"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  astro.configs.recommended,
  { languageOptions: { globals: globals.node } },
  {
    // The engine also runs in the browser, so it must not depend on Node.js or the network.
    files: ["packages/engine/src/**/*.ts"],
    languageOptions: { globals: { process: "off", Buffer: "off" } },
    rules: {
      "no-restricted-globals": ["error", "fetch", "process", "Buffer", "window", "document"],
      "no-restricted-imports": ["error", { patterns: ["node:*"] }]
    }
  },
  {
    files: ["apps/web/src/service-worker.js"],
    languageOptions: { globals: globals.serviceworker }
  },
  {
    // This package handles postcodes, which must never be logged.
    files: ["packages/regions/src/**/*.ts"],
    rules: { "no-console": "error" }
  }
);
