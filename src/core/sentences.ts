import { type AssEvent, seconds } from "./ass";
import type { Line } from "./translator";

const MAX_PARTS = 4;
const MAX_PAUSE = 1.5;
const MAX_REPEAT_GAP = 5;

/**
 * Marks sentences that run over several lines (`joinsNext`), so that they are translated whole, and
 * repeats of the same text (`sameAs`): animated signs repeat one text on dozens of lines.
 */
export function linkLines(lines: Line[], events: AssEvent[]): Line[] {
  const plain = lines.map((l) => l.text.replace(/⟦\d+⟧/g, "").trim());
  // Without punctuation in the track, a missing full stop says nothing.
  const isPunctuated = plain.filter((t) => /[.!?]["”’)]*$/.test(t)).length > plain.length / 3;
  const isOpen = (i: number) =>
    /[,;:]$/.test(plain[i]) ||
    (isPunctuated && /[\p{L}\p{N}]$/u.test(plain[i])) ||
    (/(?:\.\.\.|…)$/.test(plain[i]) && /^\p{Ll}/u.test(plain[i + 1]));
  const isDialogue = (i: number) => !/\\(?:pos|move)\(/.test(events[i].text) && !/^[-–—]/.test(plain[i]);

  const lastSeen = new Map<string, { id: number; end: number }>();
  let parts = 1;
  return lines.map((line, i) => {
    const event = events[i];
    const next = events[i + 1];
    const end = seconds(event.end);

    const key = `${event.style}\n${line.text}`;
    const seen = lastSeen.get(key);
    const isRepeat = seen !== undefined && Math.abs(seconds(event.start) - seen.end) <= MAX_REPEAT_GAP;
    lastSeen.set(key, { id: isRepeat ? seen.id : line.id, end: Math.max(end, isRepeat ? seen.end : 0) });

    const pause = next ? seconds(next.start) - end : Infinity;
    const joinsNext =
      next !== undefined && parts < MAX_PARTS && isDialogue(i) && isDialogue(i + 1) &&
      event.style === next.style && event.speaker === next.speaker &&
      pause > -0.2 && pause <= MAX_PAUSE && isOpen(i);
    const isJoined = joinsNext || parts > 1;
    parts = joinsNext ? parts + 1 : 1;
    return {
      ...line,
      ...(joinsNext && { joinsNext }),
      ...(isRepeat && !isJoined && { sameAs: seen.id }),
    };
  });
}

/** Lines grouped into whole sentences, in order. */
export function toSentences<T extends Line>(lines: T[]): T[][] {
  const sentences: T[][] = [];
  for (const line of lines) {
    const last = sentences.at(-1)?.at(-1);
    if (last?.joinsNext && line.id === last.id + 1) sentences.at(-1)!.push(line);
    else sentences.push([line]);
  }
  return sentences;
}
