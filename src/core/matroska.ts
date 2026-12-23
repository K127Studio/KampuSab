import { type AssBlock, fromBlocks, plainHeader, toBlocks } from "./ass";
import {
  type Bytes, element, fixed, join, open, parse, type Place, Reader, type Small, text, uint,
} from "./ebml";

/**
 * Reads the subtitles of an MKV and adds a track to it, without FFmpeg, so that the browser can do it
 * and the video never leaves the visitor's device. Ids are those of the Matroska specification.
 */
const ID = {
  ebml: 0x1a45dfa3, segment: 0x18538067, seekHead: 0x114d9b74, void: 0xec, crc: 0xbf,
  info: 0x1549a966, scale: 0x2ad7b1,
  tracks: 0x1654ae6b, track: 0xae, number: 0xd7, uid: 0x73c5, type: 0x83, isDefault: 0x88, isForced: 0x55aa,
  lacing: 0x9c, language: 0x22b59c, languageTag: 0x22b59d, name: 0x536e, codec: 0x86, setup: 0x63a2,
  encodings: 0x6d80, encoding: 0x6240, encodingScope: 0x5032, compression: 0x5034, algorithm: 0x4254,
  compressionSetup: 0x4255,
  cluster: 0x1f43b675, time: 0xe7, position: 0xa7, previousSize: 0xab, simpleBlock: 0xa3, group: 0xa0,
  block: 0xa1, duration: 0x9b,
  cues: 0x1c53bb6b, cuePoint: 0xbb, cuePositions: 0xb7, cueCluster: 0xf1, cueRelative: 0xf0,
  attachments: 0x1941a469, attached: 0x61a7, fileName: 0x466e, fileType: 0x4660, fileData: 0x465c, fileUid: 0x46ae,
  chapters: 0x1043a770, tags: 0x1254c367, seek: 0x4dbb, seekId: 0x53ab, seekPosition: 0x53ac,
} as const;

const SUBTITLE = 17;
const CODECS: Record<string, string> = {
  "S_TEXT/ASS": "ass", "S_ASS": "ass", "S_TEXT/SSA": "ssa", "S_SSA": "ssa",
  "S_TEXT/UTF8": "subrip", "S_TEXT/ASCII": "subrip",
  "S_TEXT/WEBVTT": "webvtt", "D_WEBVTT/SUBTITLES": "webvtt",
  "S_HDMV/PGS": "PGS", "S_VOBSUB": "VobSub",
};
const TEXT_CODECS = new Set(["ass", "ssa", "subrip", "webvtt"]);

export interface SubtitleTrack {
  /** Position among subtitle streams. */
  index: number;
  codec: string;
  language?: string;
  title: string;
  forced: boolean;
  isText: boolean;
}

const get = (all: Small[], id: number) => all.find((e) => e.id === id)?.data;
const isPart = (id: number) => id === ID.cluster || id === ID.cues || id === ID.tags || id === ID.chapters ||
  id === ID.attachments || id === ID.tracks || id === ID.info || id === ID.seekHead;

interface Segment {
  reader: Reader;
  start: number;
  data: number;
  end: number;
}

async function openSegment(file: Blob): Promise<Segment> {
  const reader = new Reader(file);
  if (!file.size) throw new Error("badVideo");
  const first = await reader.place(0);
  if (first.id !== ID.ebml || !first.end) throw new Error("notMkv");
  for (let at = first.end; at < file.size;) {
    const { id, start, data, end = file.size } = await reader.place(at);
    if (id === ID.segment) return { reader, start, data, end };
    at = end;
  }
  throw new Error("badVideo");
}

/** The parts of the segment. A cluster without a size, as live recordings have, ends at the next part. */
async function* partsOf({ reader, data, end }: Segment): AsyncGenerator<Place & { end: number }> {
  for (let at = data; at < end;) {
    const place = await reader.place(at);
    if (place.end === undefined) {
      if (place.id !== ID.cluster) throw new Error("badVideo");
      place.end = place.data;
      while (place.end < end) {
        const child = await reader.place(place.end);
        if (isPart(child.id)) break;
        if (child.end === undefined) throw new Error("badVideo");
        place.end = child.end;
      }
    }
    yield place as Place & { end: number };
    at = place.end;
  }
}

