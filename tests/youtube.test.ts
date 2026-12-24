import { expect, it } from "vitest";
import { fileName, videoId } from "../src/lib/youtube";
import { EMPTY, monthOf, settle, take, type Tally } from "../src/server/tally";

const ID = "eRsGyueVLvQ";

it.each([
  `https://www.youtube.com/watch?v=${ID}`, `  youtu.be/${ID}?t=3 `, `https://m.youtube.com/watch?list=PL1&v=${ID}&index=2`,
  `https://www.youtube.com/shorts/${ID}`, `https://youtube.com/live/${ID}?si=x`, `http://music.youtube.com/watch?v=${ID}`,
])("finds the video of %s", (link) => expect(videoId(link)).toBe(ID));

it.each([
  "", "hello", ID, `https://evil.com/watch?v=${ID}`, `https://youtube.com.evil.com/watch?v=${ID}`,
  `https://www.youtube.com@evil.com/watch?v=${ID}`, "https://www.youtube.com/playlist?list=PL1", "https://youtu.be/short",
  "https://www.youtube.com/watch?v=--exec=rm%20x", `file:///watch?v=${ID}`,
])("refuses %s", (link) => expect(videoId(link)).toBeUndefined());

it("makes a file name of any title", () => {
  expect(fileName('AC/DC: "Live" \\ 100%?')).toBe("AC DC Live 100%.mkv");
  expect(fileName("../../etc")).toBe("etc.mkv");
  expect(fileName(" / ")).toBe("YouTube.mkv");
  expect(fileName("រឿងខ្មែរ")).toBe("រឿងខ្មែរ.mkv");
  expect(fileName("😀".repeat(300))).toBe(`${"😀".repeat(100)}.mkv`);
});

const DAY = "2026-12-24";
/** A download from start to end. */
function download(tally: Tally, who: string[], hasFile = true, day = DAY) {
  const taken = take(tally, who, who[0], day, 0);
  return { ...taken, tally: taken.error ? taken.tally : settle(taken.tally, who[0], hasFile) };
}

it("allows three downloads a day to a browser, and to an address", () => {
  let tally = EMPTY;
  for (let i = 0; i < 3; i++) {
    const result = download(tally, ["ann", "ip1"]);
    expect(result.error).toBeUndefined();
    tally = result.tally;
  }
  expect(download(tally, ["ann", "ip2"]).error).toBe("youtubeLimit");
  expect(download(tally, ["bob", "ip1"]).error).toBe("youtubeLimit");
  expect(download(tally, ["bob", "ip2"]).error).toBeUndefined();
  expect(download(tally, ["ann", "ip1"], true, "2026-12-25").error).toBeUndefined();
});

it("does not count what gave no file, up to ten attempts", () => {
  let tally = EMPTY;
  for (let i = 0; i < 10; i++) tally = download(tally, ["ann"], false).tally;
  expect(tally.counts.ann).toEqual({ attempts: 10, downloads: 0 });
  expect(download(tally, ["ann"]).error).toBe("youtubeLimit");
});

it("runs two at once, one for each visitor, and forgets the lost ones", () => {
  const one = take(EMPTY, ["ann"], "ann", DAY, 0).tally;
  expect(take(one, ["ann"], "ann", DAY, 1).error).toBe("youtubeBusy");
  const two = take(one, ["bob"], "bob", DAY, 1).tally;
  expect(take(two, ["eve"], "eve", DAY, 2).error).toBe("youtubeBusy");
  expect(take(two, ["eve"], "eve", DAY, 21 * 60 * 1000).error).toBeUndefined();
});

it("counts a download once, also across midnight", () => {
  const taken = take(EMPTY, ["ann"], "ann", DAY, 0).tally;
  const next = take(taken, ["bob"], "bob", "2026-12-25", 1).tally;
  const settled = settle(settle(next, "ann", true), "ann", true);
  expect(settled.site).toBe(1);
  expect(Object.keys(settled.slots)).toEqual(["bob"]);
});

it("stops the whole site at ten videos a day, or fifty attempts", () => {
  let videos = EMPTY, attempts = EMPTY;
  for (let i = 0; i < 10; i++) videos = download(videos, [`v${i}`]).tally;
  for (let i = 0; i < 50; i++) attempts = download(attempts, [`v${i}`], false).tally;
  for (const tally of [videos, attempts]) {
    expect(download(tally, ["ann"]).error).toBe("youtubeSiteLimit");
    expect(download(tally, ["ann"], true, "2026-12-25").error).toBeUndefined();
  }
});

it("stops the whole site at seventy videos a month, from the 24th to the 23rd", () => {
  let tally = EMPTY;
  for (let i = 0; i < 70; i++) {
    const result = download(tally, [`v${i}`], true, new Date(Date.UTC(2026, 11, 24 + Math.floor(i / 10))).toISOString().slice(0, 10));
    expect(result.error).toBeUndefined();
    tally = result.tally;
  }
  expect(download(tally, ["ann"], true, "2026-12-31").error).toBe("youtubeMonthLimit");
  expect(download(tally, ["ann"], true, "2027-01-23").error).toBe("youtubeMonthLimit");
  expect(download(tally, ["ann"], true, "2027-01-24").error).toBeUndefined();
});

it("knows the month of a day", () => {
  expect(["2026-12-24", "2027-01-23", "2027-01-24", "2027-03-01"].map(monthOf))
    .toEqual(["2026-12-24", "2026-12-24", "2027-01-24", "2027-02-24"]);
});
