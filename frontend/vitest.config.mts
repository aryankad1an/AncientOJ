import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "") } },
  test: {
    environment: "jsdom",
    setupFiles: ["./tests/late.ts", "./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    // longer than one wait in a test may take (tests/settled.ts), so that it is the wait that says what is missing
    testTimeout: 30_000,
    restoreMocks: true,
    clearMocks: true,
    unstubGlobals: true,
  },
});