const isSubtitle = (entry: Small[]) => uint(get(entry, ID.type) ?? new Uint8Array()) === SUBTITLE;
const entriesOf = (tracks: Bytes) => parse(tracks).filter((e) => e.id === ID.track).map((e) => parse(e.data));

function describe(entry: Small[], index: number): SubtitleTrack {
  const string = (id: number) => { const data = get(entry, id); return data && text(data); };
  const id = string(ID.codec) ?? "";
  const codec = CODECS[id] ?? id;
  // Matroska says that a track without a language is English.
  const language = string(ID.language) ?? string(ID.languageTag) ?? "eng";
  return {
    index, codec,
    language: language === "und" ? undefined : language,
    title: string(ID.name) ?? "",
    forced: uint(get(entry, ID.isForced) ?? new Uint8Array()) === 1,
    isText: TEXT_CODECS.has(codec),
  };
}

/** The subtitle tracks. Reads only the beginning of the file. */
export async function subtitleTracks(file: Blob): Promise<SubtitleTrack[]> {
  const segment = await openSegment(file);
  for await (const part of partsOf(segment)) {
    if (part.id !== ID.tracks) continue;
    return entriesOf(await segment.reader.content(part)).filter(isSubtitle).map(describe);
  }
  throw new Error("badVideo");
}

/** Prefers full English dialogue over forced or "Signs & Songs" tracks. */
export function chooseTrack(tracks: SubtitleTrack[]): SubtitleTrack {
  const usable = tracks.filter((t) => t.isText);
  if (!usable.length) throw new Error(tracks.length ? "imageOnly" : "noTracks");
  const score = (t: SubtitleTrack) =>
    (t.language?.startsWith("en") ? 4 : t.language ? 0 : 1) -
    (t.forced || /\b(signs?|songs?|forced)\b/i.test(t.title) ? 3 : 0);
  return usable.reduce((best, t) => (score(t) > score(best) ? t : best));
}

type Decode = (data: Bytes) => Promise<Bytes> | Bytes;

/** Undoes the compression of a track: `scope` is 1 for its blocks and 2 for its setup. */
function decoder(entry: Small[], scope: number): Decode {
  const encodings = parse(get(entry, ID.encodings) ?? new Uint8Array()).filter((e) => e.id === ID.encoding);
  if (!encodings.length) return (data) => data;
  const encoding = parse(encodings[0].data);
  const setup = get(encoding, ID.compression);
  if (encodings.length > 1 || !setup) throw new Error("badVideo");
  if (!(uint(get(encoding, ID.encodingScope) ?? fixed(1, 1)) & scope)) return (data) => data;
  const compression = parse(setup);
  const algorithm = uint(get(compression, ID.algorithm) ?? new Uint8Array());
  if (algorithm === 3) return (data) => join([get(compression, ID.compressionSetup) ?? new Uint8Array(), data]);
  if (algorithm !== 0) throw new Error("badVideo");
  return async (data) => {
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  };
}

/** Track number, time from the start of the cluster, and where the content begins. */
function blockHead(bytes: Uint8Array) {
  const length = Math.clz32(bytes[0]) - 23;
  const track = uint(bytes.subarray(0, length)) - 2 ** (7 * length);
  const time = (((bytes[length] << 8) | bytes[length + 1]) << 16) >> 16;
  return { track, time, length: length + 3 };
}

const scaleOf = (info: Bytes) => uint(get(parse(info), ID.scale) ?? fixed(1_000_000, 4));

