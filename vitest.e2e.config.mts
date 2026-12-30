import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

// 로컬 시험 서버를 실제로 부르는 검사 (npm run e2e). CI 의 npm test 와 따로 돈다
export default defineConfig({
  test: {
    include: ["e2e/**/*.test.ts"],
    environment: "node",
    testTimeout: 120_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
  resolve: {
    alias: { "@": fileURLToPath(new URL("./", import.meta.url)) },
  },
});
