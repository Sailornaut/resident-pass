import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

if (existsSync(".env.local")) loadEnvFile(".env.local");

// The seed and browser tests create and clean up synthetic records.
for (const address of [
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
]) {
  if (!address || !["localhost", "127.0.0.1", "[::1]"].includes(new URL(address).hostname)) {
    throw new Error("The end-to-end suite requires local Supabase and app URLs.");
  }
}

// Launch JS entry points with Node so Windows needs no shell or .cmd shims.
const resolve = createRequire(import.meta.url).resolve;
function run(...args: string[]) {
  const result = spawnSync(process.execPath, args, { stdio: "inherit", env: process.env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const supabase = resolve("supabase/dist/supabase.js");
run(supabase, "start", "--exclude",
  "realtime,storage-api,imgproxy,postgres-meta,studio,edge-runtime,logflare,vector,supavisor");
run(supabase, "migration", "up", "--local");
run("--import", "tsx", resolve("../database/seed/index.ts"));
run(resolve("@playwright/test/cli"), "test", ...process.argv.slice(2));
