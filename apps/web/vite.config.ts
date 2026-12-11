import { fileURLToPath } from "node:url";
import path from "node:path";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "@finance/money": path.resolve(repoRoot, "packages/money/src/index.ts"),
      "@finance/contracts": path.resolve(
        repoRoot,
        "packages/contracts/src/index.ts",
      ),
      zod: path.resolve(__dirname, "node_modules/zod"),
    },
    dedupe: ["react", "react-dom", "zod"],
  },
  server: {
    port: 5173,
    fs: {
      allow: [repoRoot],
    },
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    testTimeout: 15000,
    fileParallelism: false,
    maxWorkers: 1,
    minWorkers: 1,
  },
});
