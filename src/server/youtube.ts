import { isSessionId, SESSION_COOKIE } from "@/lib/session";
import { type DownloadState, isVideoId, YOUTUBE_PATH } from "@/lib/youtube";
import type { QuotaBinding, QuotaStub } from "./downloader";
import { ownerOf } from "./owner";

interface DownloaderStub {
  start(owner: string, id: string): Promise<string | undefined>;
  status(): Promise<DownloadState | undefined>;
  finish(): Promise<void>;
  fetch(url: string): Promise<Response>;
}
export interface YouTubeEnv {
  KAMPUSAB_YOUTUBE?: string;
  DOWNLOADERS: { idFromName(name: string): unknown; get(id: unknown): DownloaderStub };
  QUOTA: QuotaBinding;
}

/** A home has a whole /64 of IPv6 addresses, and could use a new one each time. */
export function network(address: string): string {
  if (!address.includes(":")) return address;
  const [head, tail] = address.split("::").map((part) => part.split(":").filter(Boolean));
  const groups = tail ? [...head, ...Array(Math.max(0, 8 - head.length - tail.length)).fill("0"), ...tail] : head;
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "").toLowerCase()).join(":");
}

function sessionOf(request: Request) {
  const cookies = (request.headers.get("cookie") ?? "").split(";").map((c) => c.trim());
  const id = cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`))?.slice(SESSION_COOKIE.length + 1);
  return isSessionId(id) ? id : undefined;
}

const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Everything under `YOUTUBE_PATH`: start, status, file and cancel, for the one download of the visitor. */
export async function handleYouTube(request: Request, env: YouTubeEnv): Promise<Response> {
  const action = `${request.method} ${new URL(request.url).pathname.slice(YOUTUBE_PATH.length)}`;
  if (env.KAMPUSAB_YOUTUBE !== "on") return answer({ error: "youtubeOff" }, 404);
  // No other site may start or stop a download in the visitor's name.
  if (request.method === "POST" && request.headers.get("sec-fetch-site") !== "same-origin") return answer({ error: "youtubeFailed" }, 403);
  const session = sessionOf(request);
  if (!session) return answer({ error: "noSession" }, 401);
  const owner = ownerOf(session);
  const downloader = env.DOWNLOADERS.get(env.DOWNLOADERS.idFromName(owner));

  switch (action) {
    case "POST /start": {
      const body: unknown = await request.json().catch(() => undefined);
      const id = (body as { id?: unknown } | undefined)?.id;
      if (!isVideoId(id)) return answer({ error: "youtubeLink" }, 400);
      const quota: QuotaStub = env.QUOTA.get(env.QUOTA.idFromName("all"));
      const refusal = await quota.take(owner, network(request.headers.get("cf-connecting-ip") ?? "unknown"));
      if (refusal) return answer({ error: refusal }, 429);
      const error = await downloader.start(owner, id);
      return error ? answer({ error }, 503) : answer({}, 202);
    }
    case "GET /status": {
      const state = await downloader.status();
      return state ? answer(state) : answer({ error: "youtubeFailed" }, 404);
    }
    case "GET /file": {
      const file = await downloader.fetch(request.url);
      const headers = new Headers(file.headers);
      headers.set("Cache-Control", "private, no-store");
      return new Response(file.body, { status: file.status, headers });
    }
    case "POST /cancel":
      await downloader.finish();
      return answer({});
    default:
      return answer({ error: "youtubeFailed" }, 404);
  }
}
