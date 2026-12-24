import { describe, expect, it } from "vitest";
import { enlargeKhmer, isTranslatable, parseAss, rewriteAss } from "../src/core/ass";
import { linesToShow, recheckLines } from "../src/core/doubts";
import { parseReply } from "../src/core/gemini";
import { layoutKhmer, visibleLength } from "../src/core/khmer";
import { detectLanguage } from "../src/core/language";
import { chooseTrack, type SubtitleTrack } from "../src/core/matroska";
import { composeAss, outputName, prepareAss, toLines } from "../src/core/pipeline";
import { toSentences } from "../src/core/sentences";
import { dropFontOverrides, protect, restore } from "../src/core/tags";
import { FakeTranslator, findProblem, Refusal, translateLines, type Translator } from "../src/core/translator";

const SENTENCE = "ខ្ញុំចង់ទៅផ្ទះជាមួយអ្នក";

it("keeps the KampuSab tag at the end of the new file's name", () => {
  expect(outputName("02. Film.mkv")).toBe("02. Film [KampuSab Kh subbed].mkv");
});

describe("tags", () => {
  it("hides tags and joins soft breaks", () => {
    const p = protect("{\\pos(1,2)}Hello {\\i1}big{\\i0}\\Nworld");
    expect(p).toEqual({
      prefix: "{\\pos(1,2)}",
      text: "Hello ⟦0⟧big⟦1⟧ world",
      tags: ["{\\i1}", "{\\i0}"],
    });
    expect(restore("⟦0⟧x⟦1⟧", p.tags)).toBe("{\\i1}x{\\i0}");
  });
  it("keeps breaks between two speakers", () => {
    expect(protect("- Yes.\\N- No.").tags).toEqual(["\\N"]);
  });
  it("drops only font overrides", () => {
    expect(dropFontOverrides("{\\fnArial\\i1}a{\\fnArial}b")).toBe("{\\i1}ab");
  });
});

describe("khmer layout", () => {
  it("adds word boundaries without changing the text", () => {
    const out = layoutKhmer(SENTENCE);
    expect(out).toContain("\u200B");
    expect(out.replaceAll("\u200B", "")).toBe(SENTENCE);
  });
  it("wraps long text within the limit, keeping all of it", () => {
    const long = SENTENCE.repeat(4);
    const lines = layoutKhmer(long, 30).split("\\N");
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(visibleLength(line)).toBeLessThanOrEqual(30);
    expect(lines.join("").replaceAll("\u200B", "")).toBe(long);
  });
  it("keeps placeholders", () => {
    expect(layoutKhmer(`⟦0⟧${SENTENCE}⟦1⟧`).replaceAll("\u200B", "")).toBe(`⟦0⟧${SENTENCE}⟦1⟧`);
  });
});

describe("ass", () => {
  const source = [
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize",
    "Style: Main,Arial,20",
    "Style: Other,Arial,20",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, Text",
    "Dialogue: 0,0:00:01.00,0:00:02.00,Main,Rin,Well, hello, you",
    "Comment: 0,0:00:01.00,0:00:02.00,Main,,note",
  ].join("\n");
  it("parses text containing commas and ignores comments", () => {
    const { events } = parseAss(source);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ speaker: "Rin", text: "Well, hello, you" });
  });
  it("rewrites only the text and the styles in use", () => {
    const file = parseAss(source);
    const out = rewriteAss(file, new Map([[file.events[0], "X"]]), "Khmer Font");
    expect(out).toContain("Dialogue: 0,0:00:01.00,0:00:02.00,Main,Rin,X\r\n");
    expect(out).toContain("Style: Main,Khmer Font,20");
    expect(out).toContain("Style: Other,Arial,20");
  });
  it("skips drawings, karaoke and symbols", () => {
    expect(isTranslatable("{\\p1}m 0 0 l 10 10")).toBe(false);
    expect(isTranslatable("{\\k20}la{\\k30}la")).toBe(false);
    expect(isTranslatable("♪ ♪")).toBe(false);
    expect(isTranslatable("{\\pos(1,2)}Hi")).toBe(true);
  });
});

