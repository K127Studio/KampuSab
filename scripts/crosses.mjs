// Draws the crosses at the bottom of every page: a few broken ones at the top, a regular weave at the
// bottom, like a coarse silkscreen. Run: node scripts/crosses.mjs
import sharp from "sharp";

const PIXEL = 4; // CSS pixels; the image is twice as large, for sharp screens
const COLS = 256; // of those pixels. A multiple of 4: the image repeats sideways without a seam
const STEP = 4; // a cross takes 3 pixels, and one is left empty

let seed;
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
/** Slow waves that make the upper edge ragged. Whole numbers of turns, again for the seam. */
const wave = (x) => {
  const turn = (x / COLS) * 2 * Math.PI;
  return 0.5 * Math.sin(3 * turn + 1) + 0.3 * Math.sin(7 * turn + 4) + 0.2 * Math.sin(16 * turn);
};

const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];

async function draw(name, ROWS) {
  seed = 7; // the same drawing every time
  const isInk = Array.from({ length: ROWS }, () => new Uint8Array(COLS));
  /** Two grids of crosses, one in the gaps of the other: the second only starts lower down. */
  for (const [shift, from, to] of [[0, 0, 0.6], [STEP / 2, 0.3, 0.92]]) {
    for (let y = shift + 1; y < ROWS; y += STEP) {
      for (let x = shift + 1; x < COLS; x += STEP) {
        const depth = y / ROWS + 0.22 * wave(x) * (1 - y / ROWS);
        const share = Math.min(1, Math.max(0, (depth - from) / (to - from))) ** 1.5;
        const order = (BAYER[((y - 1 - shift) / STEP) % 4][((x - 1 - shift) / STEP) % 4] + 0.5) / 16;
        // Chance decides at the top, the regular order of the grid further down.
        const chance = Math.max(0, 1 - depth * 1.5);
        if (share < order * (1 - chance) + random() * chance) continue;
        for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const isWorn = (dx || dy) && random() < 0.75 * Math.max(0, 1 - depth * 1.7);
          if (!isWorn && isInk[y + dy]) isInk[y + dy][(x + dx + COLS) % COLS] = 1;
        }
      }
    }
  }

  const size = PIXEL * 2;
  const rects = isInk.flatMap((row, y) => [...row].flatMap((on, x) =>
    on ? [`M${x * size} ${y * size}h${size}v${size}h-${size}z`] : [])).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${COLS * size}" height="${ROWS * size}" shape-rendering="crispEdges"><path d="${rects}"/></svg>`;
  await sharp(Buffer.from(svg), { unlimited: true }).png({ palette: true, colours: 2, compressionLevel: 9 }).toFile(`src/app/${name}.png`);
}

// About 40% of a low, a medium and a high window. Scaling one image would blur its pixels.
await Promise.all([draw("crosses-s", 72), draw("crosses-m", 96), draw("crosses-l", 120)]);
