import { execFileSync } from "node:child_process";
import { mkdtempSync, openAsBlob, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseAss } from "../src/core/ass";
import { BUNDLED_FONT } from "../src/core/font";
import { addKhmerTrack, readSubtitles, subtitleTracks } from "../src/core/matroska";
import { translateMkv } from "../src/core/pipeline";
import { FakeTranslator } from "../src/core/translator";

const ASS = `[Script Info]
ScriptType: v4.00+
PlayResX: 640
PlayResY: 360

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Main,Arial,26,&H00FFFFFF,&H000000FF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,2,0,2,10,10,20,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.50,0:00:02.00,Main,Rin,0,0,0,,What is this? I don't {\\i1}think{\\i0} that you\\Nhave to go home with the others.
Dialogue: 0,0:00:02.00,0:00:03.00,Main,,0,0,0,,- Is it you?\\N- Yes, it is.
Dialogue: 0,0:00:03.00,0:00:04.00,Main,,0,0,0,,{\\p1}m 0 0 l 50 0 50 50 0 50
`;
const SRT = `1
00:00:01,000 --> 00:00:02,500
What is <i>this</i>? You have to go with the others.
`;

let dir: string;
const at = (name: string) => path.join(dir, name);
const ffmpeg = (...args: string[]) =>
  execFileSync("ffmpeg", ["-v", "error", "-y", ...args], { encoding: "utf8" });
const hash = (file: string, stream: string) =>
  ffmpeg("-i", file, "-map", stream, "-c", "copy", "-f", "streamhash", "-");
