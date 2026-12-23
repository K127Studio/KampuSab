import { spawn } from "node:child_process";
import { access, rename, rm } from "node:fs/promises";
import path from "node:path";

const TEXT_CODECS = new Set(["ass", "ssa", "subrip", "webvtt", "mov_text", "text"]);

export interface SubtitleTrack {
  /** Position among subtitle streams: the n in ffmpeg's 0:s:n. */
  index: number;
  codec: string;
  language?: string;
  title: string;
  forced: boolean;
  isText: boolean;
}

export interface MediaInfo {
  subtitles: SubtitleTrack[];
  attachments: number;
}

function run(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    let out = "";
    let err = "";
    child.stdout.setEncoding("utf8").on("data", (d) => (out += d));
    child.stderr.setEncoding("utf8").on("data", (d) => (err = (err + d).slice(-4000)));
    child.on("error", (e) => reject(new Error(`Cannot start ${command}: ${e.message}`)));
    child.on("close", (code) =>
      code === 0 ? resolve(out) : reject(new Error(`${command} failed (${code}): ${err.trim()}`)),
    );
  });
}

interface ProbeStream {
  codec_type: string;
  codec_name?: string;
  tags?: { language?: string; title?: string };
  disposition?: { forced?: number };
}

export async function probe(file: string): Promise<MediaInfo> {
  const json = await run("ffprobe", ["-v", "error", "-show_streams", "-of", "json", file]);
  const streams = JSON.parse(json).streams as ProbeStream[];
  const language = (s: ProbeStream) =>
    s.tags?.language && s.tags.language !== "und" ? s.tags.language : undefined;
  return {
    attachments: streams.filter((s) => s.codec_type === "attachment").length,
    subtitles: streams
      .filter((s) => s.codec_type === "subtitle")
      .map((s, index) => ({
        index,
        codec: s.codec_name ?? "unknown",
        language: language(s),
        title: s.tags?.title ?? "",
        forced: s.disposition?.forced === 1,
        isText: TEXT_CODECS.has(s.codec_name ?? ""),
      })),
  };
}

/** Prefers full English dialogue over forced or "Signs & Songs" tracks. */
export function chooseTrack(tracks: SubtitleTrack[]): SubtitleTrack {
  const text = tracks.filter((t) => t.isText);
  if (!text.length) {
    throw new Error(
      tracks.length
        ? "Only image subtitles found (PGS/VobSub): these need OCR, not supported yet"
        : "No subtitle tracks found",
    );
  }
  const score = (t: SubtitleTrack) =>
    (t.language?.startsWith("en") ? 4 : t.language ? 0 : 1) -
    (t.forced || /\b(signs?|songs?|forced)\b/i.test(t.title) ? 3 : 0);
  return text.reduce((best, t) => (score(t) > score(best) ? t : best));
}

/** Every text format is normalised to ASS, so there is a single parser. */
export async function extractAss(file: string, track: SubtitleTrack, output: string) {
  const codec = track.codec === "ass" ? "copy" : "ass";
  await run("ffmpeg", [
    "-v", "error", "-y", "-i", file, "-map", `0:s:${track.index}`, "-c:s", codec, output,
  ]);
}

const exists = (file: string) => access(file).then(() => true, () => false);

/** Adds the Khmer track as default. All existing streams are copied untouched. */
export async function addKhmerTrack(options: {
  input: string;
  subtitles: string;
  font: string;
  output: string;
  title: string;
}) {
  const { input, subtitles, font, output, title } = options;
  if (path.resolve(input) === path.resolve(output)) throw new Error("Output would replace input");
  if (await exists(output)) throw new Error(`Output already exists: ${output}`);
  const info = await probe(input);
  const added = info.subtitles.length;
  const partial = `${output}.partial`;
  try {
    await run("ffmpeg", [
      "-v", "error", "-y", "-i", input, "-i", subtitles,
      "-map", "0", "-map", "1", "-c", "copy",
      "-attach", font,
      `-metadata:s:t:${info.attachments}`, "mimetype=font/ttf",
      // Otherwise the MKV keeps the whole path, with the name of whoever made it.
      `-metadata:s:t:${info.attachments}`, `filename=${path.basename(font)}`,
      ...info.subtitles.flatMap((t) => [`-disposition:s:${t.index}`, "-default"]),
      `-metadata:s:s:${added}`, "language=khm",
      `-metadata:s:s:${added}`, `title=${title}`,
      `-disposition:s:${added}`, "default",
      "-f", "matroska", partial,
    ]);
    await rename(partial, output);
  } finally {
    await rm(partial, { force: true });
  }
}
