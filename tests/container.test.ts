import { expect, it } from "vitest";
import { errorOf, languageOf, pickSubtitles, problemOf, toSrt } from "../container/job.mjs";

const fine = { duration: 600, language: "en", subtitles: { fr: [], en: [] }, requested_formats: [{ filesize: 1e8 }, { filesize_approx: 1e7 }] };

it.each([
  ["ERROR: [youtube] x: Sign in to confirm you’re not a bot. Use --cookies", "youtubeBlocked"],
  ["ERROR: Unable to download: HTTP Error 429: Too Many Requests", "youtubeBlocked"],
  ["ERROR: [youtube] x: Private video. Sign in if you've been granted access", "youtubeUnavailable"],
  ["ERROR: [youtube] x: Sign in to confirm your age", "youtubeUnavailable"],
  ["ERROR: [youtube] x: Video unavailable", "youtubeUnavailable"],
  ["ERROR: [youtube] x: This live event will begin in 3 hours.", "youtubeLive"],
  ["Traceback", "youtubeFailed"],
])("understands %s", (text, error) => expect(errorOf(text)).toBe(error));

it("refuses what cannot be prepared before downloading it", () => {
  expect(problemOf(fine)).toBeUndefined();
  expect(problemOf({ ...fine, duration: 3601 })).toBe("youtubeTooLong");
  expect(problemOf({ ...fine, requested_formats: [{ filesize: 1.6e9 }] })).toBe("youtubeTooBig");
  expect(problemOf({ ...fine, live_status: "is_live" })).toBe("youtubeLive");
  expect(problemOf({ ...fine, subtitles: { live_chat: [] } })).toBe("youtubeNoSubtitles");
});

it("prefers the author's subtitles, English and the spoken language first", () => {
  expect(pickSubtitles({ language: "ja", subtitles: { ar: [], de: [], es: [], fr: [], it: [], ja: [], "en-GB": [], live_chat: [] } }))
    .toEqual({ isAutomatic: false, languages: ["en-GB", "ja", "ar", "de", "es"] });
});

it("takes only the original of the automatic subtitles", () => {
  expect(pickSubtitles({ language: "en", automatic_captions: { ab: [], en: [], "en-orig": [], km: [] } }))
    .toEqual({ isAutomatic: true, languages: ["en-orig"] });
  expect(pickSubtitles({ language: "ko", automatic_captions: { en: [], ko: [] } }).languages).toEqual(["ko"]);
  expect(pickSubtitles({ automatic_captions: { en: [], ko: [] } }).languages).toEqual([]);
});

it("names languages as Matroska does", () => {
  expect(["en-orig", "zh-Hans", "xx"].map(languageOf)).toEqual(["eng", "chi", "und"]);
});

it("writes scrolling subtitles without repeating or overlapping them", () => {
  const events = [
    { tStartMs: 0, dDurationMs: 9000 },
    { tStartMs: 1000, dDurationMs: 4000, segs: [{ utf8: "so" }, { utf8: " here", tOffsetMs: 300 }] },
    { tStartMs: 2990, dDurationMs: 2010, aAppend: 1, segs: [{ utf8: "\n" }] },
    { tStartMs: 3000, dDurationMs: 3661234, segs: [{ utf8: "we are" }] },
  ];
  expect(toSrt({ events }, true)).toBe("1\n00:00:01,000 --> 00:00:03,000\nso here\n\n2\n00:00:03,000 --> 01:01:04,234\nwe are\n");
});

it("keeps two lines of the author shown together", () => {
  const events = [
    { tStartMs: 0, dDurationMs: 2000, segs: [{ utf8: "- Hi\n- Hello" }] },
    { tStartMs: 0, dDurationMs: 2000, segs: [{ utf8: "[door]" }] },
  ];
  expect(toSrt({ events }, false)).toContain("- Hi\n- Hello\n\n2\n00:00:00,000 --> 00:00:02,000\n[door]");
});