/** A text track as ASS, whatever its format, so that there is a single parser. */
export async function readSubtitles(file: Blob, index: number, onProgress?: (part: number) => void): Promise<string> {
  const segment = await openSegment(file);
  const { reader } = segment;
  let scale = 1_000_000;
  let entry: Small[] | undefined;
  let number = 0;
  let decode: Decode = (data) => data;
  const found: { start: number; duration?: number; data: Bytes }[] = [];

  for await (const part of partsOf(segment)) {
    if (part.id === ID.info) scale = scaleOf(await reader.content(part));
    if (part.id === ID.tracks && !entry) {
      entry = entriesOf(await reader.content(part)).filter(isSubtitle)[index];
      if (!entry) throw new Error("noTracks");
      number = uint(get(entry, ID.number)!);
      decode = decoder(entry, 1);
    }
    if (part.id !== ID.cluster) continue;
    if (!entry) throw new Error("badVideo");
    onProgress?.(part.start / file.size);
    let clusterTime = 0;
    for (let at = part.data; at < part.end;) {
      const child = await reader.place(at);
      at = child.end!;
      if (child.id === ID.time) clusterTime = uint(await reader.content(child));
      if (child.id !== ID.simpleBlock && child.id !== ID.group) continue;
      const block = child.id === ID.group ? await blockIn(reader, child) : child;
      const head = blockHead(await reader.read(block.data, Math.min(12, block.end! - block.data)));
      if (head.track !== number) continue;
      const data = (await reader.content(block)).slice(head.length);
      const duration = child.id === ID.group ? get(parse(await reader.content(child)), ID.duration) : undefined;
      found.push({ start: clusterTime + head.time, duration: duration && uint(duration), data: await decode(data) });
    }
  }
  if (!entry) throw new Error("badVideo");

  const seconds = (ticks: number) => (ticks * scale) / 1e9;
  const { codec } = describe(entry, index);
  const blocks: AssBlock[] = found.map(({ start, duration, data }, i) => {
    // Without a duration a line lasts until the next one, for a few seconds at most.
    const next = found[i + 1] ? seconds(found[i + 1].start) : Infinity;
    const from = seconds(start);
    const to = duration === undefined ? Math.min(next, from + 4) : seconds(start + duration);
    return { start: from, end: to, text: text(data) };
  });
  if (codec !== "ass" && codec !== "ssa") {
    const isRawWebVtt = text(get(entry, ID.codec)!).startsWith("D_");
    return fromBlocks(plainHeader(), blocks.map((b, i) => ({
      // FFmpeg writes the name and the settings of a WebVTT line above its text.
      ...b, text: `${i},0,Default,,0,0,0,,${fromMarkup(isRawWebVtt ? b.text.split("\n").slice(2).join("\n") : b.text)}`,
    })));
  }
  const setup = get(entry, ID.setup);
  if (!setup) throw new Error("badVideo");
  return fromBlocks(text(await decoder(entry, 2)(setup)), blocks);
}

async function blockIn(reader: Reader, group: Place): Promise<Place> {
  for (let at = group.data; at < group.end!;) {
    const child = await reader.place(at);
    if (child.id === ID.block) return child;
    at = child.end!;
  }
  throw new Error("badVideo");
}

