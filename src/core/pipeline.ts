import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { type AssEvent, type AssFile, isTranslatable, parseAss, rewriteAss } from "./ass";
import { recheckLines } from "./doubts";
import type { KhmerFont } from "./font";
import { layoutKhmer } from "./khmer";
import { detectLanguage } from "./language";
import { addKhmerTrack, chooseTrack, extractAss, probe, type SubtitleTrack } from "./media";
import { dropFontOverrides, protect, type ProtectedText, restore } from "./tags";
import { romajiStyles } from "./romaji";
import { linkLines } from "./sentences";
import { type CastMember, type Line, translateLines, type Translator } from "./translator";

export interface PipelineOptions {
  input: string;
  output: string;
  translator: Translator;
  font: KhmerFont;
  track?: number;
  title?: string;
  glossary?: Record<string, string>;
  onProgress?: (done: number, total: number) => void;
}

export interface PipelineResult {
  track: number;
  sourceLanguage: string;
  translated: number;
  skipped: number;
}

/** Lays out each speaker's part on its own, keeping the breaks between them. */
function finish(translated: string, tags: string[]): string {
  const isBreak = (part: string) => /^⟦\d+⟧$/.test(part) && restore(part, tags) === "\\N";
  const parts: string[] = [""];
  for (const piece of translated.split(/(⟦\d+⟧)/)) {
    if (isBreak(piece)) parts.push("");
    else parts[parts.length - 1] += piece;
  }
  return restore(parts.map((p) => layoutKhmer(p)).join("\\N"), tags);
}

export interface PreparedAss {
  file: AssFile;
  events: AssEvent[];
  texts: ProtectedText[];
  sourceLanguage: string;
  skipped: number;
}

/**
 * Parses a track and finds what to translate. Line ids are positions in `events`, so the same
 * `skipRomaji` must be used every time the same project is prepared.
 */
export function prepareAss(source: string, languageTag?: string, skipRomaji = true): PreparedAss {
  const file = parseAss(source);
  let events = file.events.filter((e) => isTranslatable(e.text));
  if (skipRomaji) {
    const romaji = romajiStyles(events);
    events = events.filter((e) => !romaji.has(e.style));
  }
  if (!events.length) throw new Error("noLines");
  const texts = events.map((e) => protect(e.text));

  // The text wins over the tag: mislabelled tracks are common.
  const plain = texts.map((p) => p.text.replace(/⟦\d+⟧/g, " ")).join("\n");
  const sourceLanguage = detectLanguage(plain) ?? languageTag;
  if (!sourceLanguage) throw new Error("unknownLanguage");
  if (sourceLanguage === "khm") throw new Error("alreadyKhmer");
  return { file, events, texts, sourceLanguage, skipped: file.events.length - events.length };
}

export function toLines({ events, texts }: PreparedAss): Line[] {
  const lines = texts.map((p, id) => ({ id, text: p.text, speaker: events[id].speaker || undefined }));
  return linkLines(lines, events);
}

export function composeAss(ass: PreparedAss, translated: Map<number, string>, font: string) {
  const result = new Map<AssEvent, string>();
  ass.events.forEach((event, id) => {
    const text = translated.get(id);
    if (text === undefined) throw new Error(`Line ${id} has no translation`);
    const { prefix, tags } = ass.texts[id];
    result.set(event, dropFontOverrides(prefix + finish(text, tags)));
  });
  return rewriteAss(ass.file, result, font);
}

/** The subtitle track as ASS text. */
export async function readTrack(input: string, track: SubtitleTrack): Promise<string> {
  return inWorkDir(async (dir) => {
    const file = path.join(dir, "source.ass");
    await extractAss(input, track, file);
    return readFile(file, "utf8");
  });
}

export async function writeKhmerMkv(options: {
  input: string;
  output: string;
  content: string;
  font: KhmerFont;
  title: string;
}) {
  await inWorkDir(async (dir) => {
    const subtitles = path.join(dir, "khmer.ass");
    await writeFile(subtitles, options.content, "utf8");
    await addKhmerTrack({ ...options, subtitles, font: options.font.file });
  });
}

async function inWorkDir<T>(task: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(path.join(tmpdir(), "kampusab-"));
  try {
    return await task(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** The track asked for, or the best one. */
export async function findTrack(input: string, index?: number): Promise<SubtitleTrack> {
  const { subtitles } = await probe(input);
  const track = index === undefined ? chooseTrack(subtitles) : subtitles[index];
  if (!track) throw new Error(`Subtitle track ${index} does not exist`);
  if (!track.isText) throw new Error(`Track ${track.index} (${track.codec}) is not text`);
  return track;
}

/** The whole job in one go, without review. */
export async function translateMkv(options: PipelineOptions): Promise<PipelineResult> {
  const { input, output, font, title = "Khmer" } = options;
  const track = await findTrack(input, options.track);
  const ass = prepareAss(await readTrack(input, track), track.language);
  const { sourceLanguage } = ass;
  const { glossary } = options;
  const lines = toLines(ass);
  let cast: CastMember[] | undefined;
  const translated = await translateLines(lines, options.translator, {
    sourceLanguage,
    glossary,
    onCast: (found) => { cast = found; },
    onProgress: options.onProgress,
  });
  const rated = lines.map((l) => {
    const { text, confidence } = translated.get(l.id)!;
    return { ...l, translated: text, confidence };
  });
  const corrected = await recheckLines(rated, options.translator, { sourceLanguage, glossary, cast });
  const texts = new Map(rated.map((l) => [l.id, corrected.get(l.id)?.text ?? l.translated]));
  await writeKhmerMkv({ input, output, font, title, content: composeAss(ass, texts, font.family) });
  return {
    track: track.index,
    sourceLanguage: ass.sourceLanguage,
    translated: ass.events.length,
    skipped: ass.skipped,
  };
}

/** Where the new video goes: next to the original, with the KampuSab tag at the end of its name. */
export function outputPath(input: string, { isTest = false, copy = 1 } = {}): string {
  const { dir, name } = path.parse(input);
  const tag = isTest ? "[KampuSab TEST]" : "[KampuSab Kh subbed]";
  return path.join(/* turbopackIgnore: true */ dir, `${name}${copy > 1 ? ` (${copy})` : ""} ${tag}.mkv`);
}
