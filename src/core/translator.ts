import type { Doubt } from "./doubts";
import { toSentences } from "./sentences";
import { PLACEHOLDER, placeholdersOf } from "./tags";

export interface Line {
  id: number;
  text: string;
  speaker?: string;
  /** The sentence goes on in the next line. */
  joinsNext?: boolean;
  /** Id of an earlier line with the same text, whose translation is reused. */
  sameAs?: number;
}

/** A person, place or thing that must be written the same way everywhere. */
export interface CastMember {
  name: string;
  khmer: string;
  gender: "male" | "female" | "unknown" | "notPerson";
  note: string;
}

export interface TranslationRequest {
  lines: Line[];
  sourceLanguage: string;
  /** Preceding lines, for context only, with their translation. */
  context: (Line & { khmer?: string })[];
  glossary: Record<string, string>;
  cast: CastMember[];
  /** What was wrong with the previous try, by line id: without it models repeat the mistake. */
  rejected?: Map<number, { text: string; problem: string }>;
}

export interface Translated {
  text: string;
  /** The translator's own rating, 1 (a guess) to 5 (certain); 0 when it could not translate the line. */
  confidence?: number;
}

export type Reply = ({ id: number } & Translated)[];

/** The translator will not answer about these lines; asking for fewer at a time may help. */
export class Refusal extends Error {}

export interface Translator {
  translate(request: TranslationRequest): Promise<Reply>;
  /** Reads uncertain translations again, and corrects and rates them. */
  recheck?(
    doubts: Doubt[],
    about: Pick<TranslationRequest, "sourceLanguage" | "glossary" | "cast">,
  ): Promise<Reply>;
  /** Reads everything first, to settle names and who is who. */
  study?(lines: Line[], sourceLanguage: string): Promise<CastMember[]>;
}

export interface TranslateOptions {
  sourceLanguage: string;
  glossary?: Record<string, string>;
  /** Already known from an earlier run. */
  cast?: CastMember[];
  onCast?: (cast: CastMember[]) => Promise<void> | void;
  batchSize?: number;
  contextSize?: number;
  attempts?: number;
  onProgress?: (done: number, total: number) => void;
  /** Receives each finished batch, so that long jobs can be saved as they go. */
  onBatch?: (batch: Map<number, Translated>) => Promise<void> | void;
}

/** Words with letters that are neither Khmer nor Latin. */
const FOREIGN = /(?:(?=[\p{L}\p{M}])[^\p{Script=Khmer}\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}])+/gu;

export const foreignWords = (source: string, translated: string): string[] =>
  (translated.match(FOREIGN) ?? []).filter((word) => !source.includes(word));

/** Why a translated line is unusable, or undefined when it is fine. */
export function findProblem(source: string, translated: string | undefined): string | undefined {
  if (translated === undefined) return "missing";
  if (!translated.trim()) return "empty";
  if (/[{}\r\n]/.test(translated) || (translated.includes("|") && !source.includes("|"))) return "badCharacters";
  if (placeholdersOf(source).join() !== placeholdersOf(translated).join())
    return "marksChanged";
  // Models sometimes slip a word or a letter of another script into Khmer.
  if (foreignWords(source, translated).length) return "wrongScript";
  // A subscript sign without its consonant, a vowel sign on a Latin letter, or small Latin letters
  // inside a Khmer word.
  const broken = /\u17D2(?![\u1780-\u17B3])|\p{Script=Latin}[\u17B6-\u17D3]|\p{Script=Khmer}\p{Ll}{1,3}\p{Script=Khmer}/u;
  if (broken.test(translated)) return "wrongScript";
  return undefined;
}

/** Asks again in halves when refused, so that one difficult line cannot spoil the others. */
async function askInHalves(translator: Translator, request: TranslationRequest): Promise<Reply> {
  try {
    return await translator.translate(request);
  } catch (error) {
    if (!(error instanceof Refusal)) throw error;
    const sentences = toSentences(request.lines);
    if (sentences.length === 1) return [];
    const half = Math.ceil(sentences.length / 2);
    const first = await askInHalves(translator, { ...request, lines: sentences.slice(0, half).flat() });
    const second = await askInHalves(translator, { ...request, lines: sentences.slice(half).flat() });
    return [...first, ...second];
  }
}

