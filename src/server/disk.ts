import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Store } from "./library";

/** One file for each project, and one with the turns of the day, in the folder `data`. */
const ROOT = path.join(/* turbopackIgnore: true */ process.cwd(), "data");
const PROJECTS = path.join(ROOT, "projects");
const USAGE = path.join(ROOT, "usage");

const fileOf = (id: string) => path.join(PROJECTS, `${id}.json`);

async function readJson<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}
async function writeJson(file: string, value: unknown) {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(value), "utf8");
  await rename(`${file}.tmp`, file);
}

export const disk: Store = {
  async ids() {
    const names = await readdir(PROJECTS).catch(() => [] as string[]);
    return names.filter((n) => /^[a-f0-9]{12}\.json$/.test(n)).map((n) => n.slice(0, -5));
  },
  read: (id) => readJson(fileOf(id)),
  write: (project) => writeJson(fileOf(project.id), project),
  remove: (id) => rm(fileOf(id), { force: true }),
  lastVisit: async (id) => (await stat(fileOf(id))).mtimeMs,
  visit: (id) => utimes(fileOf(id), new Date(), new Date()),
  turns: async (day) => (await readJson<Record<string, number>>(path.join(USAGE, `${day}.json`))) ?? {},
  async saveTurns(day, turns) {
    await writeJson(path.join(USAGE, `${day}.json`), turns);
    const old = (await readdir(USAGE)).filter((name) => name.endsWith(".json") && name !== `${day}.json`);
    await Promise.all(old.map((name) => rm(path.join(USAGE, name), { force: true })));
  },
};
