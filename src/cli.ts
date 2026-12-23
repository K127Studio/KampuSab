import { existsSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { subtitleFont } from "./core/font";
import { geminiFromEnv } from "./core/gemini";
import { outputPath, translateMkv } from "./core/pipeline";
import { FakeTranslator } from "./core/translator";

const USAGE = `npm run translate -- <video.mkv> [--track n] [--out file.mkv] [--fake]

  --track   subtitle track number, from 0 (default: chosen automatically)
  --out     output file (default: <video> [KampuSab Kh subbed].mkv)
  --fake    placeholder Khmer instead of Gemini, for testing

Settings in .env: GEMINI_API_KEY, GEMINI_MODEL, KAMPUSAB_FONT_URL.`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      fake: { type: "boolean" },
      track: { type: "string" },
      out: { type: "string" },
    },
  });
  if (!positionals[0]) throw new Error(USAGE);
  // As in Next.js, the first file to set a value wins.
  for (const file of [".env.local", ".env"]) if (existsSync(file)) process.loadEnvFile(file);
  const translator = values.fake ? new FakeTranslator() : geminiFromEnv();
  if (!translator) throw new Error("GEMINI_API_KEY is missing from .env");

  // npm runs scripts from the project folder; relative paths belong to the caller's.
  const from = (file: string) => path.resolve(process.env.INIT_CWD ?? ".", file);
  const input = from(positionals[0]);
  const output = values.out ? from(values.out) : outputPath(input, { isTest: values.fake });
  const result = await translateMkv({
    input,
    output,
    translator,
    title: values.fake ? "Khmer (TEST, not a translation)" : "Khmer",
    track: values.track === undefined ? undefined : Number(values.track),
    font: await subtitleFont(),
    onProgress: (done, total) => console.log(`${done}/${total}`),
  });
  console.log({ output, ...result });
}

main().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