describe("language", () => {
  it.each([
    ["eng", "What is this? I don't think that you have to go with the others."],
    ["ita", "Che cosa è questo? Non mi sono accorto di lui, ma ho un piano per te."],
    ["jpn", "私は学校に行きます"],
    ["khm", SENTENCE],
    [undefined, "Zork blip"],
  ])("detects %s", (code, text) => expect(detectLanguage(text)).toBe(code));
});

describe("track choice", () => {
  const track = (t: Partial<SubtitleTrack>): SubtitleTrack => ({
    index: 0, codec: "ass", title: "", forced: false, isText: true, ...t,
  });
  it("prefers full English dialogue", () => {
    const tracks = [
      track({ index: 0, language: "eng", title: "Signs & Songs" }),
      track({ index: 1, language: "ita" }),
      track({ index: 2, language: "eng", title: "Full" }),
    ];
    expect(chooseTrack(tracks).index).toBe(2);
  });
  it("explains image-only subtitles", () => {
    expect(() => chooseTrack([track({ isText: false })])).toThrow("imageOnly");
  });
});

describe("translateLines", () => {
  const lines = [1, 2, 3].map((id) => ({ id, text: `Line ⟦0⟧${id}` }));
  it("retries only the lines that came back wrong", async () => {
    const asked: number[][] = [];
    const flaky: Translator = {
      async translate(request) {
        asked.push(request.lines.map((l) => l.id));
        const reply = await new FakeTranslator().translate(request);
        return asked.length === 1 ? reply.map((r) => (r.id === 2 ? { ...r, text: "x" } : r)) : reply;
      },
    };
    const out = await translateLines(lines, flaky, { sourceLanguage: "eng" });
    expect(asked).toEqual([[1, 2, 3], [2]]);
    expect(out.size).toBe(3);
  });
  it("fails loudly instead of leaving gaps", async () => {
    const broken: Translator = { translate: async () => [] };
    await expect(translateLines(lines, broken, { sourceLanguage: "eng" })).rejects.toThrow(/missing/);
  });
});

it("rejects foreign letters inside Khmer, unless the source has them", () => {
  expect(findProblem("Are you mad?", "នាង疯了ហ្ហេស?")).toBe("wrongScript");
  expect(findProblem("疯了 means mad", "疯了 មានន័យថាឆ្កួត")).toBeUndefined();
});

it("rejects any other script and broken Khmer clusters", () => {
  expect(findProblem("Hello?", "ហלו?")).toBe("wrongScript");
  expect(findProblem("A month ago", "មួយខែមុន νομ...")).toBe("wrongScript");
  expect(findProblem("Observer", "អ្នកសង្kេតការណ៍")).toBe("wrongScript");
  expect(findProblem("Is it rare?", "វាហácគម្រប់ឬ?")).toBe("wrongScript");
  expect(findProblem("I love CRT TVs!", "ខ្ញុំស្រលាញ់ទូរទស្សន៍ CRT ណាស់!")).toBeUndefined();
});

const HEAD = `[V4+ Styles]
Format: Name, Fontname, Fontsize, Spacing
Style: Default,Arial,20,0
Style: Song,Arial,20,2
Style: Sign,Arial,20,-5

[Events]
Format: Layer, Start, End, Style, Name, Text
`;
const ass = (...rows: string[]) => HEAD + rows.map((r) => `Dialogue: 0,${r}`).join("\n");

