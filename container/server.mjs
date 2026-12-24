// Prepares one video at a time. Only the Worker can reach it.
import { spawn } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { errorOf, languageOf, MAX_BYTES, pickSubtitles, problemOf, sizeOf, toSrt } from "./job.mjs";

const MAX_TIME = 15 * 60 * 1000;
// At the same size, the formats that every browser can play.
const PICTURE = ["-f", "bv*[height<=1080]+ba/b[height<=1080]", "-S", "res:1080,vcodec:h264,acodec:aac"];
const YOUTUBE = ["--no-playlist", "--js-runtimes", "node", "--no-warnings"];

let state;
let file;

/** Runs a program, and fails with what it wrote. */
function run(command, args, signal, onLine) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { signal, killSignal: "SIGKILL" });
    let out = "", errors = "", rest = "";
    child.stdout.on("data", (data) => {
      if (!onLine) return void (out += data);
      const lines = (rest + data).split("\n");
      rest = lines.pop();
      lines.forEach(onLine);
    });
    child.stderr.on("data", (data) => { errors = (errors + data).slice(-10_000); });
    child.on("error", reject);
    child.on("close", (code) => (code ? reject(new Error(errors)) : resolve(out)));
  });
}
const download = (args, signal, onLine) => run("/opt/yt/bin/yt-dlp", [...YOUTUBE, ...args], signal, onLine);

async function prepare(id, signal) {
  const dir = await mkdtemp(path.join(tmpdir(), "video-"));
  const at = (name) => path.join(dir, name);
  const text = await download([...PICTURE, "-J", `https://www.youtube.com/watch?v=${id}`], signal);
  const info = JSON.parse(text);
  const problem = problemOf(info);
  if (problem) return { phase: "failed", error: problem };
  await writeFile(at("info.json"), text);
  const known = ["--load-info-json", at("info.json")];
  const title = String(info.title ?? "");
  state = { phase: "downloading", done: 0, title };

  // The subtitles first: without them the video is of no use.
  const { isAutomatic, languages } = pickSubtitles(info);
  await download([
    ...known, "--skip-download", "--ignore-errors", isAutomatic ? "--write-auto-subs" : "--write-subs",
    "--sub-langs", languages.map((l) => `^${l}$`).join(","), "--sub-format", "json3", "-o", at("text"),
  ], signal).catch((error) => { if (signal.aborted || errorOf(error.message) === "youtubeBlocked") throw error; });
  const tracks = [];
  for (const language of languages) {
    const content = await readFile(at(`text.${language}.json3`), "utf8").catch(() => undefined);
    const srt = content && toSrt(JSON.parse(content), isAutomatic);
    if (!srt) continue;
    const name = at(`${tracks.length}.srt`);
    await writeFile(name, srt);
    const label = info[isAutomatic ? "automatic_captions" : "subtitles"][language]?.[0]?.name ?? language;
    tracks.push({ name, language: languageOf(language), title: isAutomatic ? `${label} (automatic)` : label });
  }
  if (!tracks.length) return { phase: "failed", error: "youtubeNoSubtitles" };

  // Picture and sound come one after the other, and each starts counting from zero.
  const total = sizeOf(info);
  let before = 0, last = 0;
  await download([
    ...known, ...PICTURE, "--max-filesize", String(MAX_BYTES), "--merge-output-format", "mkv", "--remux-video", "mkv",
    "--newline", "--progress-template", "download:bytes %(progress.downloaded_bytes)s", "-o", at("video.%(ext)s"),
  ], signal, (line) => {
    const bytes = Number(/^bytes (\d+)/.exec(line)?.[1] ?? NaN);
    if (Number.isNaN(bytes)) return;
    if (bytes < last) before += last;
    last = bytes;
    if (total) state = { ...state, done: Math.min(1, (before + bytes) / total) };
  });

  state = { phase: "preparing", title };
  if (!(await readdir(dir)).includes("video.mkv")) return { phase: "failed", error: "youtubeTooBig" };
  await run("ffmpeg", [
    "-v", "error", "-i", at("video.mkv"), ...tracks.flatMap((t) => ["-i", t.name]),
    "-map", "0:v:0", "-map", "0:a?", ...tracks.flatMap((_, i) => ["-map", String(i + 1)]), "-c", "copy",
    ...tracks.flatMap((t, i) => [`-metadata:s:s:${i}`, `language=${t.language}`, `-metadata:s:s:${i}`, `title=${t.title}`]),
    at("ready.mkv"),
  ], signal);
  await rm(at("video.mkv"));
  file = at("ready.mkv");
  return { phase: "ready", title, size: (await stat(file)).size };
}

function start(id) {
  const signal = AbortSignal.timeout(MAX_TIME);
  state = { phase: "checking" };
  prepare(id, signal).then((end) => { state = end; }, (error) => {
    console.error(error);
    state = { phase: "failed", error: signal.aborted ? "youtubeFailed" : errorOf(String(error?.message)) };
  });
}

createServer(async (request, response) => {
  const [, action, id = ""] = request.url.split("/");
  if (request.method === "POST" && action === "start" && /^[\w-]{11}$/.test(id)) {
    if (state) return response.writeHead(409).end();
    start(id);
    return response.writeHead(202).end();
  }
  if (action === "status" && state) {
    return response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(state));
  }
  if (action === "file" && state?.phase === "ready") {
    response.writeHead(200, { "Content-Type": "video/x-matroska", "Content-Length": state.size });
    // The visitor may leave halfway.
    return pipeline(createReadStream(file), response).catch(() => undefined);
  }
  response.writeHead(404).end();
}).listen(8080);
