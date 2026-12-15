import { execSync } from "node:child_process";
import path from "node:path";
import { defineConfig } from "vitest/config";

// Integration tests run against the LOCAL Supabase stack only:
//   npx supabase start && npx supabase functions serve   (in another terminal)
//   npm run test:integration
function localStackEnv(): Record<string, string> {
  const out = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const env: Record<string, string> = {};
  for (const line of out.split(/\r?\n/)) {
    const m = line.match(/^([A-Z_]+)="?(.*?)"?$/);
    if (m) env[m[1]] = m[2];
  }
  if (!env.API_URL?.startsWith("http://127.0.0.1")) {
    throw new Error("Integration tests only run against the local Supabase stack. Run `npx supabase start` first.");
  }
  return env;
}

const stack = localStackEnv();

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "./src") } },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    testTimeout: 30_000,
    fileParallelism: false,
    env: {
      LOCAL_SUPABASE_URL: stack.API_URL,
      LOCAL_SUPABASE_ANON_KEY: stack.ANON_KEY,
      LOCAL_SUPABASE_SERVICE_ROLE_KEY: stack.SERVICE_ROLE_KEY,
    },
  },
});