/** The best that can be shown for a line that never came back right: rated 0, to be looked at. */
function fallback(line: Line, attempt: string | undefined): Translated {
  const bare = attempt?.replace(PLACEHOLDER, " ").replace(FOREIGN, "").replace(/[{}|\r\n]+/g, " ").replace(/ {2,}/g, " ").trim();
  // With a foreign word taken out the rest still says more to the viewer than the original language.
  const isUsable = findProblem(line.text.replace(PLACEHOLDER, ""), bare) === undefined &&
    /\p{Script=Khmer}{3}/u.test(bare!) && bare!.length >= attempt!.length / 2;
  return { text: isUsable ? bare! : line.text, confidence: 0 };
}

/**
 * Translates in batches of whole sentences, checking every line and retrying only the sentences
 * with a bad one. Repeated texts are translated once. A few lines that never come back right do not
 * stop the job; many of them do, since then something else is wrong.
 */
export async function translateLines(
  lines: Line[],
  translator: Translator,
  options: TranslateOptions,
): Promise<Map<number, Translated>> {
  const { batchSize = 40, contextSize = 8, attempts = 3, glossary = {}, sourceLanguage } = options;
  const ids = new Set(lines.map((l) => l.id));
  const isRepeat = (l: Line) => l.sameAs !== undefined && ids.has(l.sameAs);
  const repeats = Map.groupBy(lines.filter(isRepeat), (l) => l.sameAs!);
  const unique = lines.filter((l) => !isRepeat(l));

  let cast = options.cast;
  if (!cast && translator.study && unique.length) {
    // Only a help: without it the translation still goes on.
    cast = await translator.study(unique, sourceLanguage).catch(() => undefined);
    if (cast) await options.onCast?.(cast);
  }

  const batches: Line[][] = [[]];
  for (const sentence of toSentences(unique)) {
    if (batches.at(-1)!.length + sentence.length > batchSize && batches.at(-1)!.length) batches.push([]);
    batches.at(-1)!.push(...sentence);
  }

  const result = new Map<number, Translated>();
  const done: Line[] = [];
  for (const lot of batches) {
    let pending = lot;
    const context = done.slice(-contextSize).map((l) => ({ ...l, khmer: result.get(l.id)?.text }));
    const batch = new Map<number, Translated>();
    const lastTry = new Map<number, string>();
    let problems: string[] = [];
    const rejected = new Map<number, { text: string; problem: string }>();
    for (let attempt = 0; attempt < attempts && pending.length; attempt++) {
      const reply = await askInHalves(translator, {
        lines: pending, context, glossary, cast: cast ?? [], sourceLanguage, rejected,
      });
      const byId = new Map(reply.map((r) => [r.id, r]));
      for (const { id, text } of reply) lastTry.set(id, text);
      problems = [];
      pending = toSentences(pending).filter((sentence) => {
        const found = sentence.flatMap((line) => {
          const problem = findProblem(line.text, byId.get(line.id)?.text);
          if (!problem) return [];
          rejected.set(line.id, { text: byId.get(line.id)?.text ?? "", problem });
          return [`line ${line.id}: ${problem}`];
        });
        problems.push(...found);
        if (!found.length) for (const line of sentence) {
          const { text, confidence } = byId.get(line.id)!;
          batch.set(line.id, { text, confidence });
        }
        return found.length > 0;
      }).flat();
    }
    const isTooMany = pending.length > Math.max(2, lot.length / 4);
    if (!isTooMany) for (const line of pending) batch.set(line.id, fallback(line, lastTry.get(line.id)));
    for (const [id, translated] of [...batch]) {
      for (const repeat of repeats.get(id) ?? []) batch.set(repeat.id, translated);
    }
    for (const [id, translated] of batch) result.set(id, translated);
    if (batch.size) await options.onBatch?.(batch);
    if (isTooMany)
      throw new Error(`Translation failed after ${attempts} attempts: ${problems.join("; ")}`);
    done.push(...lot);
    options.onProgress?.(result.size, lines.length);
  }
  return result;
}

/** Placeholder Khmer for testing the pipeline. NOT a translation. */
export class FakeTranslator implements Translator {
  async translate({ lines }: TranslationRequest) {
    return lines.map(({ id, text }) => ({
      id,
      text: text
        .split(/(⟦\d+⟧)/)
        .map((part) => (/^⟦|^\s*$/.test(part) ? part : this.fill(part)))
        .join(""),
    }));
  }

  private fill(part: string): string {
    const dash = /^\s*[-–—]/.test(part) ? "- " : "";
    const repeat = Math.max(1, Math.round(part.length / 25));
    return dash + "ខ្ញុំចង់ទៅផ្ទះជាមួយអ្នក".repeat(repeat);
  }
}
