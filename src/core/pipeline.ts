import { type AssEvent, type AssFile, isTranslatable, parseAss, rewriteAss } from "./ass";
import { recheckLines } from "./doubts";
import { layoutKhmer } from "./khmer";
import { detectLanguage } from "./language";
import { addKhmerTrack, chooseTrack, readSubtitles, subtitleTracks, type SubtitleTrack } from "./matroska";
import { dropFontOverrides, protect, type ProtectedText, restore } from "./tags";
import { romajiStyles } from "./romaji";
import { linkLines } from "./sentences";
import { type CastMember, type Line, translateLines, type Translator } from "./translator";

export interface PipelineOptions {
  translator: Translator;
  font: { name: string; family: string; data: Uint8Array };
  track?: number;
  title?: string;
  glossary?: Record<string, string>;
  onProgress?: (done: number, total: number) => void;
}

export interface PipelineResult {
  video: Blob;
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

/** The track asked for, or the best one. */
export async function findTrack(file: Blob, index?: number): Promise<SubtitleTrack> {
  const subtitles = await subtitleTracks(file);
  const track = index === undefined ? chooseTrack(subtitles) : subtitles[index];
  if (!track) throw new Error(`Subtitle track ${index} does not exist`);
  if (!track.isText) throw new Error(`Track ${track.index} (${track.codec}) is not text`);
  return track;
}

/** The whole job in one go, without review. */
export async function translateMkv(file: Blob, options: PipelineOptions): Promise<PipelineResult> {
  const { font, title = "Khmer" } = options;
  const track = await findTrack(file, options.track);
  const ass = prepareAss(await readSubtitles(file, track.index), track.language);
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
  return {
    video: await addKhmerTrack(file, { font, title, content: composeAss(ass, texts, font.family) }),
    track: track.index,
    sourceLanguage: ass.sourceLanguage,
    translated: ass.events.length,
    skipped: ass.skipped,
  };
}

/** The name of the new video: the original's, with the KampuSab tag at the end. */
export function outputName(name: string, { isTest = false } = {}): string {
  return `${name.replace(/\.mkv$/i, "")} ${isTest ? "[KampuSab TEST]" : "[KampuSab Kh subbed]"}.mkv`;
}
