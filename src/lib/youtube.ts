import { BASE_PATH } from "./site";

/** The Worker answers here by itself: the app is not involved. */
export const YOUTUBE_PATH = `${BASE_PATH}/youtube`;

export type DownloadPhase = "checking" | "downloading" | "preparing" | "ready" | "failed";
export interface DownloadState {
  phase: DownloadPhase;
  /** From 0 to 1, while downloading. */
  done?: number;
  title?: string;
  size?: number;
  /** A key of the error messages. */
  error?: string;
}

const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "www.youtube-nocookie.com"]);

export const isVideoId = (text: unknown): text is string => typeof text === "string" && /^[\w-]{11}$/.test(text);

/** The id of the one video a link points to. Playlists and channels have none. */
export function videoId(text: string): string | undefined {
  const link = text.trim();
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`);
  } catch {
    return undefined;
  }
  const [first, second] = url.pathname.split("/").filter(Boolean);
  const id = url.hostname === "youtu.be" ? first
    : !HOSTS.has(url.hostname) ? undefined
    : first === "watch" ? url.searchParams.get("v")
    : ["shorts", "live", "embed"].includes(first) ? second : undefined;
  return isVideoId(id) ? id : undefined;
}

/** A name every system accepts, short enough for the project to keep. */
export function fileName(title: string): string {
  const clean = title.replace(/[\\/:*?"<>|\p{Cc}]+/gu, " ").replace(/\s+/g, " ").replace(/^[.\s]+/, "");
  // Counted in characters, so that an emoji is never cut in half.
  return `${[...clean].slice(0, 100).join("").trim() || "YouTube"}.mkv`;
}
