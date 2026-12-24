// What to download and how to read it: no network and no files here, so that it can be tested.

export const MAX_SECONDS = 60 * 60;
export const MAX_BYTES = 1.5e9;
/** Each language is one more request to YouTube. */
const MAX_LANGUAGES = 5;

/** The error message for what yt-dlp has written. */
export function errorOf(text) {
  if (/not a bot|HTTP Error 429|Too Many Requests|rate.?limit/i.test(text)) return "youtubeBlocked";
  if (/live event|premieres? in|is live/i.test(text)) return "youtubeLive";
  if (/private video|unavailable|not available|removed|confirm your age|members.only|age.restricted|copyright|terminated/i.test(text)) {
    return "youtubeUnavailable";
  }
  return "youtubeFailed";
}

export const sizeOf = (info) =>
  (info.requested_formats ?? [info]).reduce((sum, f) => sum + (f.filesize ?? f.filesize_approx ?? 0), 0);

/** Why this video cannot be prepared, if there is a reason. */
export function problemOf(info) {
  if (info.is_live || ["is_live", "is_upcoming", "post_live"].includes(info.live_status)) return "youtubeLive";
  if (!(info.duration > 0)) return "youtubeUnavailable";
  if (info.duration > MAX_SECONDS) return "youtubeTooLong";
  if (sizeOf(info) > MAX_BYTES) return "youtubeTooBig";
  if (!pickSubtitles(info).languages.length) return "youtubeNoSubtitles";
}

const base = (code) => code.toLowerCase().split("-")[0];

/** The author's subtitles; without them, the automatic ones in the language that is spoken. */
export function pickSubtitles(info) {
  const own = Object.keys(info.subtitles ?? {}).filter((code) => code !== "live_chat");
  const spoken = info.language ? base(info.language) : undefined;
  if (own.length) {
    const rank = (code) => (base(code) === "en" ? 0 : base(code) === spoken ? 1 : 2);
    return { isAutomatic: false, languages: own.sort((a, b) => rank(a) - rank(b)).slice(0, MAX_LANGUAGES) };
  }
  // The others are translations made by a machine, one more step away from what is said.
  const all = Object.keys(info.automatic_captions ?? {});
  const original = all.find((code) => code.endsWith("-orig"))
    ?? all.find((code) => code === info.language) ?? all.find((code) => base(code) === spoken);
  return { isAutomatic: true, languages: original ? [original] : [] };
}

/** Matroska wants three letters. */
const THREE = {
  en: "eng", it: "ita", fr: "fre", es: "spa", de: "ger", pt: "por", ja: "jpn", ko: "kor", zh: "chi", th: "tha",
  ru: "rus", ar: "ara", km: "khm", vi: "vie", id: "ind", hi: "hin", nl: "dut", pl: "pol", tr: "tur", uk: "ukr",
  sv: "swe", da: "dan", no: "nor", fi: "fin", cs: "cze", sk: "slo", hu: "hun", ro: "rum", bg: "bul", el: "gre", hr: "hrv",
  sr: "srp", he: "heb", iw: "heb", fa: "per", bn: "ben", ta: "tam", te: "tel", ur: "urd", ms: "may", fil: "fil", my: "bur", lo: "lao",
};
export const languageOf = (code) => THREE[base(code)] ?? "und";

const clock = (ms) => {
  const part = (value, digits = 2) => String(Math.floor(value)).padStart(digits, "0");
  return `${part(ms / 3_600_000)}:${part((ms / 60_000) % 60)}:${part((ms / 1000) % 60)},${part(ms % 1000, 3)}`;
};

/**
 * YouTube's own format as SRT. Automatic subtitles scroll: a line stays while the next one is spoken,
 * so each is cut where the next begins, and nothing is written twice.
 * @param {{ events?: { tStartMs?: number, dDurationMs?: number, aAppend?: number, segs?: { utf8?: string }[] }[] }} content
 * @param {boolean} isAutomatic
 */
export function toSrt({ events = [] }, isAutomatic) {
  const lines = events
    .filter((e) => e.segs && !e.aAppend)
    .map((e) => ({
      start: e.tStartMs ?? 0, end: (e.tStartMs ?? 0) + (e.dDurationMs ?? 0),
      text: e.segs.map((s) => s.utf8 ?? "").join("").replace(/[\u200b\ufeff]/g, "").split("\n").map((l) => l.trim()).filter(Boolean).join("\n"),
    }))
    .filter((l) => l.text);
  return lines
    .map((l, i) => (isAutomatic && lines[i + 1] ? { ...l, end: Math.min(l.end, lines[i + 1].start) } : l))
    .filter((l) => l.end > l.start)
    .map((l, i) => `${i + 1}\n${clock(l.start)} --> ${clock(l.end)}\n${l.text}\n`)
    .join("\n");
}
