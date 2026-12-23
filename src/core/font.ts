import { access, mkdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/** The font attached to the MKV, and the family name the subtitles ask for. */
export interface KhmerFont {
  file: string;
  family: string;
}

const inProject = (...parts: string[]) => path.join(/* turbopackIgnore: true */ process.cwd(), ...parts);

export const bundledFont = (): KhmerFont => ({
  file: inProject("public", "fonts", "NotoSansKhmer-Regular.ttf"),
  family: "Noto Sans Khmer",
});

/** The family in a Google Fonts link, either the page of a font or the address of its CSS. */
export function familyOf(link: string): string | undefined {
  if (!URL.canParse(link)) return undefined;
  const { hostname, pathname, searchParams } = new URL(link);
  const name =
    hostname === "fonts.googleapis.com"
      ? searchParams.get("family")?.split(/[:|]/)[0]
      : hostname === "fonts.google.com"
        ? /\/specimen\/([^/]+)/.exec(pathname)?.[1].replaceAll("+", " ")
        : undefined;
  const family = name?.trim();
  return family && /^[A-Za-z0-9 ]+$/.test(family) ? family : undefined;
}

async function get(url: string, userAgent: string): Promise<Response> {
  const response = await fetch(url, {
    headers: { "User-Agent": userAgent },
    signal: AbortSignal.timeout(30_000),
  });
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response;
}

/** Google answers old browsers with the whole font as TTF, and new ones with a file per script. */
async function download(family: string, file: string) {
  const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}`;
  const [whole, byScript] = await Promise.all([
    get(url, "node").then((r) => r.text()),
    get(url, "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0").then((r) => r.text()),
  ]);
  const source = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.ttf)\)/.exec(whole)?.[1];
  if (!source || !byScript.includes("/* khmer */")) throw new Error(`${family} has no Khmer`);
  const font = Buffer.from(await (await get(source, "node")).arrayBuffer());
  await mkdir(path.dirname(file), { recursive: true });
  const partial = `${file}.${process.pid}.partial`;
  await writeFile(partial, font);
  await rename(partial, file);
}

/** The font of `KAMPUSAB_FONT_URL`, downloaded once and kept in `data/fonts`, or the bundled one. */
export async function subtitleFont(link = process.env.KAMPUSAB_FONT_URL): Promise<KhmerFont> {
  if (!link?.trim()) return bundledFont();
  const family = familyOf(link.trim());
  if (!family) throw new Error("badFont");
  const file = inProject("data", "fonts", `${family.replaceAll(" ", "")}-Regular.ttf`);
  const isKept = await access(file).then(() => true, () => false);
  if (!isKept) {
    await download(family, file).catch((cause) => {
      throw new Error("badFont", { cause });
    });
  }
  return { file, family };
}
