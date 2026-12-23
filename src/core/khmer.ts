import { PLACEHOLDER } from "./tags";

const ZWSP = "\u200B";
const KHMER = /[\u1780-\u17FF]/;
const OPENING = /[«“‘"'([\-–—]$/;

const words = new Intl.Segmenter("km", { granularity: "word" });
const graphemes = new Intl.Segmenter("km", { granularity: "grapheme" });

/** Visible width in grapheme clusters: placeholders and ZWSP count as zero. */
export function visibleLength(text: string): number {
  const visible = text.replace(PLACEHOLDER, "").replaceAll(ZWSP, "");
  return [...graphemes.segment(visible)].length;
}

/** Splits text into chunks; a line may break before any chunk but the first. */
function breakableChunks(text: string): string[] {
  const chunks: string[] = [];
  let previous = "";
  for (const part of text.split(/(⟦\d+⟧)/)) {
    if (!part) continue;
    if (/^⟦\d+⟧$/.test(part)) {
      if (chunks.length) chunks[chunks.length - 1] += part;
      else chunks.push(part);
      continue;
    }
    for (const { segment, isWordLike } of words.segment(part)) {
      const canBreak =
        isWordLike &&
        previous !== "" &&
        !OPENING.test(previous) &&
        (/\s$/.test(previous) || (KHMER.test(previous) && KHMER.test(segment)));
      if (canBreak || chunks.length === 0) chunks.push(segment);
      else chunks[chunks.length - 1] += segment;
      previous = segment;
    }
  }
  return chunks;
}

/**
 * Khmer has no spaces between words, so players cannot wrap it. Adds zero-width
 * spaces at word boundaries, and explicit \N breaks when text exceeds maxWidth.
 */
export function layoutKhmer(text: string, maxWidth = 42): string {
  const chunks = breakableChunks(text.replaceAll(ZWSP, "").trim());
  const total = visibleLength(chunks.join(""));
  const lineCount = Math.ceil(total / maxWidth);
  const target = total / lineCount;

  const lines: string[][] = [[]];
  let width = 0;
  for (const chunk of chunks) {
    const size = visibleLength(chunk);
    const balanced = width >= target && lines.length < lineCount;
    if (width > 0 && (balanced || width + visibleLength(chunk.trimEnd()) > maxWidth)) {
      lines.push([]);
      width = 0;
    }
    lines[lines.length - 1].push(chunk);
    width += size;
  }
  return lines
    .map((line) =>
      line
        .reduce((acc, c) => (acc === "" || /\s$/.test(acc) ? acc + c : acc + ZWSP + c), "")
        .trim(),
    )
    .join("\\N");
}
