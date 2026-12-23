import { DurableObject } from "cloudflare:workers";
import type { DurableObjectStorage } from "@cloudflare/workers-types/index";
import type { Project } from "@/lib/project";
import { answer, type Details, Library, type Request, type Store } from "./library";
import { today } from "./usage";

/** A stored value has a size limit, so long texts are cut into pieces. */
const PIECE = 500_000;
/** An alarm may work for 15 minutes; a longer translation is handed over to the next one. */
const SHIFT = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

interface About {
  pieces: number;
  sourcePieces: number;
  visited: number;
}
const about = (id: string) => `project:${id}`;
const keys = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}:${i}`);

class ObjectStore implements Store {
  constructor(private storage: DurableObjectStorage) {}

  private async join(all: string[]) {
    const texts = await Promise.all(all.map((key) => this.storage.get<string>(key)));
    return texts.join("");
  }
  private save(prefix: string, text: string): number {
    const count = Math.max(1, Math.ceil(text.length / PIECE));
    keys(prefix, count).forEach((key, i) => void this.storage.put(key, text.slice(i * PIECE, (i + 1) * PIECE)));
    return count;
  }

  async ids() {
    return [...(await this.storage.list({ prefix: about("") })).keys()].map((key) => key.slice(about("").length));
  }
  async read(id: string) {
    const found = await this.storage.get<About>(about(id));
    if (!found) return undefined;
    const [project, sourceAss] = await Promise.all([
      this.join(keys(`text:${id}`, found.pieces)), this.join(keys(`source:${id}`, found.sourcePieces)),
    ]);
    return { ...JSON.parse(project), sourceAss } as Project;
  }
  async write({ sourceAss, ...project }: Project) {
    const { id } = project;
    const known = await this.storage.get<About>(about(id));
    // Nothing is awaited from here on, so the pieces are saved all together or not at all.
    const sourcePieces = known?.sourcePieces ?? this.save(`source:${id}`, sourceAss);
    const pieces = this.save(`text:${id}`, JSON.stringify(project));
    for (const key of keys(`text:${id}`, known?.pieces ?? 0).slice(pieces)) void this.storage.delete(key);
    await this.storage.put<About>(about(id), { pieces, sourcePieces, visited: Date.now() });
  }
  async remove(id: string) {
    const found = await this.storage.get<About>(about(id));
    if (!found) return;
    const all = [...keys(`text:${id}`, found.pieces), ...keys(`source:${id}`, found.sourcePieces), about(id)];
    await Promise.all(all.map((key) => this.storage.delete(key)));
  }
  async lastVisit(id: string) {
    return (await this.storage.get<About>(about(id)))?.visited ?? 0;
  }
  async visit(id: string) {
    const found = await this.storage.get<About>(about(id));
    // Pages ask every few seconds while a translation runs; once an hour is enough.
    if (found && Date.now() - found.visited > DAY / 24) {
      await this.storage.put<About>(about(id), { ...found, visited: Date.now() });
    }
  }
  async turns(day: string) {
    const saved = await this.storage.get<{ day: string; turns: Record<string, number> }>("turns");
    return saved?.day === day ? saved.turns : {};
  }
  hasTurns = async (day: string) => Object.keys(await this.turns(day)).length > 0;
  async saveTurns(day: string, turns: Record<string, number>) {
    await this.storage.put("turns", { day, turns });
  }
}

/** The projects and the running translations of one visitor, on Cloudflare. */
export class Visitor extends DurableObject {
  private store = new ObjectStore(this.ctx.storage);
  private library = new Library(this.store);
  private isOnShift = false;

  async ask<R extends Request>(owner: string, request: R, details: Details<R>): Promise<unknown> {
    const result = await answer(this.library, request, owner, details);
    // The visitor may close the page: the alarm keeps this object awake until the translation ends.
    if (!this.isOnShift && this.library.whenIdle()) await this.ctx.storage.setAlarm(Date.now());
    return result;
  }

  async alarm() {
    this.isOnShift = true;
    try {
      const end = Date.now() + SHIFT;
      for (let work = this.library.whenIdle(); work && Date.now() < end; work = this.library.whenIdle()) {
        await Promise.race([work, new Promise((resolve) => setTimeout(resolve, 5_000))]);
      }
    } finally {
      this.isOnShift = false;
    }
    if (this.library.whenIdle()) return this.ctx.storage.setAlarm(Date.now());
    await this.library.deleteExpired();
    // With nothing left to keep, the object disappears. Until tomorrow it must remember its turns.
    const isEmpty = !(await this.ctx.storage.list({ prefix: about(""), limit: 1 })).size;
    if (isEmpty && !(await this.store.hasTurns(today()))) await this.ctx.storage.deleteAll();
    else await this.ctx.storage.setAlarm(Date.now() + DAY);
  }
}
