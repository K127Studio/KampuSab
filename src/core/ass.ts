export interface AssEvent {
  /** Index into AssFile.lines. */
  line: number;
  start: string;
  end: string;
  style: string;
  speaker: string;
  text: string;
}

export interface AssFile {
  lines: string[];
  events: AssEvent[];
}

/** "0:01:02.50" in seconds. */
export function seconds(time: string): number {
  return time.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

const fieldsOf = (line: string) =>
  line.slice(line.indexOf(":") + 1).split(",").map((f) => f.trim());

/** The last field (Text) may itself contain commas. */
function splitFields(line: string, count: number): { head: string[]; last: string } {
  const parts = line.slice(line.indexOf(":") + 1).split(",");
  return { head: parts.slice(0, count - 1), last: parts.slice(count - 1).join(",") };
}

function walk(lines: string[], visit: (section: string, line: string, i: number) => void) {
  let section = "";
  lines.forEach((line, i) => {
    const header = /^\s*\[(.+)\]\s*$/.exec(line);
    if (header) section = header[1].toLowerCase();
    else visit(section, line, i);
  });
}

export function parseAss(source: string): AssFile {
  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/);
  const events: AssEvent[] = [];
  let format: string[] = [];
  walk(lines, (section, line, i) => {
    if (section !== "events") return;
    if (/^Format:/i.test(line)) format = fieldsOf(line).map((f) => f.toLowerCase());
    else if (/^Dialogue:/i.test(line)) {
      if (format.at(-1) !== "text") throw new Error("ASS: [Events] Format must end with Text");
      const { head, last } = splitFields(line, format.length);
      const get = (name: string) => (head[format.indexOf(name)] ?? "").trim();
      events.push({
        line: i,
        start: get("start"),
        end: get("end"),
        style: get("style").replace(/^\*/, ""),
        speaker: get("name"),
        text: last,
      });
    }
  });
  return { lines, events };
}

/** Vector drawings and karaoke timing cannot be translated meaningfully. */
export function isTranslatable(text: string): boolean {
  if (/\{[^}]*\\(?:p[1-9]|k[fo]?\d)/i.test(text)) return false;
  return /\p{L}/u.test(text.replace(/\{[^}]*\}|\\[Nnh]/g, ""));
}

/**
 * Replaces the given events' text and sets `font` on the styles they use. Letter spacing is removed:
 * players then draw every letter alone, which breaks Khmer clusters apart.
 */
export function rewriteAss(file: AssFile, texts: Map<AssEvent, string>, font: string): string {
  const lines = [...file.lines];
  const styles = new Set<string>();
  for (const [event, text] of texts) {
    const original = lines[event.line];
    lines[event.line] = original.slice(0, original.length - event.text.length) + text;
    styles.add(event.style);
  }
  let format: string[] = [];
  walk(file.lines, (section, line, i) => {
    if (!/^v4\+? styles$/.test(section)) return;
    if (/^Format:/i.test(line)) format = fieldsOf(line).map((f) => f.toLowerCase());
    else if (/^Style:/i.test(line)) {
      const fields = fieldsOf(line);
      if (!styles.has(fields[format.indexOf("name")])) return;
      fields[format.indexOf("fontname")] = font;
      if (format.includes("spacing")) fields[format.indexOf("spacing")] = "0";
      lines[i] = `Style: ${fields.join(",")}`;
    }
  });
  return lines.join("\r\n");
}

/** The same script with larger Khmer: `family` marks the styles it uses. The rest keeps its size. */
export function enlargeKhmer(source: string, family: string, by: number): string {
  const { lines } = parseAss(source);
  const larger = (size: string) => String(Math.round(Number(size) * by * 10) / 10);
  let format: string[] = [];
  return lines.map((line) => {
    if (/^Format:/i.test(line)) format = fieldsOf(line).map((f) => f.toLowerCase());
    else if (/^Style:/i.test(line)) {
      const fields = fieldsOf(line);
      const size = format.indexOf("fontsize");
      if (fields[format.indexOf("fontname")] !== family || !(Number(fields[size]) > 0)) return line;
      fields[size] = larger(fields[size]);
      return `Style: ${fields.join(",")}`;
    }
    return /^Dialogue:.*\p{Script=Khmer}/iu.test(line) ? line.replace(/\\fs(\d+(?:\.\d+)?)/g, (_, size) => `\\fs${larger(size)}`) : line;
  }).join("\r\n");
}

/** A line as Matroska keeps it: "order,layer,style,name,left,right,vertical,effect,text", with its times apart. */
export interface AssBlock {
  /** In seconds. */
  start: number;
  end: number;
  text: string;
}

const BLOCK_FIELDS = ["style", "name", "marginl", "marginr", "marginv", "effect"];
const eventsFormat = (header: string) =>
  `Format: ${/^\s*\[v4 styles\]/im.test(header) ? "Marked" : "Layer"}, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text`;

function timestamp(seconds: number): string {
  const hundredths = Math.round(seconds * 100);
  const two = (n: number) => String(n).padStart(2, "0");
  const whole = Math.floor(hundredths / 100);
  return `${Math.floor(whole / 3600)}:${two(Math.floor(whole / 60) % 60)}:${two(whole % 60)}.${two(hundredths % 100)}`;
}

/** Everything but the lines themselves, ending where they begin. */
function assHeader(source: string): string {
  const kept: string[] = [];
  let isEvents = false;
  for (const line of source.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if (/^\s*\[.+\]\s*$/.test(line)) isEvents = /^\s*\[events\]/i.test(line);
    if (!isEvents) kept.push(line);
  }
  const header = kept.join("\r\n").trimEnd();
  return `${header}\r\n\r\n[Events]\r\n${eventsFormat(header)}\r\n`;
}

export function fromBlocks(setup: string, blocks: AssBlock[]): string {
  const lines = blocks.map(({ start, end, text }) => {
    const [, order, layer, rest] = /^(\d*),([^,]*),([^]*)$/.exec(text) ?? [];
    if (rest === undefined) throw new Error("badVideo");
    return { order: Number(order), line: `Dialogue: ${layer},${timestamp(start)},${timestamp(end)},${rest.replace(/\r?\n/g, "\\N")}` };
  });
  // The order they had in the script, which is not always that of their times.
  lines.sort((a, b) => a.order - b.order);
  return assHeader(setup) + lines.map((l) => `${l.line}\r\n`).join("");
}

export function toBlocks(source: string): { header: string; blocks: AssBlock[] } {
  const { lines, events } = parseAss(source);
  let format: string[] = [];
  walk(lines, (section, line) => {
    if (section === "events" && /^Format:/i.test(line)) format = fieldsOf(line).map((f) => f.toLowerCase());
  });
  const blocks = events.map((event, order) => {
    const { head } = splitFields(lines[event.line], format.length);
    const field = (name: string) => (head[format.indexOf(name)] ?? "").trim();
    const layer = field("layer") || field("marked").replace(/^marked=/i, "") || "0";
    return {
      start: seconds(event.start),
      end: seconds(event.end),
      text: [order, layer, ...BLOCK_FIELDS.map(field), event.text].join(","),
    };
  });
  return { header: assHeader(source), blocks };
}

/** For formats without styles of their own. */
export const plainHeader = () => `[Script Info]
ScriptType: v4.00+
PlayResX: 384
PlayResY: 288
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Arial,16,&Hffffff,&Hffffff,&H0,&H0,0,0,0,0,100,100,0,0,1,1,0,2,10,10,10,1
`;
