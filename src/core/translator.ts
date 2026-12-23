import { toSentences } from "./sentences";
import { placeholdersOf } from "./tags";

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
}

export interface Translator {
  translate(request: TranslationRequest): Promise<{ id: number; text: string }[]>;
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
  onBatch?: (batch: Map<number, string>) => Promise<void> | void;
}

/** Why a translated line is unusable, or undefined when it is fine. */
export function findProblem(source: string, translated: string | undefined): string | undefined {
  if (translated === undefined) return "missing";
  if (!translated.trim()) return "empty";
  if (/[{}\r\n]/.test(translated)) return "badCharacters";
  if (placeholdersOf(source).join() !== placeholdersOf(translated).join())
    return "marksChanged";
  // Models sometimes slip a word or a letter of another script into Khmer.
  const foreign = translated.match(/(?=\p{L})[^\p{Script=Khmer}\p{Script=Latin}\p{Script=Common}]/gu) ?? [];
  if (foreign.some((letter) => !source.includes(letter))) return "wrongScript";
  // A subscript sign without its consonant, or a vowel sign on a Latin letter.
  if (/\u17D2(?![\u1780-\u17B3])|\p{Script=Latin}[\u17B6-\u17D3]/u.test(translated)) return "wrongScript";
  return undefined;
}

/**
 * Translates in batches of whole sentences, checking every line and retrying only the sentences
 * with a bad one. Repeated texts are translated once.
 */
export async function translateLines(
  lines: Line[],
  translator: Translator,
  options: TranslateOptions,
): Promise<Map<number, string>> {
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

  const result = new Map<number, string>();
  const done: Line[] = [];
  for (const lot of batches) {
    let pending = lot;
    const context = done.slice(-contextSize).map((l) => ({ ...l, khmer: result.get(l.id) }));
    const batch = new Map<number, string>();
    let problems: string[] = [];
    for (let attempt = 0; attempt < attempts && pending.length; attempt++) {
      const reply = await translator.translate({
        lines: pending, context, glossary, cast: cast ?? [], sourceLanguage,
      });
      const byId = new Map(reply.map((r) => [r.id, r.text]));
      problems = [];
      pending = toSentences(pending).filter((sentence) => {
        const found = sentence.flatMap((line) => {
          const problem = findProblem(line.text, byId.get(line.id));
          return problem ? [`line ${line.id}: ${problem}`] : [];
        });
        problems.push(...found);
        if (!found.length) for (const line of sentence) batch.set(line.id, byId.get(line.id)!);
        return found.length > 0;
      }).flat();
    }
    for (const [id, text] of [...batch]) {
      for (const repeat of repeats.get(id) ?? []) batch.set(repeat.id, text);
    }
    for (const [id, text] of batch) result.set(id, text);
    if (batch.size) await options.onBatch?.(batch);
    if (pending.length)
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
