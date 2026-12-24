import { expect, it, vi } from "vitest";
import { YOUTUBE_PATH } from "../src/lib/youtube";
import { handleYouTube, network, type YouTubeEnv } from "../src/server/youtube";

const SESSION = "a".repeat(64);
function setup(refusal?: string) {
  const downloader = {
    start: vi.fn(async () => undefined as string | undefined), status: vi.fn(async () => ({ phase: "checking" as const })),
    finish: vi.fn(async () => undefined), fetch: vi.fn(async () => new Response("video")),
  };
  const quota = { take: vi.fn(async () => refusal), settle: vi.fn(async () => undefined) };
  const names: string[] = [];
  const env: YouTubeEnv = {
    KAMPUSAB_YOUTUBE: "on",
    DOWNLOADERS: { idFromName: (name) => names.push(name), get: () => downloader },
    QUOTA: { idFromName: () => 0, get: () => quota },
  };
  return { env, downloader, quota, names };
}
const call = (env: YouTubeEnv, path: string, body?: object, headers: Record<string, string> = {}) =>
  handleYouTube(new Request(`https://k127.dev${YOUTUBE_PATH}${path}`, {
    method: body ? "POST" : "GET", body: body && JSON.stringify(body),
    headers: { cookie: `x=1; kampusab-session=${SESSION}`, "sec-fetch-site": "same-origin", "cf-connecting-ip": "1.2.3.4", ...headers },
  }), env);
const VIDEO = { id: "eRsGyueVLvQ" };

it("starts a download for the visitor of the cookie", async () => {
  const { env, downloader, quota, names } = setup();
  expect((await call(env, "/start", VIDEO)).status).toBe(202);
  expect(names[0]).toMatch(/^[a-f0-9]{64}$/);
  expect(names[0]).not.toBe(SESSION);
  expect(quota.take).toHaveBeenCalledWith(names[0], "1.2.3.4");
  expect(downloader.start).toHaveBeenCalledWith(names[0], VIDEO.id);
});

it.each([
  ["when it is turned off", 404, { off: true }],
  ["from another site", 403, { headers: { "sec-fetch-site": "cross-site" } }],
  ["without a session", 401, { headers: { cookie: "kampusab-session=nope" } }],
  ["of a bad id", 400, { body: { id: "--exec=whoami" } }],
  ["over the limit", 429, { refusal: "youtubeLimit" }],
])("refuses a download %s", async (_, status, { off, headers, body, refusal }: {
  off?: boolean; headers?: Record<string, string>; body?: object; refusal?: string;
}) => {
  const { env, downloader } = setup(refusal);
  if (off) env.KAMPUSAB_YOUTUBE = "off";
  expect((await call(env, "/start", body ?? VIDEO, headers)).status).toBe(status);
  expect(downloader.start).not.toHaveBeenCalled();
});

it("hands the file over without letting anybody keep a copy", async () => {
  const response = await call(setup().env, "/file");
  expect(await response.text()).toBe("video");
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});

it("treats the IPv6 addresses of one home as one", () => {
  expect(network("2001:db8:0:1:aaaa::1")).toBe(network("2001:0DB8:0000:0001:bbbb:cccc:dddd:eeee"));
  expect(network("2001:db8::1")).toBe("2001:db8:0:0");
  expect(network("1.2.3.4")).toBe("1.2.3.4");
});
