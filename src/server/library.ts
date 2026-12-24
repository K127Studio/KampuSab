import { linesToShow, recheckLines } from "@/core/doubts";
import { subtitleFont } from "@/core/font";
import { geminiFromEnv } from "@/core/gemini";
import { type Connection, translatorFor, usableModels } from "@/core/models";
import { composeAss, outputName, prepareAss, toLines } from "@/core/pipeline";
import { stoppable } from "@/core/stoppable";
import { FakeTranslator, findProblem, translateLines, type Translator } from "@/core/translator";
import type { NewVideo } from "./actions";
import type { Project, ProjectSummary } from "@/lib/project";
import { SESSION_DAYS } from "@/lib/session";
import { dailyLimit, today } from "./usage";

/** Where projects are kept: files on a computer, a Durable Object on Cloudflare. */
export interface Store {
  ids(): Promise<string[]>;
  read(id: string): Promise<Project | undefined>;
  write(project: Project): Promise<void>;
  remove(id: string): Promise<void>;
  /** When the project was last written or opened. */
  lastVisit(id: string): Promise<number>;
  visit(id: string): Promise<void>;
  /** New videos of each visitor on that day. Saving a day forgets the others. */
  turns(day: string): Promise<Record<string, number>>;
  saveTurns(day: string, turns: Record<string, number>): Promise<void>;
}

/** What translates for a visitor: their own key, without limits, or the site's, a few videos a day. */
export interface Access {
  translator: Translator;
  isShared: boolean;
}

function accessOf(connection?: Connection): Access {
  if (connection) return { translator: translatorFor(connection), isShared: false };
  const translator = geminiFromEnv();
  if (!translator) throw new Error("noKey");
  return { translator, isShared: true };
}

/**
 * The projects and the translations running now. Everything that comes from a page passes through
 * the methods that take an `owner`, and concerns only the projects of that owner. A connected key
 * is only in the memory of a running translation: never write it to the store.
 */
export class Library {
  private queues = new Map<string, Promise<unknown>>();
  private running = new Set<string>();
  /** How to stop each running translation, and when it has really ended. */
  private jobs = new Map<string, { controller: AbortController; ended: Promise<void> }>();

  constructor(private store: Store, private access: (connection?: Connection) => Access = accessOf) {}

  /** Runs one operation at a time per project, so that no write is lost. */
  private queued<T>(id: string, task: () => Promise<T>): Promise<T> {
    const next = (this.queues.get(id) ?? Promise.resolve()).then(task, task);
    const settled = next.catch(() => undefined);
    this.queues.set(id, settled);
    void settled.then(() => this.queues.get(id) === settled && this.queues.delete(id));
    return next;
  }

  private async read(id: string): Promise<Project> {
    const project = await this.store.read(id);
    if (!project) throw new Error("noProject");
    // The server was stopped halfway: what is done is kept and can be resumed.
    if (project.status === "translating" && !this.running.has(id)) {
      return { ...project, status: "failed", error: "interrupted" };
    }
    return project;
  }

  private update(id: string, change: (project: Project) => void): Promise<Project> {
    return this.queued(id, async () => {
      const project = await this.read(id);
      change(project);
      await this.store.write(project);
      return project;
    });
  }

  /**
   * The project, only if it belongs to `owner`; somebody else's looks as if it did not exist. Opening
   * it keeps it from expiring. A project older than sessions goes to the first visitor who meets it.
   */
  async getOwnProject(owner: string, id: string): Promise<Project | undefined> {
    if (!/^[a-f0-9]{12}$/.test(id)) return undefined;
    let project = await this.queued(id, () => this.read(id)).catch(() => undefined);
    if (project && !project.owner) {
      project = await this.update(id, (p) => { p.owner ??= owner; }).catch(() => undefined);
    }
    if (project?.owner !== owner) return undefined;
    await this.queued(id, () => this.store.visit(id)).catch(() => undefined);
    return project;
  }

  private async mustOwn(owner: string, id: string): Promise<Project> {
    const project = await this.getOwnProject(owner, id);
    if (!project) throw new Error("noProject");
    return project;
  }

