import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { FakeTranslator, type Translator } from "../src/core/translator";
import type { Project } from "../src/lib/project";

const ID = "0123456789ab";
const gemini = vi.hoisted(() => ({ isSlow: true, calls: 0 }));
vi.mock("server-only", () => ({}));
const translator: Translator = {
  // The first batch is answered; the second never is, until the test says so.
  translate: (request) =>
    ++gemini.calls === 1 || !gemini.isSlow ? new FakeTranslator().translate(request) : new Promise(() => {}),
};

const home = process.cwd();
const dir = mkdtempSync(path.join(tmpdir(), "kampusab-projects-"));
const project: Project = {
  id: ID, name: "a.mkv", input: "a.mkv", track: 0, sourceLanguage: "eng", sourceAss: "", skipped: 0,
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
afterAll(() => {
  process.chdir(home);
  rmSync(dir, { recursive: true, force: true });
});

it("stops a translation, keeps the finished lines and resumes from there", async () => {
  const { getProject, startTranslation, stopTranslation } = await import("../src/server/projects");
  const done = async () => (await getProject(ID))!.lines.filter((l) => l.translated !== undefined).length;

  await startTranslation(ID, translator);
  await vi.waitFor(async () => expect(await done()).toBe(40));
  await vi.waitFor(() => expect(gemini.calls).toBe(2));
  await stopTranslation(ID);
  expect(await getProject(ID)).toMatchObject({ status: "failed", error: "stopped" });
  expect(await done()).toBe(40);

  gemini.isSlow = false;
  await startTranslation(ID, translator);
  await vi.waitFor(async () => expect((await getProject(ID))!.status).toBe("ready"));
  expect(await done()).toBe(60);
  expect((await getProject(ID))!.error).toBeUndefined();
});

it("shows a project only to its owner, and deletes it when nobody opens it for a month", async () => {
  const { deleteExpired, getOwnProject, getProject, listProjects } = await import("../src/server/projects");
  const DAY = 24 * 60 * 60 * 1000;
  // Older than sessions: the first visitor gets it.
  expect((await listProjects("ann")).map((p) => p.id)).toEqual([ID]);
  expect(await getOwnProject(ID, "ann")).toBeDefined();
  expect(await getOwnProject(ID, "bob")).toBeUndefined();
  expect(await listProjects("bob")).toEqual([]);

  const file = path.join(dir, "data", "projects", `${ID}.json`);
  const daysAgo = (n: number) => utimesSync(file, new Date(Date.now() - n * DAY), new Date(Date.now() - n * DAY));
  daysAgo(29);
  await deleteExpired();
  expect(await getProject(ID)).toBeDefined();
  daysAgo(31);
  await getOwnProject(ID, "bob");
  await deleteExpired();
  expect(await getProject(ID)).toBeUndefined();
});
