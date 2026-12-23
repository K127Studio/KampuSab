import "server-only";
import { randomBytes } from "node:crypto";
import { access, mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { subtitleFont } from "@/core/font";
import { linesToShow, recheckLines } from "@/core/doubts";
import { stoppable } from "@/core/stoppable";
import {
  composeAss, findTrack, outputPath, prepareAss, readTrack, toLines, writeKhmerMkv,
} from "@/core/pipeline";
import { FakeTranslator, findProblem, translateLines, type Translator } from "@/core/translator";
import { takeTurn } from "./usage";
import type { Project, ProjectSummary } from "@/lib/project";
import { SESSION_DAYS } from "@/lib/session";

const ROOT = path.join(/* turbopackIgnore: true */ process.cwd(), "data", "projects");

// Pages and actions are bundled apart, so shared state lives on globalThis.
const shared = globalThis as typeof globalThis & {
  kampusab?: { running: Set<string>; queues: Map<string, Promise<unknown>> };
};
const { running, queues } = (shared.kampusab ??= { running: new Set(), queues: new Map() });

/** How to stop each running translation, and when it has really ended. */
const jobs = ((globalThis as typeof globalThis & {
  kampusabJobs?: Map<string, { controller: AbortController; ended: Promise<void> }>;
}).kampusabJobs ??= new Map());

function fileOf(id: string): string {
  if (!/^[a-f0-9]{12}$/.test(id)) throw new Error("Invalid project id");
  return path.join(ROOT, `${id}.json`);
}

/** Runs one operation at a time per project, so that no write is lost. */
function queued<T>(id: string, task: () => Promise<T>): Promise<T> {
  const next = (queues.get(id) ?? Promise.resolve()).then(task, task);
  const settled = next.catch(() => undefined);
  queues.set(id, settled);
  void settled.then(() => queues.get(id) === settled && queues.delete(id));
  return next;
}

async function read(id: string): Promise<Project> {
  const project = JSON.parse(await readFile(fileOf(id), "utf8")) as Project;
  // The server was stopped halfway: what is done is kept and can be resumed.
  if (project.status === "translating" && !running.has(id)) {
    return { ...project, status: "failed", error: "interrupted" };
  }
  return project;
}

async function write(project: Project) {
  const file = fileOf(project.id);
  await mkdir(ROOT, { recursive: true });
  await writeFile(`${file}.tmp`, JSON.stringify(project), "utf8");
  await rename(`${file}.tmp`, file);
}

const update = (id: string, change: (project: Project) => void) =>
  queued(id, async () => {
    const project = await read(id);
    change(project);
    await write(project);
    return project;
  });

/** Any project, whoever owns it. Pages and actions must use `getOwnProject`. */
export async function getProject(id: string): Promise<Project | undefined> {
  try {
    return await queued(id, () => read(id));
  } catch {
    return undefined;
  }
}

/**
 * The project, only if it belongs to `owner`; somebody else's looks as if it did not exist. Opening
 * it keeps it from expiring. A project older than sessions goes to the first visitor who meets it.
 */
export async function getOwnProject(id: string, owner: string): Promise<Project | undefined> {
  let project = await getProject(id);
  if (project && !project.owner) {
    project = await update(id, (p) => { p.owner ??= owner; }).catch(() => undefined);
  }
  if (project?.owner !== owner) return undefined;
  const now = new Date();
  await utimes(fileOf(id), now, now).catch(() => undefined);
  return project;
}

async function projectIds(): Promise<string[]> {
  const names = await readdir(ROOT).catch(() => [] as string[]);
  return names.filter((n) => /^[a-f0-9]{12}\.json$/.test(n)).map((n) => n.slice(0, -5));
}

/** Deletes the projects nobody opened for as long as a session lasts. Videos are not touched. */
export async function deleteExpired(now = Date.now()) {
  const oldest = now - SESSION_DAYS * 24 * 60 * 60 * 1000;
  for (const id of await projectIds()) {
    if (running.has(id)) continue;
    await queued(id, async () => {
      const { mtimeMs } = await stat(fileOf(id));
      if (mtimeMs < oldest) await rm(fileOf(id), { force: true });
    }).catch(() => undefined);
  }
}

export async function listProjects(owner: string): Promise<ProjectSummary[]> {
  const projects = await Promise.all((await projectIds()).map((id) => getOwnProject(id, owner)));
  return projects
    .filter((p) => p !== undefined)
    .map(({ id, name, status, createdAt, sourceLanguage, isTest, lines }) => ({
      id, name, status, createdAt, sourceLanguage, isTest,
      total: lines.length,
      done: lines.filter((l) => l.translated !== undefined).length,
      reviewed: lines.filter((l) => l.isReviewed).length,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** What translates for a visitor: their own key, without limits, or the site's, a few videos a day. */
export interface Access {
  translator: Translator;
  isShared: boolean;
}

export async function createProject(
  owner: string, { translator, isShared }: Access,
  input: string, trackIndex: number, glossary: Record<string, string>, autoExport: boolean,
): Promise<string> {
  await deleteExpired();
  const track = await findTrack(input, trackIndex);
  const sourceAss = await readTrack(input, track);
  const ass = prepareAss(sourceAss, track.language);
  await subtitleFont(); // A wrong font link shows now, not when the translation is over.
  if (isShared) await takeTurn(owner); // Last, so that a video that cannot be used does not cost a turn.
  const id = randomBytes(6).toString("hex");
  await queued(id, () =>
    write({
      id, owner, tookTurn: isShared, input, glossary, autoExport, sourceAss,
      name: path.basename(input),
      track: track.index,
      trackLanguage: track.language,
      sourceLanguage: ass.sourceLanguage,
      skipped: ass.skipped,
      skipsRomaji: true,
      isTest: false,
      status: "failed",
      createdAt: new Date().toISOString(),
      exports: [],
      lines: toLines(ass).map((line) => ({
        ...line,
        start: ass.events[line.id].start,
        end: ass.events[line.id].end,
        isReviewed: false,
      })),
    }),
  );
  await startTranslation(id, translator);
  return id;
}

/** Translates the lines still missing, in the background. The translator holds the visitor's key. */
export async function startTranslation(id: string, translator: Translator) {
  if (running.has(id)) return;
  running.add(id);
  try {
    const project = await update(id, (p) => {
      p.status = "translating";
      p.error = undefined;
      p.run = {
        startedAt: new Date().toISOString(),
        done: p.lines.filter((l) => l.translated !== undefined).length,
      };
    });
    const controller = new AbortController();
    const ended = translate(project, translator, controller.signal).finally(() => jobs.delete(id));
    jobs.set(id, { controller, ended });
  } catch (error) {
    running.delete(id);
    throw error;
  }
}

/**
 * A project begun with the visitor's own key costs a turn when it goes on with the site's: otherwise
 * disconnecting the key would be a way around the limit.
 */
export async function resumeTranslation(id: string, owner: string, { translator, isShared }: Access) {
  if (running.has(id)) return;
  if (isShared && !(await queued(id, () => read(id))).tookTurn) {
    await takeTurn(owner);
    await update(id, (p) => { p.tookTurn = true; });
  }
  await startTranslation(id, translator);
}

/** Finished lines are kept, so that the translation can be resumed. */
export async function stopTranslation(id: string) {
  const job = jobs.get(id);
  if (!job) return;
  job.controller.abort();
  await job.ended;
}

async function translate(project: Project, given: Translator, signal: AbortSignal) {
  const { id } = project;
  let error: string | undefined;
  try {
    // A test project stays one: placeholder and real lines must never mix.
    const translator = project.isTest ? new FakeTranslator() : given;
    const asked = stoppable(translator, signal);
    await translateLines(
      project.lines.filter((l) => l.translated === undefined),
      asked,
      {
        sourceLanguage: project.sourceLanguage,
        glossary: project.glossary,
        cast: project.cast,
        onCast: async (cast) => { await update(id, (p) => { p.cast = cast; }); },
        onBatch: async (batch) => {
          await update(id, (p) => {
            for (const [line, { text, confidence }] of batch) {
              Object.assign(p.lines[line], { translated: text, confidence });
            }
            if ("model" in translator && typeof translator.model === "string") {
              p.models = [...new Set([...(p.models ?? []), translator.model])];
            }
          });
        },
      },
    );
    await recheck(id, asked);
    if (signal.aborted) throw new Error("stopped");
    if (project.autoExport) await writeExport(await queued(id, () => read(id)));
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  try {
    await update(id, (p) => {
      p.status = error ? "failed" : "ready";
      p.error = error;
    });
  } catch {
    // The project was deleted meanwhile.
  } finally {
    running.delete(id);
  }
}

/** A quick second reading of the few uncertain lines, then marks those still worth a look. */
async function recheck(id: string, translator: Translator) {
  const { lines, sourceLanguage, glossary, cast } = await update(id, (p) => {
    if (p.run) p.run.isRechecking = true;
  });
  const corrected = await recheckLines(lines, translator, { sourceLanguage, glossary, cast });
  await update(id, (p) => {
    for (const [line, { text, confidence }] of corrected) {
      Object.assign(p.lines[line], { translated: text, confidence });
    }
    const shown = linesToShow(p.lines);
    for (const line of p.lines) line.isDoubtful = shown.has(line.id);
    if (p.run) p.run.isRechecking = false;
  });
}

export async function saveLine(id: string, lineId: number, text: string) {
  await update(id, (p) => {
    const line = p.lines[lineId];
    if (!line) throw new Error("No such line");
    if (p.status !== "ready") throw new Error("notReady");
    const problem = findProblem(line.text, text);
    if (problem) throw new Error(problem);
    line.translated = text.trim();
    line.isReviewed = true;
  });
}

async function freeName(input: string, isTest: boolean): Promise<string> {
  for (let copy = 1; ; copy++) {
    const file = outputPath(input, { isTest, copy });
    if (!(await access(file).then(() => true, () => false))) return file;
  }
}

/** Writes a new MKV next to the original, never over an existing file. */
export async function exportProject(id: string): Promise<string> {
  const project = await queued(id, () => read(id));
  if (project.status !== "ready") throw new Error("notReady");
  return writeExport(project);
}

async function writeExport(project: Project): Promise<string> {
  const font = await subtitleFont();
  const content = composeAss(
    prepareAss(project.sourceAss, project.trackLanguage, project.skipsRomaji ?? false),
    new Map(project.lines.map((l) => [l.id, l.translated!])),
    font.family,
  );
  const output = await freeName(project.input, project.isTest);
  const title = project.isTest ? "Khmer (TEST, not a translation)" : "Khmer";
  await writeKhmerMkv({ input: project.input, output, content, font, title });
  await update(project.id, (p) => p.exports.push({ file: output, at: new Date().toISOString() }));
  return output;
}

/** Forgets the project. Videos on disk are not touched. */
export async function deleteProject(id: string) {
  if (running.has(id)) throw new Error("running");
  await queued(id, () => rm(fileOf(id), { force: true }));
}
