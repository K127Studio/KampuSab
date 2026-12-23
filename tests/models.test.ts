import { describe, expect, it } from "vitest";
import { parseConnection, SUPPORTED_MODELS, translatorFor, usableModels, whyFailed } from "../src/core/models";

const KEY = "AIza-not-a-real-key-000000";
const [BEST, SECOND] = SUPPORTED_MODELS;
/** Answers for each model: undefined means that it works. */
const answers = (...failures: (string | undefined)[]) => async (_: string, model: string) =>
  failures[(SUPPORTED_MODELS as readonly string[]).indexOf(model)];

describe("a visitor's key", () => {
  it("gets only the supported models that really answer", async () => {
    expect(await usableModels(KEY, answers(undefined, undefined))).toEqual([BEST, SECOND]);
    expect(await usableModels(KEY, answers("busy", undefined))).toEqual([BEST, SECOND]);
    expect(await usableModels(KEY, answers("quota", "quota"))).toEqual([BEST, SECOND]);
    expect(await usableModels(KEY, answers("noModel", undefined))).toEqual([SECOND]);
    // Google may refuse one model to a key that is good for another.
    expect(await usableModels(KEY, answers(undefined, "badKey"))).toEqual([BEST]);
  });
  it.each([
    ["badKey", ["badKey", "badKey"]],
    ["busy", ["busy", "busy"]],
    ["noModel", ["not found", "not found"]],
  ])("is refused with %s", async (reason, failures) => {
    await expect(usableModels(KEY, answers(...failures))).rejects.toThrow(reason);
  });
  it("tells a limit that comes back tomorrow from a plan without the model", () => {
    const quota = (limit: number) => new Error("quota", { cause: new Error(`Quota exceeded, limit: ${limit}, model: x`) });
    expect(whyFailed(quota(20))).toBe("quota");
    expect(whyFailed(quota(0))).toBe("noModel");
  });
  it("is not even tried when it cannot be one", async () => {
    const never = async () => { throw new Error("tried"); };
    await expect(usableModels("hello", never)).rejects.toThrow("badKey");
  });
  it("cannot name other models in the cookie", () => {
    const cookie = (value: object) => parseConnection(JSON.stringify({ key: KEY, models: [BEST], ...value }));
    expect(cookie({})).toEqual({ key: KEY, models: [BEST] });
    expect(cookie({ models: ["gemini-pro-latest"] })).toBeUndefined();
    expect(cookie({ preferred: "gemini-pro-latest" })).toBeUndefined();
    expect(cookie({ key: "x\ny" })).toBeUndefined();
    expect(parseConnection("nonsense")).toBeUndefined();
  });
  it("starts from the preferred model", () => {
    const translator = translatorFor({ key: KEY, models: [BEST, SECOND], preferred: SECOND });
    expect((translator as unknown as { models: string[] }).models).toEqual([SECOND, BEST]);
  });
});
