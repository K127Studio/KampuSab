import type { Translator } from "./translator";

/** The same translator, but once `signal` is aborted every call fails at once with "stopped". */
export function stoppable(translator: Translator, signal: AbortSignal): Translator {
  const orStop = async <T>(ask: () => Promise<T>): Promise<T> => {
    if (signal.aborted) throw new Error("stopped");
    let stop = () => {};
    const stopped = new Promise<never>((_, reject) => {
      stop = () => reject(new Error("stopped"));
      signal.addEventListener("abort", stop, { once: true });
    });
    try {
      // An answer still on its way is ignored when it comes.
      return await Promise.race([ask(), stopped]);
    } finally {
      signal.removeEventListener("abort", stop);
    }
  };
  return {
    translate: (request) => orStop(() => translator.translate(request)),
    recheck: translator.recheck && ((doubts, about) => orStop(() => translator.recheck!(doubts, about))),
    study: translator.study && ((lines, language) => orStop(() => translator.study!(lines, language))),
  };
}