describe("preparing a track", () => {
  const ENGLISH = ["Where have you been all day?", "I was looking for the old bridge."]
    .map((t, i) => `0:01:0${i * 4}.00,0:01:0${i * 4 + 2}.00,Default,,${t}`);
  it("leaves romaji lyrics as they are, but not English ones", () => {
    const source = ass(
      ...ENGLISH,
      "0:00:01.00,0:00:04.00,Song,,sakura no hana ga saku koro ni wa",
      "0:00:05.00,0:00:08.00,Song,,kimi to futari de aruita michi",
    );
    expect(toLines(prepareAss(source)).map((l) => l.id)).toEqual([0, 1]);
    expect(prepareAss(source, undefined, false).events).toHaveLength(4);
  });
  it("removes letter spacing where Khmer is written", () => {
    const prepared = prepareAss(ass(...ENGLISH, "0:02:00.00,0:02:04.00,Sign,,{\\fsp3\\b1}Closed"));
    const out = composeAss(prepared, new Map(prepared.events.map((_, i) => [i, SENTENCE])), "Khmer");
    expect(out).toContain("Style: Sign,Khmer,20,0");
    expect(out).toContain("Style: Song,Arial,20,2");
    expect(out).not.toContain("fsp");
  });
  it("joins a sentence cut over two lines, and links repeats", () => {
    const lines = toLines(prepareAss(ass(
      "0:00:01.00,0:00:02.00,Default,,Rather than being early,",
      "0:00:02.10,0:00:04.00,Default,,I believe that it is impossible.",
      "0:00:04.10,0:00:05.00,Default,,What are you saying?",
      "0:00:06.00,0:00:06.50,Sign,,{\\pos(1,1)}Closed",
      "0:00:06.50,0:00:07.00,Sign,,{\\pos(1,2)}Closed",
      "0:03:00.00,0:03:01.00,Default,,What are you saying?",
    )));
    expect(lines.map((l) => l.joinsNext ?? false)).toEqual([true, false, false, false, false, false]);
    expect(lines.map((l) => l.sameAs)).toEqual([undefined, undefined, undefined, undefined, 3, undefined]);
    expect(toSentences(lines).map((s) => s.length)).toEqual([2, 1, 1, 1, 1]);
  });
});

it("never cuts a sentence between batches, and translates repeats once", async () => {
  const asked: number[][] = [];
  const spy: Translator = {
    translate: async (r) => { asked.push(r.lines.map((l) => l.id)); return new FakeTranslator().translate(r); },
  };
  const lines = [
    { id: 0, text: "a" }, { id: 1, text: "b", joinsNext: true }, { id: 2, text: "c" }, { id: 3, text: "a", sameAs: 0 },
  ];
  const out = await translateLines(lines, spy, { sourceLanguage: "eng", batchSize: 2 });
  expect(asked).toEqual([[0], [1, 2]]);
  expect(out.get(3)).toBe(out.get(0));
});

describe("gemini reply", () => {
  const asked = [{ id: 4, text: "a", joinsNext: true }, { id: 5, text: "b" }, { id: 6, text: "c" }];
  const parse = (items: unknown) => parseReply(JSON.stringify(items), asked);
  const good = { id: 6, parts: ["w"], confidence: 5 };
  const w = { id: 6, text: "w", confidence: 5 };
  it("gives each part back to its line, with the rating, and flattens line breaks", () => {
    expect(parse([{ id: 4, whole: "xyz", parts: ["x\ny", "z"], confidence: 2 }, good]))
      .toEqual([{ id: 4, text: "x y", confidence: 2 }, { id: 5, text: "z", confidence: 2 }, w]);
  });
  it.each([
    ["missing", []],
    ["with too few parts", [{ id: 4, parts: ["x"], confidence: 5 }]],
    ["repeated", [{ id: 4, parts: ["x", "y"], confidence: 5 }, { id: 4, parts: ["x", "y"], confidence: 5 }]],
    ["of a wrong type", [{ id: "4", parts: ["x", "y"], confidence: 5 }]],
    ["with an empty part", [{ id: 4, parts: ["x", ""], confidence: 5 }]],
    ["without a rating", [{ id: 4, parts: ["x", "y"] }]],
  ])("leaves out only a sentence %s", (_, items) => expect(parse([...items, good])).toEqual([w]));
  it("refuses a cut reply", () => expect(parseReply('[{"id":4,"pa', asked)).toEqual([]));
});

