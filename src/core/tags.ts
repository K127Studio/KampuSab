/**
 * ASS override tags are swapped for ⟦n⟧ placeholders before translation, so the
 * translator only ever sees text, and are put back afterwards.
 */
export interface ProtectedText {
  /** Leading tags, kept out of the translator's sight entirely. */
  prefix: string;
  text: string;
  tags: string[];
}

export const PLACEHOLDER = /⟦\d+⟧/g;

/** Soft line breaks become spaces; breaks between "- A" / "- B" speakers are kept. */
export function protect(raw: string): ProtectedText {
  const prefix = /^(?:\{[^}]*\})*/.exec(raw)![0];
  const body = raw.slice(prefix.length);
  const lines = body.split(/\\[Nn]/);
  const isDialogue =
    lines.length > 1 && lines.every((l) => /^\s*[-–—]/.test(l.replace(/\{[^}]*\}/g, "")));

  const tags: string[] = [];
  const hold = (tag: string) => `⟦${tags.push(tag) - 1}⟧`;
  const text = body
    .replace(/\{[^}]*\}|\\[Nn]/g, (m) => {
      if (m.startsWith("{")) return hold(m);
      return isDialogue ? hold("\\N") : " ";
    })
    .replace(/\\h/g, " ")
    .replace(/ {2,}/g, " ")
    .trim();
  return { prefix, text, tags };
}

export function restore(text: string, tags: string[]): string {
  return text.replace(PLACEHOLDER, (m) => tags[Number(m.slice(1, -1))] ?? "");
}

export function placeholdersOf(text: string): string[] {
  return (text.match(PLACEHOLDER) ?? []).sort();
}

/** Drops what breaks Khmer: other fonts, which lack its glyphs, and letter spacing. */
export function dropFontOverrides(text: string): string {
  return text.replace(/\{[^}]*\}/g, (m) => {
    const cleaned = m.replace(/\\(?:fn|fsp)[^\\}]*/g, "");
    return cleaned === "{}" ? "" : cleaned;
  });
}
