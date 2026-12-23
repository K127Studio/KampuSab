import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const home = process.cwd();
const dir = mkdtempSync(path.join(tmpdir(), "kampusab-usage-"));
beforeAll(() => {
  vi.stubEnv("KAMPUSAB_DAILY_LIMIT", "");
  process.chdir(dir);
});
afterEach(() => { vi.useRealTimers(); });
afterAll(() => {
  vi.unstubAllEnvs();
  process.chdir(home);
  rmSync(dir, { recursive: true, force: true });
});

it("allows five videos a day to each session, even when asked all at once", async () => {
  const { takeTurn, videosLeft } = await import("../src/server/usage");
  mkdirSync(path.join(dir, "data", "usage"), { recursive: true });
  writeFileSync(path.join(dir, "data", "usage", "2026-12-20.json"), "{}");
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T16:59:00Z") }); // 23:59 in Cambodia

  const results = await Promise.allSettled(Array.from({ length: 7 }, () => takeTurn("ann")));
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(5);
  await expect(takeTurn("ann")).rejects.toThrow("dailyLimit");
  expect(await videosLeft("ann")).toBe(0);
  expect(await videosLeft("bob")).toBe(5);
  expect(readdirSync(path.join(dir, "data", "usage"))).toEqual(["2026-12-23.json"]);

  vi.setSystemTime(new Date("2026-12-23T17:00:00Z")); // midnight
  expect(await videosLeft("ann")).toBe(5);
  await takeTurn("ann");
  expect(await videosLeft("ann")).toBe(4);
});

it("can be changed or turned off", async () => {
  const { takeTurn, videosLeft } = await import("../src/server/usage");
  vi.stubEnv("KAMPUSAB_DAILY_LIMIT", "1");
  await takeTurn("eve");
  await expect(takeTurn("eve")).rejects.toThrow("dailyLimit");
  vi.stubEnv("KAMPUSAB_DAILY_LIMIT", "0");
  await takeTurn("eve");
  expect(await videosLeft("eve")).toBeUndefined();
});
