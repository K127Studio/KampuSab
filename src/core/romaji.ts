import type { AssEvent } from "./ass";

/** Japanese syllables in Latin letters: "nomikomareteyuku", "kodoku". */
const WORD = /^(?:(?:(?:kk?|ss?|tt?|pp?|gg?|dd?|bb?|[nhmrzjfw])y?|s?sh|t?ch|t?ts|y)?[aeiou]|n(?![aeiou]))+$/;

/**
 * Styles that hold sung Japanese in Latin letters. It is there to sing along to, and usually has a
 * translation of its own beside it, so it stays as it is. Whole styles are judged, never single
 * lines: a short English line such as "Do you hate me so?" also looks like Japanese syllables.
 */
export function romajiStyles(events: AssEvent[]): Set<string> {
  const words = new Map<string, Set<string>>();
  for (const { style, text } of events) {
    const plain = text.replace(/\{[^}]*\}|\\[Nnh]/g, " ").toLowerCase();
    const seen = words.get(style) ?? new Set<string>();
    for (const word of plain.match(/\p{L}+/gu) ?? []) seen.add(word);
    words.set(style, seen);
  }
  const isRomaji = (seen: Set<string>) =>
    seen.size >= 10 && [...seen].filter((w) => WORD.test(w)).length / seen.size >= 0.75;
  return new Set([...words].filter(([, seen]) => isRomaji(seen)).map(([style]) => style));
}
