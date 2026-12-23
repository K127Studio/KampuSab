import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseAss } from "../src/core/ass";
import { bundledFont } from "../src/core/font";
import { probe } from "../src/core/media";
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
const translate = (input: string, output: string) =>
  translateMkv({ input, output, translator: new FakeTranslator(), font: bundledFont() });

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

    const info = await probe(at("ass.khm.mkv"));
    expect(info.subtitles.map((s) => s.language)).toEqual(["eng", "khm"]);
    expect(info.attachments).toBe(1);
    const attached = execFileSync("ffprobe", ["-v", "error", "-select_streams", "t",
      "-show_entries", "stream_tags=filename", "-of", "csv=p=0", at("ass.khm.mkv")], { encoding: "utf8" });
    expect(attached.trim()).toBe("NotoSansKhmer-Regular.ttf");
    for (const stream of ["0:v", "0:a", "0:s:0"])
      expect(hash(at("ass.khm.mkv"), stream)).toBe(hash(at("ass.mkv"), stream));

    const defaults = execFileSync("ffprobe", ["-v", "error", "-select_streams", "s",
      "-show_entries", "stream_disposition=default", "-of", "csv=p=0", at("ass.khm.mkv")],
      { encoding: "utf8" });
    expect(defaults.trim().split(/\s+/)).toEqual(["0", "1"]);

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
    expect((await probe(at("srt.khm.mkv"))).subtitles[1].codec).toBe("ass");
  });

  it("refuses to overwrite an existing file", async () => {
    writeFileSync(at("taken.mkv"), "keep me");
    await expect(translate(at("ass.mkv"), at("taken.mkv"))).rejects.toThrow(/already exists/);
    expect(readFileSync(at("taken.mkv"), "utf8")).toBe("keep me");
    expect(existsSync(at("taken.mkv.partial"))).toBe(false);
  });
});