/** The tags of SRT and WebVTT, as ASS. */
export function fromMarkup(source: string): string {
  return source
    .replace(/<(\/?)([bius])(?:\.[^>]*)?>/gi, (_, close, tag) => `{\\${tag.toLowerCase()}${close ? 0 : 1}}`)
    .replace(/<font[^>]*?color\s*=\s*["']?#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})["']?[^>]*>/gi, "{\\c&H$3$2$1&}")
    .replace(/<\/font>/gi, "{\\c}")
    .replace(/<\/?(?:font|c|v|lang|ruby|rt|span)\b[^>]*>|<\d[\d:.]*>/gi, "")
    .replace(/&(lt|gt|nbsp|amp|lrm|rlm);/g, (_, name: string) => ({ lt: "<", gt: ">", nbsp: "\\h", amp: "&" })[name] ?? "")
    .trim()
    .replace(/\r?\n/g, "\\N");
}

/** What a part of the new file is made of: pieces of the original, by reference, and new bytes. */
interface Piece {
  id: number;
  /** Where it was, for the index to find it again. */
  from?: number;
  parts: (Blob | Bytes)[];
  size: number;
}
const sizeOf = (parts: (Blob | Bytes)[]) =>
  parts.reduce((sum, p) => sum + (p instanceof Blob ? p.size : p.length), 0);
const whole = (id: number, content: (Blob | Bytes)[], from?: number): Piece => {
  const size = sizeOf(content);
  const parts = [open(id, size), ...content];
  return { id, from, parts, size: sizeOf(parts) };
};

const randomId = () => uint(crypto.getRandomValues(new Uint8Array(6))) + 1;

export interface KhmerTrack {
  /** The subtitles, as ASS. */
  content: string;
  title: string;
  font: { name: string; data: Uint8Array };
}

/**
 * The video with one more subtitle track, the default one, and its font attached. Everything else is
 * the original, untouched. The result points at the original file: it is only read when saved.
 */
export async function addKhmerTrack(
  file: Blob, { content, title, font }: KhmerTrack, onProgress?: (part: number) => void,
): Promise<Blob> {
  const segment = await openSegment(file);
  const { reader } = segment;
  const { header, blocks } = toBlocks(content);
  const queue = blocks.sort((a, b) => a.start - b.start);
  let next = 0;
  let scale = 1_000_000;
  let number = 0;
  const pieces: Piece[] = [];

  const ticks = (seconds: number) => Math.round((seconds * 1e9) / scale);
  const lineBlock = (line: AssBlock, clusterTime: number) => {
    const from = ticks(line.start);
    const track = number < 127 ? fixed(0x80 | number, 1) : fixed(0x4000 | number, 2);
    const body = join([track, fixed((from - clusterTime) & 0xffff, 2), fixed(0, 1), new TextEncoder().encode(line.text)]);
    return element(ID.group, element(ID.block, body), element(ID.duration, Math.max(0, ticks(line.end) - from)));
  };
  /** A line too far from any cluster, for example after the end of the video, gets its own. */
  const ownCluster = (line: AssBlock) =>
    whole(ID.cluster, [element(ID.time, ticks(line.start)), lineBlock(line, ticks(line.start))]);

  async function cluster(part: Place & { end: number }) {
    const parts: (Blob | Bytes)[] = [];
    let time = 0;
    let kept = part.data;
    const keepUntil = (at: number) => { if (at > kept) parts.push(file.slice(kept, at)); kept = at; };
    for (let at = part.data; at < part.end;) {
      const child = await reader.place(at);
      at = child.end!;
      if (child.id === ID.time) time = uint(await reader.content(child));
      // Optional, and no longer true once the parts move.
      if (child.id === ID.crc || child.id === ID.position || child.id === ID.previousSize) {
        keepUntil(child.start);
        kept = child.end!;
      }
      if (child.id !== ID.simpleBlock && child.id !== ID.group) continue;
      if (next >= queue.length) continue;
      const block = child.id === ID.group ? await blockIn(reader, child) : child;
      const now = time + blockHead(await reader.read(block.data, Math.min(12, block.end! - block.data))).time;
      while (next < queue.length && ticks(queue[next].start) <= now) {
        const line = queue[next++];
        if (Math.abs(ticks(line.start) - time) > 32_000) {
          pieces.push(ownCluster(line));
          continue;
        }
        keepUntil(child.start);
        parts.push(lineBlock(line, time));
      }
    }
    keepUntil(part.end);
    pieces.push(whole(ID.cluster, parts, part.start - segment.data));
  }

  let cues: Small[] | undefined;
  let hasTracks = false;
  const attachment = element(ID.attached,
    element(ID.fileName, font.name),
    // The name that the most players know.
    element(ID.fileType, "application/x-truetype-font"),
    element(ID.fileData, font.data),
    element(ID.fileUid, randomId()));

  for await (const part of partsOf(segment)) {
    onProgress?.(part.start / file.size);
    if (part.id === ID.cluster) {
      if (!hasTracks) throw new Error("badVideo");
      await cluster(part);
    } else if (part.id === ID.tracks) {
      if (hasTracks) continue;
      hasTracks = true;
      const entries = entriesOf(await reader.content(part));
      number = Math.max(...entries.map((e) => uint(get(e, ID.number)!))) + 1;
      if (number > 16_000) throw new Error("badVideo");
      const isAss = /^\s*\[v4\+ styles\]/im.test(header);
      pieces.push(whole(ID.tracks, [
        ...entries.map((entry) => element(ID.track,
          ...entry
            .filter((e) => e.id !== ID.crc && !(isSubtitle(entry) && e.id === ID.isDefault))
            .map((e) => element(e.id, e.data)),
          ...(isSubtitle(entry) ? [element(ID.isDefault, 0)] : []))),
        element(ID.track,
          element(ID.number, number), element(ID.uid, randomId()), element(ID.type, SUBTITLE),
          element(ID.lacing, 0), element(ID.isDefault, 1), element(ID.language, "khm"), element(ID.name, title),
          element(ID.codec, isAss ? "S_TEXT/ASS" : "S_TEXT/SSA"), element(ID.setup, header)),
      ]));
    } else if (part.id === ID.cues) {
      cues ??= parse(await reader.content(part));
      pieces.push({ id: ID.cues, parts: [], size: 0 });
    } else if (part.id === ID.attachments) {
      pieces.push(whole(ID.attachments, [file.slice(part.data, part.end), attachment]));
    } else if (part.id !== ID.seekHead && part.id !== ID.void && part.id !== ID.crc) {
      if (part.id === ID.info) scale = scaleOf(await reader.content(part));
      const parts = [file.slice(part.start, part.end)];
      pieces.push({ id: part.id, parts, size: sizeOf(parts) });
    }
  }
  if (!hasTracks) throw new Error("badVideo");
  while (next < queue.length) {
    const last = pieces.findLastIndex((p) => p.id === ID.cluster);
    pieces.splice(last + 1, 0, ownCluster(queue[next++]));
  }
  if (!pieces.some((p) => p.id === ID.attachments)) {
    pieces.splice(pieces.findIndex((p) => p.id === ID.tracks) + 1, 0, whole(ID.attachments, [attachment]));
  }

  // The index holds positions, and positions depend on its length: every number in it has a fixed one.
  const places = new Map<number, number>(pieces.flatMap((p) => (p.from === undefined ? [] : [[p.from, 0]])));
  const index = () => element(ID.cues, ...(cues ?? []).flatMap((point) => {
    if (point.id !== ID.cuePoint) return [];
    const children = parse(point.data);
    const kept = children.flatMap((c) => {
      if (c.id !== ID.cuePositions) return [element(c.id, c.data)];
      const fields = parse(c.data);
      const at = places.get(uint(get(fields, ID.cueCluster) ?? new Uint8Array()));
      if (at === undefined) return [];
      return [element(c.id, ...fields.filter((f) => f.id !== ID.cueRelative).map((f) =>
        element(f.id, f.id === ID.cueCluster ? fixed(at, 8) : f.data)))];
    });
    return kept.length > 1 ? [element(ID.cuePoint, ...kept)] : [];
  }));
  const listed = [ID.info, ID.tracks, ID.attachments, ID.chapters, ID.tags, ID.cues] as number[];
  const seekHead = (positions: Map<number, number>) => element(ID.seekHead,
    ...listed.filter((id) => pieces.some((p) => p.id === id)).map((id) =>
      element(ID.seek, element(ID.seekId, id), element(ID.seekPosition, fixed(positions.get(id) ?? 0, 8)))));

  const cuesPiece = pieces.filter((p) => p.id === ID.cues);
  if (cuesPiece.length) cuesPiece[0].size = index().length;
  const positions = new Map<number, number>();
  let at = seekHead(positions).length;
  for (const piece of pieces) {
    if (!positions.has(piece.id)) positions.set(piece.id, at);
    if (piece.from !== undefined) places.set(piece.from, at);
    at += piece.size;
  }
  if (cuesPiece.length) cuesPiece[0].parts = [index()];

  return new Blob([
    file.slice(0, segment.start), open(ID.segment, at), seekHead(positions),
    ...pieces.flatMap((p) => p.parts),
    file.slice(segment.end),
  ], { type: "video/x-matroska" });
}