  /** Deletes the projects nobody opened for as long as a session lasts. */
  async deleteExpired(now = Date.now()) {
    const oldest = now - SESSION_DAYS * 24 * 60 * 60 * 1000;
    for (const id of await this.store.ids()) {
      if (this.running.has(id)) continue;
      await this.queued(id, async () => {
        if ((await this.store.lastVisit(id)) < oldest) await this.store.remove(id);
      }).catch(() => undefined);
    }
  }

  async listProjects(owner: string): Promise<ProjectSummary[]> {
    const ids = await this.store.ids();
    const projects = await Promise.all(ids.map((id) => this.getOwnProject(owner, id)));
    return projects
      .filter((p) => p !== undefined)
      .map(({ id, name, status, createdAt, sourceLanguage, isTest, lines, error, exports, autoExport }) => ({
        id, name, status, createdAt, sourceLanguage, isTest,
        total: lines.length,
        done: lines.filter((l) => l.translated !== undefined).length,
        reviewed: lines.filter((l) => l.isReviewed).length,
        error,
        isExported: exports.length > 0,
        wantsReview: autoExport === false,
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  /** Undefined when there is no limit. */
  async videosLeft(owner: string): Promise<number | undefined> {
    const limit = dailyLimit();
    if (limit === Infinity) return undefined;
    return Math.max(0, limit - ((await this.store.turns(today()))[owner] ?? 0));
  }

  /**
   * Takes one of today's turns, or fails when none is left. Turns are counted apart from the
   * projects, so that deleting one does not give a turn back.
   */
  takeTurn(owner: string): Promise<void> {
    return this.queued("turns", async () => {
      const day = today();
      const turns = await this.store.turns(day);
      const taken = turns[owner] ?? 0;
      if (taken >= dailyLimit()) throw new Error("dailyLimit");
      await this.store.saveTurns(day, { ...turns, [owner]: taken + 1 });
    });
  }

  /** Google refuses some countries, so the key is tried from the place that will translate. */
  usableModels(_owner: string, key: string) {
    return usableModels(key);
  }

  async createProject(
    owner: string, connection: Connection | undefined,
    { name, size, track, language, subtitles, glossary, autoExport }: NewVideo,
  ): Promise<string> {
    const { translator, isShared } = this.access(connection);
    await this.deleteExpired();
    const ass = prepareAss(subtitles, language);
    await subtitleFont(); // A wrong font link shows now, not when the translation is over.
    if (isShared) await this.takeTurn(owner); // Last, so that a video that cannot be used does not cost a turn.
    const id = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("");
    await this.queued(id, () =>
      this.store.write({
        id, owner, tookTurn: isShared, name, size, track, glossary, autoExport,
        sourceAss: subtitles,
        trackLanguage: language,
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
    await this.startTranslation(id, translator);
    return id;
  }

  /** Translates the lines still missing, in the background. The translator holds the visitor's key. */
  private async startTranslation(id: string, translator: Translator) {
    if (this.running.has(id)) return;
    this.running.add(id);
    try {
      const project = await this.update(id, (p) => {
        p.status = "translating";
        p.error = undefined;
        p.run = {
          startedAt: new Date().toISOString(),
          done: p.lines.filter((l) => l.translated !== undefined).length,
        };
      });
      const controller = new AbortController();
      const ended = this.translate(project, translator, controller.signal).finally(() => this.jobs.delete(id));
      this.jobs.set(id, { controller, ended });
    } catch (error) {
      this.running.delete(id);
      throw error;
    }
  }

  /**
   * A project begun with the visitor's own key costs a turn when it goes on with the site's: otherwise
   * disconnecting the key would be a way around the limit.
   */
  async resumeProject(owner: string, id: string, connection?: Connection) {
    const { tookTurn } = await this.mustOwn(owner, id);
    const { translator, isShared } = this.access(connection);
    if (this.running.has(id)) return;
    if (isShared && !tookTurn) {
      await this.takeTurn(owner);
      await this.update(id, (p) => { p.tookTurn = true; });
    }
    await this.startTranslation(id, translator);
  }

  /** Finished lines are kept, so that the translation can be resumed. */
  async stopProject(owner: string, id: string) {
    await this.mustOwn(owner, id);
    const job = this.jobs.get(id);
    if (!job) return;
    job.controller.abort();
    await job.ended;
  }

  /** Resolves when no translation is running; undefined when none is running already. */
  whenIdle(): Promise<unknown> | undefined {
    if (!this.running.size) return undefined;
    return Promise.all([...this.jobs.values()].map((job) => job.ended));
  }

  private async translate(project: Project, given: Translator, signal: AbortSignal) {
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
          onCast: async (cast) => { await this.update(id, (p) => { p.cast = cast; }); },
          onBatch: async (batch) => {
            await this.update(id, (p) => {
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
      await this.recheck(id, asked);
      if (signal.aborted) throw new Error("stopped");
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    try {
      await this.update(id, (p) => {
        p.status = error ? "failed" : "ready";
        p.error = error;
      });
    } catch {
      // The project was deleted meanwhile.
    } finally {
      this.running.delete(id);
    }
  }

  /** A quick second reading of the few uncertain lines, then marks those still worth a look. */
  private async recheck(id: string, translator: Translator) {
    const { lines, sourceLanguage, glossary, cast } = await this.update(id, (p) => {
      if (p.run) p.run.isRechecking = true;
    });
    const corrected = await recheckLines(lines, translator, { sourceLanguage, glossary, cast });
    await this.update(id, (p) => {
      for (const [line, { text, confidence }] of corrected) {
        Object.assign(p.lines[line], { translated: text, confidence });
      }
      const shown = linesToShow(p.lines);
      for (const line of p.lines) line.isDoubtful = shown.has(line.id);
      if (p.run) p.run.isRechecking = false;
    });
  }

  async saveLine(owner: string, id: string, lineId: number, text: string) {
    await this.mustOwn(owner, id);
    await this.update(id, (p) => {
      const line = p.lines[lineId];
      if (!line) throw new Error("No such line");
      if (p.status !== "ready") throw new Error("notReady");
      const problem = findProblem(line.text, text);
      if (problem) throw new Error(problem);
      line.translated = text.trim();
      line.isReviewed = true;
    });
  }

  /** The finished track and its font. The visitor's browser adds them to the video. */
  async khmerTrack(owner: string, id: string) {
    const project = await this.mustOwn(owner, id);
    if (project.status !== "ready") throw new Error("notReady");
    const { family, name, data } = await subtitleFont();
    const content = composeAss(
      prepareAss(project.sourceAss, project.trackLanguage, project.skipsRomaji ?? false),
      new Map(project.lines.map((l) => [l.id, l.translated!])),
      family,
    );
    return {
      content,
      title: project.isTest ? "Khmer (TEST, not a translation)" : "Khmer",
      font: { name, family, data },
    };
  }

  /** Notes that the browser has saved the new video, and gives its name. */
  async recordExport(owner: string, id: string): Promise<string> {
    const { name, isTest } = await this.mustOwn(owner, id);
    const file = outputName(name, { isTest });
    await this.update(id, (p) => p.exports.push({ file, at: new Date().toISOString() }));
    return file;
  }

  /** Forgets the project. */
  async deleteProject(owner: string, id: string) {
    await this.mustOwn(owner, id);
    if (this.running.has(id)) throw new Error("running");
    await this.queued(id, () => this.store.remove(id));
  }
}

/** What pages and actions may ask for. */
export type Request =
  | "getOwnProject" | "listProjects" | "videosLeft" | "usableModels" | "createProject" | "resumeProject"
  | "stopProject" | "saveLine" | "khmerTrack" | "recordExport" | "deleteProject";
export type Details<R extends Request> = Parameters<Library[R]> extends [string, ...infer Rest] ? Rest : never;
export type Answer<R extends Request> = Awaited<ReturnType<Library[R]>>;

export function answer<R extends Request>(library: Library, request: R, owner: string, details: Details<R>) {
  const method = library[request] as (owner: string, ...details: unknown[]) => Promise<Answer<R>>;
  return method.call(library, owner, ...details);
}
