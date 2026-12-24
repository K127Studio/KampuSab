import { DurableObject } from "cloudflare:workers";
import { createHash, randomUUID } from "node:crypto";
import type { DurableObjectState } from "@cloudflare/workers-types/index";
import type { DownloadState } from "@/lib/youtube";
import { EMPTY, settle, take, type Tally } from "./tally";
import { today } from "./usage";

const PORT = 8080;
/** A cold container takes some seconds; with none free it never answers. */
const WAKING = 45 * 1000;
/** The page asks every few seconds, or once a minute from a hidden tab. Silence means it was closed. */
const SILENCE = 3 * 60 * 1000;
/** Enough to prepare the file, and to hand it over on a slow connection. */
const LONGEST = 60 * 60 * 1000;
const MINUTE = 60 * 1000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface QuotaStub {
  take(owner: string, address: string): Promise<string | undefined>;
  settle(owner: string, hasFile: boolean): Promise<void>;
}
export interface QuotaBinding {
  idFromName(name: string): unknown;
  get(id: unknown): QuotaStub;
}
export const quotaOf = (binding: QuotaBinding) => binding.get(binding.idFromName("all"));

interface Job {
  owner: string;
  started: number;
  seen: number;
  hasFile: boolean;
}

/** The download of one visitor, on Cloudflare: nobody else can reach it. */
export class Downloader extends DurableObject {
  private quota: QuotaStub;

  constructor(ctx: DurableObjectState, env: { QUOTA: QuotaBinding }) {
    super(ctx, env);
    this.quota = quotaOf(env.QUOTA);
  }

  private ask(path: string, method = "GET") {
    return this.ctx.container!.getTcpPort(PORT).fetch(`http://container/${path}`, { method });
  }

  /** The quota has already agreed. Returns an error, or nothing when the download has begun. */
  async start(owner: string, id: string): Promise<string | undefined> {
    const now = Date.now();
    await this.ctx.storage.put<Job>("job", { owner, started: now, seen: now, hasFile: false });
    await this.ctx.storage.setAlarm(now + MINUTE);
    const container = this.ctx.container!;
    if (container.running) await container.destroy();
    container.start({ enableInternet: true });
    // It may stop with an error, which is found out below.
    container.monitor().catch((error) => console.warn("The container stopped", error));
    while (Date.now() < now + WAKING) {
      try {
        if ((await this.ask(`start/${id}`, "POST")).status === 202) return undefined;
        break;
      } catch {
        // Not listening yet.
        if (!(await this.ctx.storage.get<Job>("job"))) return "youtubeFailed"; // cancelled
        await sleep(500);
      }
    }
    await this.finish();
    return "youtubeBusy";
  }

  async status(): Promise<DownloadState | undefined> {
    const job = await this.ctx.storage.get<Job>("job");
    if (!job) return undefined;
    let state: DownloadState;
    try {
      const response = await this.ask("status");
      state = response.ok ? await response.json() as DownloadState : { phase: "checking" };
    } catch {
      // Still waking up, or gone.
      state = Date.now() < job.started + WAKING ? { phase: "checking" } : { phase: "failed", error: "youtubeFailed" };
    }
    if (state.phase === "failed") await this.finish();
    else await this.ctx.storage.put<Job>("job", { ...job, seen: Date.now(), hasFile: state.phase === "ready" });
    return state;
  }

  /** The file goes through as it is read, without being kept in memory. */
  async fetch(): Promise<Response> {
    if (!(await this.ctx.storage.get<Job>("job"))) return new Response(null, { status: 404 });
    return (await this.ask("file")) as unknown as Response;
  }

  /** Ends the download, whatever its state, and deletes the video together with its container. */
  async finish() {
    const job = await this.ctx.storage.get<Job>("job");
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
    if (this.ctx.container!.running) await this.ctx.container!.destroy();
    if (job) await this.quota.settle(job.owner, job.hasFile);
  }

  async alarm() {
    const job = await this.ctx.storage.get<Job>("job");
    const now = Date.now();
    if (!job || now > job.seen + SILENCE || now > job.started + LONGEST) return this.finish();
    await this.ctx.storage.setAlarm(now + MINUTE);
  }
}

/** The downloads of the day, for the whole site. */
export class Quota extends DurableObject {
  private async read() {
    const { storage } = this.ctx;
    const tally = (await storage.get<Tally>("tally")) ?? EMPTY;
    const day = today();
    let salt = await storage.get<string>("salt");
    if (!salt || tally.day !== day) await storage.put("salt", salt = randomUUID());
    return { tally, day, salt };
  }

  async take(owner: string, address: string): Promise<string | undefined> {
    const { tally, day, salt } = await this.read();
    // The address is never written down, and tomorrow's hash will be another.
    const hidden = createHash("sha256").update(salt + address).digest("hex");
    const result = take(tally, [owner, hidden], owner, day, Date.now());
    await this.ctx.storage.put("tally", result.tally);
    return result.error;
  }

  async settle(owner: string, hasFile: boolean) {
    const tally = await this.ctx.storage.get<Tally>("tally");
    if (tally) await this.ctx.storage.put("tally", settle(tally, owner, hasFile));
  }
}
