import { toSentences } from "./sentences";
import { type CastMember, findProblem, type Line, type Reply, type Translated, type Translator } from "./translator";

/** Ratings up to this one get a second reading. Models rate themselves high: a 4 can hide an error. */
const RECHECK_UP_TO = 4;
/** Short requests sent together, so that the second reading takes seconds. */
const PER_REQUEST = 30;
const MAX_RECHECKED = 3 * PER_REQUEST;
const RECHECK_TIMEOUT = 30_000;
/** Ratings up to this one, after the second reading, are shown to the user. */
const SHOW_UP_TO = 2;
const MAX_SHOWN = 10;

export type RatedLine = Line & { translated?: string; confidence?: number };

export interface Doubt {
  parts: Line[];
  /** The translation to check, part by part. */
  khmer: string[];
  /** The lines around it. */
  before: string[];
  after: string[];
}

const rating = (sentence: RatedLine[]) => Math.min(...sentence.map((l) => l.confidence ?? 5));

/** The least certain sentences first. Repeats follow the line they copy. */
function doubtful(lines: RatedLine[], upTo: number): RatedLine[][] {
  return toSentences(lines)
    .filter((s) => s[0].sameAs === undefined && rating(s) <= upTo)
    .sort((a, b) => rating(a) - rating(b));
}

/** One more reading of the uncertain sentences only. Gives back what changed, if anything. */
export async function recheckLines(
  lines: RatedLine[],
  translator: Translator,
  options: { sourceLanguage: string; glossary?: Record<string, string>; cast?: CastMember[] },
): Promise<Map<number, Translated>> {
  const result = new Map<number, Translated>();
  const sentences = doubtful(lines, RECHECK_UP_TO).slice(0, MAX_RECHECKED).sort((a, b) => a[0].id - b[0].id);
  if (!translator.recheck || !sentences.length) return result;

  const position = new Map(lines.map((l, i) => [l.id, i]));
  const doubts = sentences.map((parts): Doubt => {
    const at = position.get(parts[0].id)!;
    return {
      parts,
      khmer: parts.map((l) => l.translated ?? ""),
      before: lines.slice(Math.max(0, at - 2), at).map((l) => l.text),
      after: lines.slice(at + parts.length, at + parts.length + 2).map((l) => l.text),
    };
  });
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("busy")), RECHECK_TIMEOUT);
  });
  try {
    const { sourceLanguage, glossary = {}, cast = [] } = options;
    const requests: Promise<Reply>[] = [];
    for (let at = 0; at < doubts.length; at += PER_REQUEST) {
      const part = doubts.slice(at, at + PER_REQUEST);
      requests.push(Promise.race([translator.recheck(part, { sourceLanguage, glossary, cast }), timeout]));
    }
    // Only a help: where a request fails, the first translation stands.
    const replies = await Promise.allSettled(requests);
    const byId = new Map(
      replies.flatMap((r) => (r.status === "fulfilled" ? r.value : [])).map((r) => [r.id, r]),
    );
    for (const sentence of sentences) {
      if (sentence.some((l) => findProblem(l.text, byId.get(l.id)?.text))) continue;
      for (const { id } of sentence) {
        const { text, confidence } = byId.get(id)!;
        for (const copy of [id, ...lines.filter((l) => l.sameAs === id).map((l) => l.id)]) {
          result.set(copy, { text, confidence });
        }
      }
    }
  } finally {
    clearTimeout(timer);
  }
  return result;
}

/** The few lines worth a look by a person. Lines left untranslated are always among them. */
export function linesToShow(lines: RatedLine[]): Set<number> {
  const sentences = doubtful(lines, SHOW_UP_TO);
  const failed = sentences.filter((s) => rating(s) === 0).length;
  return new Set(sentences.slice(0, Math.max(MAX_SHOWN, failed)).flat().map((l) => l.id));
}
