import { z } from "zod";
import { DEFAULT_MODELS, GeminiTranslator } from "./gemini";

/**
 * The only models a visitor may use, best first: each has translated real dialogue with our prompt
 * and reply schema. Try a new one that way before adding it; gemini-3.5-flash-lite, for one, mixed
 * Chinese and Thai words into the Khmer.
 */
export const SUPPORTED_MODELS = DEFAULT_MODELS;
export type SupportedModel = (typeof SUPPORTED_MODELS)[number];

export const isKey = (key: string) => /^[\w.-]{20,200}$/.test(key);

/** What a visitor has connected: a key, the models it can really use, and the one they prefer. */
const connectionSchema = z.object({
  key: z.string().refine(isKey),
  models: z.array(z.enum(SUPPORTED_MODELS)).min(1),
  preferred: z.enum(SUPPORTED_MODELS).optional(),
});
export type Connection = z.infer<typeof connectionSchema>;

export function parseConnection(text: string | undefined): Connection | undefined {
  try {
    return connectionSchema.parse(JSON.parse(text ?? ""));
  } catch {
    return undefined;
  }
}

/** The preferred model first; the others take over when it is overloaded or out of quota. */
export function translatorFor({ key, models, preferred }: Connection): GeminiTranslator {
  const first = models.filter((m) => m === preferred);
  return new GeminiTranslator(key, [...first, ...models.filter((m) => m !== preferred)]);
}

const TRIAL_TIMEOUT = 15_000;

/** A daily limit comes back tomorrow; a limit of zero means that the key's plan excludes the model. */
export function whyFailed(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  const isExcluded = error.message === "quota" && /\blimit: 0\b/.test(String(error.cause));
  return isExcluded ? "noModel" : error.message;
}

/** Translates one line exactly as the app does. Returns why it failed, if it did. */
async function tryModel(key: string, model: string): Promise<string | undefined> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("busy")), TRIAL_TIMEOUT);
  });
  try {
    const reply = await Promise.race([
      new GeminiTranslator(key, [model]).translate({
        lines: [{ id: 0, text: "Good morning!" }], context: [], glossary: {}, cast: [], sourceLanguage: "eng",
      }),
      timeout,
    ]);
    return reply.length ? undefined : "noModel";
  } catch (error) {
    return whyFailed(error);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The supported models this key can use. Google's own list is not enough: it also names models that
 * then refuse the key, so each one is tried. A model that is overloaded or has used up its quota
 * counts, since both pass.
 */
export async function usableModels(key: string, attempt = tryModel): Promise<SupportedModel[]> {
  if (!isKey(key)) throw new Error("badKey");
  const failures = await Promise.all(SUPPORTED_MODELS.map((model) => attempt(key, model)));
  // An answer proves the key, and so does a used up quota. Without either, say the most useful reason.
  if (!failures.some((f) => f === undefined || f === "quota")) {
    throw new Error(["badKey", "busy"].find((reason) => failures.includes(reason)) ?? "noModel");
  }
  return SUPPORTED_MODELS.filter((_, i) => [undefined, "busy", "quota"].includes(failures[i]));
}
