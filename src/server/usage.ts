import "server-only";
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * New videos each session may translate in a day. They are counted apart from the projects, so that
 * deleting one does not give a turn back. One small file holds the counts of the current day.
 */
const ROOT = path.join(/* turbopackIgnore: true */ process.cwd(), "data", "usage");
const DEFAULT_LIMIT = 5;

/** `KAMPUSAB_DAILY_LIMIT`, where 0 means no limit. */
export function dailyLimit(): number {
  const value = process.env.KAMPUSAB_DAILY_LIMIT?.trim();
  const limit = value ? Number(value) : DEFAULT_LIMIT;
  if (!Number.isInteger(limit) || limit < 0) return DEFAULT_LIMIT;
  return limit === 0 ? Infinity : limit;
}

/** The day in Cambodia, such as "2026-12-23". */
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Phnom_Penh" }).format(new Date());

async function counts(day: string): Promise<Record<string, number>> {
  try {
    return JSON.parse(await readFile(path.join(ROOT, `${day}.json`), "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}

/** Undefined when there is no limit. */
export async function videosLeft(owner: string): Promise<number | undefined> {
  const limit = dailyLimit();
  if (limit === Infinity) return undefined;
  return Math.max(0, limit - ((await counts(today()))[owner] ?? 0));
}

// One at a time, so that two requests together cannot both take the last turn. Pages and actions
// are bundled apart, so it lives on globalThis.
const shared = globalThis as typeof globalThis & { kampusabUsage?: Promise<unknown> };

/** Takes one of today's turns, or fails when none is left. */
export function takeTurn(owner: string): Promise<void> {
  const task = async () => {
    const day = today();
    const used = await counts(day);
    if ((used[owner] ?? 0) >= dailyLimit()) throw new Error("dailyLimit");
    used[owner] = (used[owner] ?? 0) + 1;
    await mkdir(ROOT, { recursive: true });
    const file = path.join(ROOT, `${day}.json`);
    await writeFile(`${file}.tmp`, JSON.stringify(used), "utf8");
    await rename(`${file}.tmp`, file);
    const old = (await readdir(ROOT)).filter((name) => name.endsWith(".json") && name < `${day}.json`);
    await Promise.all(old.map((name) => rm(path.join(ROOT, name), { force: true })));
  };
  const next = (shared.kampusabUsage ?? Promise.resolve()).then(task, task);
  shared.kampusabUsage = next.catch(() => undefined);
  return next;
}
