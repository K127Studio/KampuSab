const STOPWORDS: Record<string, string[]> = {
  eng: "the you and is to of it that what this not have was with are don't i'm we".split(" "),
  ita: "il che di non è la un per sono ma cosa mi una questo ti con lo ho".split(" "),
  fre: "le la je est pas vous que les un une et tu ce il c'est ne pour des".split(" "),
  spa: "el que no la de es un los una por qué me se con está lo y para".split(" "),
  ger: "ich das die nicht ist du der und es wir sie ein was mit zu wir den".split(" "),
  por: "o que não é de um uma eu você para se com isso os está mas do da".split(" "),
};

const SCRIPTS: [string, RegExp][] = [
  ["jpn", /[\u3040-\u30FF]/g],
  ["kor", /[\uAC00-\uD7AF]/g],
  ["khm", /[\u1780-\u17FF]/g],
  ["tha", /[\u0E00-\u0E7F]/g],
  ["rus", /[\u0400-\u04FF]/g],
  ["ara", /[\u0600-\u06FF]/g],
  ["chi", /[\u4E00-\u9FFF]/g],
];

/** ISO 639-2 code, or undefined when the text gives no clear answer. */
export function detectLanguage(text: string): string | undefined {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (!letters) return undefined;
  for (const [code, script] of SCRIPTS) {
    // Japanese mixes kana with kanji, so a small share of kana is enough.
    const share = (text.match(script)?.length ?? 0) / letters;
    if (share > (code === "jpn" ? 0.1 : 0.5)) return code;
  }
  const tokens = text.toLowerCase().match(/[\p{L}'’]+/gu) ?? [];
  const ranked = Object.entries(STOPWORDS)
    .map(([code, list]) => {
      const set = new Set(list);
      const hits = tokens.filter((t) => set.has(t.replace("’", "'"))).length;
      return { code, score: hits / tokens.length };
    })
    .sort((a, b) => b.score - a.score);
  const [best, second] = ranked;
  return best.score >= 0.08 && best.score >= second.score * 1.3 ? best.code : undefined;
}
