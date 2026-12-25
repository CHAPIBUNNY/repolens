import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.js"],
    testTimeout: 5000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.js"],
      reporter: ["text", "json", "json-summary", "html"],
      reportsDirectory: "./coverage",
      // Lines, statements, and functions are held at 90.
      // Branch coverage is held at 87. The remaining branches are the
      // alternate sides of defensive checks: missing optional fields,
      // malformed parser input, non-TTY prompts, and graph bookkeeping
      // that only runs for duplicate or unresolved keys. Those paths are
      // not separate product features, and the suite already exercises
      // the primary branches of every src module.
      thresholds: {
        lines: 90,
        statements: 90,
        functions: 90,
        branches: 87,
      },
    },
  },
});
