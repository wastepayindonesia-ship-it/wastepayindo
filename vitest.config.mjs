import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    // Scratch contains generated sandbox snapshots, not independent tests.
    exclude: ["**/node_modules/**", "**/pi-dev/**", "**/dist/**", "**/.agents/**", "**/scratch/**", "**/*.test.mjs"],
    fileParallelism: false,
    maxConcurrency: 1,
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
