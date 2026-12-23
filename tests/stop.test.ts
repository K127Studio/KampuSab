import { describe, expect, it } from "vitest";
import { stoppable } from "../src/core/stoppable";
import { FakeTranslator, type Line, translateLines, type Translator } from "../src/core/translator";
import { shownStatus } from "../src/lib/project";

const LINES: Line[] = Array.from({ length: 6 }, (_, id) => ({ id, text: `Line number ${id}.` }));

describe("stopping a translation", () => {
  it("keeps the finished batches and does not wait for the answer on its way", async () => {
    const controller = new AbortController();
    const fake = new FakeTranslator();
    let calls = 0;
    const slow: Translator = {
      translate: (request) => {
        if (++calls === 1) return fake.translate(request);
        setTimeout(() => controller.abort(), 10);
        return new Promise(() => {});
      },
    };
    const saved: number[] = [];
    await expect(
      translateLines(LINES, stoppable(slow, controller.signal), {
        sourceLanguage: "eng", batchSize: 2, onBatch: (batch) => { saved.push(...batch.keys()); },
      }),
    ).rejects.toThrow("stopped");
    expect(saved).toEqual([0, 1]);
    expect(calls).toBe(2);
  });

  it("does not go on to translate when stopped while reading the names", async () => {
    const controller = new AbortController();
    let calls = 0;
    const translator: Translator = {
      study: () => { controller.abort(); return new Promise(() => {}); },
      translate: async () => { calls++; return []; },
    };
    await expect(
      translateLines(LINES, stoppable(translator, controller.signal), { sourceLanguage: "eng" }),
    ).rejects.toThrow("stopped");
    expect(calls).toBe(0);
  });
});

describe("the status people see", () => {
  it("sets a stop they asked for apart from a failure", () => {
    expect(shownStatus({ status: "failed", error: "stopped" })).toEqual({ name: "stopped", variant: "neutral" });
    expect(shownStatus({ status: "failed", error: "quota" })).toEqual({ name: "failed", variant: "danger" });
    expect(shownStatus({ status: "ready" }).name).toBe("ready");
  });
});
