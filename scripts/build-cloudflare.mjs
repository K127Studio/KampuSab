// Builds the app for Cloudflare. Run: npm run build:cloudflare
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const { status } = spawnSync("npx opennextjs-cloudflare build", { shell: true, stdio: "inherit" });
if (status) process.exit(status);

// OpenNext copies the values of the .env files into the worker, Gemini key included. On Cloudflare
// the settings are its own variables and secrets, so take them out.
writeFileSync(".open-next/cloudflare/next-env.mjs", "export const production = {}, development = {}, test = {};\n");

const secrets = [".env", ".env.local", ".env.production", ".env.production.local"]
  .flatMap((file) => { try { return readFileSync(file, "utf8").split("\n"); } catch { return []; } })
  .map((row) => /^\s*(?:export\s+)?\w*(?:KEY|TOKEN|SECRET)\w*\s*=\s*["']?([^"'\s]{8,})/.exec(row)?.[1])
  .filter(Boolean);
const leaks = readdirSync(".open-next", { recursive: true })
  .map((name) => path.join(".open-next", name))
  .filter((file) => statSync(file).isFile())
  .filter((file) => { const content = readFileSync(file); return secrets.some((s) => content.includes(s)); });
if (leaks.length) {
  console.error(`A secret of the .env files is in: ${leaks.join(", ")}`);
  process.exit(1);
}
