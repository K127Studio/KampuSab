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