describe("difficult lines", () => {
  const lines = Array.from({ length: 8 }, (_, id) => ({ id, text: `line ${id}` }));
  const fake = new FakeTranslator();
  it("goes on without a line that never comes back right", async () => {
    const stubborn: Translator = {
      translate: async (r) => (await fake.translate(r)).map((x) => (x.id === 3 ? { ...x, text: "ហלו" } : x)),
    };
    const out = await translateLines(lines, stubborn, { sourceLanguage: "eng" });
    expect(out.get(3)).toEqual({ text: "line 3", confidence: 0 });
    expect(out.size).toBe(8);
    const nearly: Translator = {
      translate: async (r) => r.lines.map(({ id }) => ({ id, text: id === 3 ? `${SENTENCE}ရှား` : SENTENCE })),
    };
    expect((await translateLines(lines, nearly, { sourceLanguage: "eng" })).get(3)).toEqual({ text: SENTENCE, confidence: 0 });
  });
  it("says what was wrong when it asks again", async () => {
    const told: (string | undefined)[] = [];
    const learning: Translator = {
      translate: async (r) => {
        const problem = r.rejected?.get(3)?.problem;
        told.push(problem);
        return (await fake.translate(r)).map((x) => (x.id === 3 && !problem ? { ...x, text: "ရှား" } : x));
      },
    };
    const out = await translateLines(lines, learning, { sourceLanguage: "eng" });
    expect(told).toEqual([undefined, "wrongScript"]);
    expect(out.get(3)!.confidence).not.toBe(0);
  });
  it("isolates a refused line, and still stops when the service is down", async () => {
    const refusing: Translator = {
      translate: async (r) => {
        if (r.lines.some((l) => l.id === 5)) throw new Refusal("blocked");
        return fake.translate(r);
      },
    };
    const out = await translateLines(lines, refusing, { sourceLanguage: "eng" });
    expect([...out].filter(([, t]) => t.confidence === 0).map(([id]) => id)).toEqual([5]);
    const down: Translator = { translate: async () => { throw new Error("quota"); } };
    await expect(translateLines(lines, down, { sourceLanguage: "eng" })).rejects.toThrow("quota");
  });
  it("reads again only the uncertain lines, and shows only those still uncertain", async () => {
    const rated = lines.map((l) => ({ ...l, translated: SENTENCE, confidence: [5, 3, 5, 2, 5, 0, 5, 5][l.id] }));
    let asked: number[] = [];
    const translator: Translator = {
      translate: async () => [],
      recheck: async (doubts) => {
        asked = doubts.map((d) => d.parts[0].id);
        return asked.map((id) => ({ id, text: SENTENCE, confidence: id === 3 ? 1 : 5 }));
      },
    };
    const fixed = await recheckLines(rated, translator, { sourceLanguage: "eng" });
    expect(asked).toEqual([1, 3, 5]);
    expect([...linesToShow(rated.map((l) => ({ ...l, ...fixed.get(l.id) })))]).toEqual([3]);
    const failing: Translator = { ...translator, recheck: async () => { throw new Error("busy"); } };
    expect((await recheckLines(rated, failing, { sourceLanguage: "eng" })).size).toBe(0);
  });
});

it("only the Khmer grows in the player", () => {
  const source = [
    "[V4+ Styles]", "Format: Name, Fontname, Fontsize, Bold", "Style: Main,Noto Sans Khmer,40,0", "Style: Song,Arial,40,0",
    "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    "Dialogue: 0,0:00:01.00,0:00:02.00,Main,,0,0,0,,{\\fs20\\fscx90}សួស្តី", "Dialogue: 0,0:00:01.00,0:00:02.00,Song,,0,0,0,,{\\fs20}la",
  ].join("\r\n");
  const result = enlargeKhmer(source, "Noto Sans Khmer", 1.25);
  expect(result).toContain("Style: Main,Noto Sans Khmer,50,0");
  expect(result).toContain("Style: Song,Arial,40,0");
  expect(result).toContain("{\\fs25\\fscx90}សួស្តី");
  expect(result).toContain("{\\fs20}la");
});
