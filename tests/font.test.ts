import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bundledFont, familyOf, subtitleFont } from "../src/core/font";

describe("subtitle font", () => {
  it("uses the bundled font without a link", async () => {
    expect(await subtitleFont("")).toEqual(bundledFont());
    expect(existsSync(bundledFont().file)).toBe(true);
  });

  it.each([
    ["https://fonts.google.com/specimen/Battambang", "Battambang"],
    ["https://fonts.google.com/noto/specimen/Noto+Serif+Khmer?subset=khmer", "Noto Serif Khmer"],
    ["https://fonts.googleapis.com/css2?family=Noto+Serif+Khmer:wght@400;700&display=swap", "Noto Serif Khmer"],
  ])("reads the family in %s", (link, family) => expect(familyOf(link)).toBe(family));

  it.each(["Battambang", "https://example.com/specimen/Battambang", "https://fonts.google.com/",
    "https://fonts.google.com/specimen/..%2F..%2Fx"])("refuses %s", async (link) => {
    await expect(subtitleFont(link)).rejects.toThrow("badFont");
  });
});
