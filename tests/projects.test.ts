import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { FakeTranslator, type Translator } from "../src/core/translator";
import type { Project } from "../src/lib/project";

const ID = "0123456789ab";
const gemini = vi.hoisted(() => ({ isSlow: true, calls: 0 }));
const translator: Translator = {
  // The first batch is answered; the second never is, until the test says so.
  translate: (request) =>
    ++gemini.calls === 1 || !gemini.isSlow ? new FakeTranslator().translate(request) : new Promise(() => {}),
};

const home = process.cwd();
const dir = mkdtempSync(path.join(tmpdir(), "kampusab-projects-"));
const project: Project = {
  id: ID, tookTurn: true, name: "a.mkv", track: 0, sourceLanguage: "eng", sourceAss: "", skipped: 0,
  glossary: {}, isTest: false, status: "failed", createdAt: "2026-12-23T00:00:00Z", exports: [],
  lines: Array.from({ length: 60 }, (_, id) => ({
    id, text: `Line number ${id}.`, start: "0:00:00.00", end: "0:00:01.00", isReviewed: false,
  })),
};

beforeAll(() => {
  mkdirSync(path.join(dir, "data", "projects"), { recursive: true });
  writeFileSync(path.join(dir, "data", "projects", `${ID}.json`), JSON.stringify(project));
  process.chdir(dir);
});
/** The store looks for its folder when it is loaded. */
async function open() {
  const [{ Library }, { disk }] = await Promise.all([import("../src/server/library"), import("../src/server/disk")]);
  return new Library(disk, () => ({ translator, isShared: false }));
}
afterAll(() => {
  process.chdir(home);
  rmSync(dir, { recursive: true, force: true });
});

it("stops a translation, keeps the finished lines and resumes from there", async () => {
  const library = await open();
  const done = async () => (await library.getOwnProject("ann", ID))!.lines.filter((l) => l.translated !== undefined).length;

  await library.resumeProject("ann", ID);
  await vi.waitFor(async () => expect(await done()).toBe(40));
  await vi.waitFor(() => expect(gemini.calls).toBe(2));
  await library.stopProject("ann", ID);
  expect(await library.getOwnProject("ann", ID)).toMatchObject({ status: "failed", error: "stopped" });
  expect(await done()).toBe(40);

  gemini.isSlow = false;
  await library.resumeProject("ann", ID);
  await vi.waitFor(async () => expect((await library.getOwnProject("ann", ID))!.status).toBe("ready"));
  expect(await done()).toBe(60);
  expect((await library.getOwnProject("ann", ID))!.error).toBeUndefined();
});

it("shows a project only to its owner, and deletes it when nobody opens it for a month", async () => {
  const library = await open();
  const DAY = 24 * 60 * 60 * 1000;
  // Older than sessions: the first visitor gets it.
  expect((await library.listProjects("ann")).map((p) => p.id)).toEqual([ID]);
  expect(await library.getOwnProject("ann", ID)).toBeDefined();
  expect(await library.getOwnProject("bob", ID)).toBeUndefined();
  expect(await library.listProjects("bob")).toEqual([]);

  const file = path.join(dir, "data", "projects", `${ID}.json`);
  const daysAgo = (n: number) => utimesSync(file, new Date(Date.now() - n * DAY), new Date(Date.now() - n * DAY));
  daysAgo(29);
  await library.deleteExpired();
  expect(await library.getOwnProject("ann", ID)).toBeDefined();
  daysAgo(31);
  await library.getOwnProject("bob", ID);
  await library.deleteExpired();
  expect(await library.getOwnProject("ann", ID)).toBeUndefined();
});