const FONT = { name: "NotoSansKhmer-Regular.ttf", family: "Noto Sans Khmer", data: readFileSync(`public/fonts/${BUNDLED_FONT.name}`) };
const save = async (video: Blob, output: string) => writeFileSync(output, new Uint8Array(await video.arrayBuffer()));
async function translate(input: string, output: string) {
  const { video, ...result } = await translateMkv(await openAsBlob(input), { translator: new FakeTranslator(), font: FONT });
  await save(video, output);
  return result;
}
/** One "a|b|c" row for each stream. */
const show = (file: string, streams: string, entries: string) =>
  execFileSync("ffprobe", ["-v", "error", "-select_streams", streams, "-show_entries", entries, "-of", "csv=p=0:s=|", file],
    { encoding: "utf8" }).trim().split(/\s*\n/);

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "kampusab-test-"));
  writeFileSync(at("in.ass"), ASS);
  writeFileSync(at("in.srt"), SRT);
  const av = ["-f", "lavfi", "-i", "testsrc=d=5:s=640x360", "-f", "lavfi", "-i", "sine=d=5"];
  ffmpeg(...av, "-i", at("in.ass"), "-map", "0", "-map", "1", "-map", "2",
    "-c:v", "libx264", "-preset", "ultrafast", "-c:a", "aac", "-c:s", "copy",
    "-metadata:s:s:0", "language=eng", "-disposition:s:0", "default", at("ass.mkv"));
  ffmpeg("-i", at("ass.mkv"), "-i", at("in.srt"), "-map", "0:v", "-map", "1",
    "-c", "copy", at("srt.mkv"));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("mkv pipeline", () => {
  it("adds a default Khmer track and leaves the rest untouched", async () => {
    const result = await translate(at("ass.mkv"), at("ass.khm.mkv"));
    expect(result).toEqual({ track: 0, sourceLanguage: "eng", translated: 2, skipped: 1 });

    expect((await subtitleTracks(await openAsBlob(at("ass.khm.mkv")))).map((t) => t.language)).toEqual(["eng", "khm"]);
    expect(show(at("ass.khm.mkv"), "t", "stream_tags=filename")).toEqual(["NotoSansKhmer-Regular.ttf"]);
    for (const stream of ["0:v", "0:a", "0:s:0"])
      expect(hash(at("ass.khm.mkv"), stream)).toBe(hash(at("ass.mkv"), stream));

    expect(show(at("ass.khm.mkv"), "s", "stream_disposition=default")).toEqual(["0", "1"]);

    ffmpeg("-i", at("ass.khm.mkv"), "-map", "0:s:1", "-c", "copy", at("out.ass"));
    const before = parseAss(ASS).events;
    const after = parseAss(readFileSync(at("out.ass"), "utf8")).events;
    expect(after.map((e) => [e.start, e.end])).toEqual(before.map((e) => [e.start, e.end]));
    expect(after[0].text).toMatch(/\{\\i1\}.+\{\\i0\}/);
    expect(after[1].text.split("\\N")).toHaveLength(2);
    expect(after[2].text).toBe(before[2].text);
  });

  it("handles SRT without a language tag", async () => {
    const result = await translate(at("srt.mkv"), at("srt.khm.mkv"));
    expect(result).toMatchObject({ sourceLanguage: "eng", translated: 1 });
    expect((await subtitleTracks(await openAsBlob(at("srt.khm.mkv"))))[1].codec).toBe("ass");
  });

  it("reads every line exactly as FFmpeg does, in any text format", async () => {
    writeFileSync(at("in.vtt"), "WEBVTT\n\n00:01.000 --> 00:02.500\nTom &amp; <b>Ann</b>\n");
    ffmpeg("-i", at("ass.mkv"), "-i", at("in.vtt"), "-map", "0:v", "-map", "1", "-c", "copy", at("vtt.mkv"));
    for (const name of ["ass", "srt", "vtt"]) {
      ffmpeg("-i", at(`${name}.mkv`), "-map", "0:s:0", "-c:s", "ass", at(`${name}.ref.ass`));
      const lines = (source: string) =>
        parseAss(source).events.map(({ start, end, style, speaker, text }) => ({ start, end, style, speaker, text }));
      const own = await readSubtitles(await openAsBlob(at(`${name}.mkv`)), 0);
      expect(lines(own)).toEqual(lines(readFileSync(at(`${name}.ref.ass`), "utf8")));
    }
  });

  it("handles files written as they were recorded, without sizes or index", async () => {
    execFileSync("ffmpeg", ["-v", "error", "-y", "-i", at("ass.mkv"), "-map", "0", "-c", "copy", "-live", "1", at("live.mkv")]);
    await translate(at("live.mkv"), at("live.khm.mkv"));
    for (const stream of ["0:v", "0:a", "0:s:0"])
      expect(hash(at("live.khm.mkv"), stream)).toBe(hash(at("live.mkv"), stream));
  });

  it("keeps the index right, and puts each line next to its moment of the video", async () => {
    const order = execFileSync("ffprobe", ["-v", "error", "-show_entries", "packet=pts_time", "-of", "csv=p=0",
      at("ass.khm.mkv")], { encoding: "utf8" }).trim().split(/\s+/).map(parseFloat);
    expect(Math.max(...order.map((time, i) => Math.max(...order.slice(0, i + 1)) - time))).toBeLessThan(1);
    const from = (file: string) => ffmpeg("-ss", "3", "-i", file, "-map", "0:v", "-frames:v", "1", "-f", "framemd5", "-");
    expect(from(at("ass.khm.mkv"))).toBe(from(at("ass.mkv")));
  });

  it("keeps lines after the end of the video, and can add a track twice", async () => {
    const content = ASS.replace("0:00:03.00,0:00:04.00", "0:01:03.00,0:01:04.00");
    const track = { content, title: "Khmer", font: FONT };
    const once = await addKhmerTrack(await openAsBlob(at("ass.mkv")), track);
    const twice = await addKhmerTrack(once, track);
    await save(twice, at("twice.mkv"));
    expect(show(at("twice.mkv"), "s", "stream_disposition=default")).toEqual(["0", "0", "1"]);
    expect(parseAss(await readSubtitles(twice, 2)).events.map((e) => e.start)).toEqual(["0:00:00.50", "0:00:02.00", "0:01:03.00"]);
    expect(hash(at("twice.mkv"), "0:v")).toBe(hash(at("ass.mkv"), "0:v"));
  });

  it("refuses what is not a whole MKV", async () => {
    const whole = await openAsBlob(at("ass.mkv"));
    await expect(subtitleTracks(new Blob(["not a video at all"]))).rejects.toThrow();
    await expect(readSubtitles(whole.slice(0, whole.size / 2), 0)).rejects.toThrow("badVideo");
  });
});
