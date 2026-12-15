import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@localhost:55432/prxmpt_test";

const shared = {
  resolve: {
    alias: { "~": fileURLToPath(new URL("./src", import.meta.url)) },
  },
};

export default defineConfig({
  test: {
    projects: [
      {
        ...shared,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts"],
          exclude: ["src/**/*.int.test.ts"],
        },
      },
      {
        test: {
          name: "cli",
          include: ["cli/**/*.test.ts"],
        },
      },
      {
        ...shared,
        test: {
          name: "components",
          include: ["src/**/*.test.tsx"],
          environment: "jsdom",
          setupFiles: ["tests/helpers/setup-dom.ts"],
        },
      },
      {
        ...shared,
        test: {
          name: "integration",
          include: ["src/**/*.int.test.ts"],
          globalSetup: ["tests/helpers/migrate-test-db.ts"],
          // One shared database: run files one at a time.
          fileParallelism: false,
          // next-auth imports "next/server" without an extension, which
          // Node's ESM loader rejects; let Vite resolve it instead.
          server: { deps: { inline: ["next-auth"] } },
          env: {
            DATABASE_URL: TEST_DATABASE_URL,
            AUTH_GITHUB_ID: "test",
            AUTH_GITHUB_SECRET: "test",
            AUTH_SECRET: "test-secret",
          },
        },
      },
    ],
  },
});
