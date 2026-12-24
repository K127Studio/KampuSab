// Prepares the subtitle renderer of the player in public/jassub. Run it after updating jassub:
//   node scripts/subtitle-renderer.mjs
// Its worker imports a file whose address it only learns when it runs, and Turbopack cannot bundle that.
import { copyFileSync, mkdirSync } from "node:fs";
import { build } from "esbuild";

const from = "node_modules/jassub/dist";
const to = "public/jassub";
mkdirSync(to, { recursive: true });
await build({
  entryPoints: [`${from}/worker/worker.js`], outfile: `${to}/worker.js`,
  bundle: true, format: "esm", minify: true, target: "es2022", legalComments: "eof",
});
for (const name of ["jassub-worker", "jassub-worker-modern"]) {
  for (const type of ["js", "wasm"]) copyFileSync(`${from}/wasm/${name}.${type}`, `${to}/${name}.${type}`);
}
copyFileSync("node_modules/jassub/LICENSE", `${to}/LICENSE`);
