import { defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config";

// Unit tests only. Integration tests against the local Supabase stack live in
// tests/integration and run with `npm run test:integration`.
export default defineConfig((env) =>
  mergeConfig(viteConfig(env), {
    test: {
      include: ["src/**/*.test.{ts,tsx}", "tests/adjudicator/**/*.test.ts", "tests/evals/**/*.test.ts", "tests/alerts/**/*.test.ts"],
    },
  }),
);
