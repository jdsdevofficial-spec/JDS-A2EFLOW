import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  // Next.js requires `jsx: "preserve"` in tsconfig, which leaves esbuild to
  // decide the JSX runtime. Without an explicit jsxInject the components compile
  // for the classic runtime and blow up with "React is not defined" — so the
  // automatic runtime is stated here instead.
  esbuild: {
    jsx: "automatic",
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    setupFiles: ["tests/setup.ts"],
  },
});
