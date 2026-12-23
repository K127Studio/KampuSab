// Draws every mascot variant from KampuSab.png. Run: node scripts/mascot.mjs
import sharp from "sharp";

const W = 717, H = 981;
const INK = "#4f2c1d", FUR = "#beb6b0", YELLOW = "#fdec75";
const OUT = "public/mascot";
const svg = (body, w = W, h = H) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`);
const line = `fill="none" stroke="${INK}" stroke-linecap="round" stroke-linejoin="round"`;

const source = await sharp("KampuSab.png").ensureAlpha().resize(W, H, { fit: "fill" }).png().toBuffer();
// One tooth of the hood is transparent in the source: paint it white from behind.
const base = await sharp(svg(`<path d="M505 226 L566 264 L534 270 Z" fill="#fff"/>`))
  .composite([{ input: source }]).png().toBuffer();

const noEyes = `<g fill="${FUR}"><circle cx="277" cy="430" r="31"/><circle cx="493" cy="447" r="31"/>
  <ellipse cx="299" cy="390" rx="17" ry="20"/><ellipse cx="476" cy="404" rx="22" ry="18"/></g>`;
const noMouth = `<ellipse cx="380" cy="490" rx="44" ry="54" fill="${FUR}"/>`;
const face = {
  sleep: `${noEyes}${noMouth}<g ${line} stroke-width="9"><path d="M250 432q27 24 54 0M466 449q27 24 54 0"/><path d="M364 478q16 12 32 0" stroke-width="8"/></g>`,
  happy: `${noEyes}<g ${line} stroke-width="10"><path d="M250 442q27-38 54 0M466 459q27-38 54 0"/></g>`,
  oops: `<g fill="${FUR}"><ellipse cx="299" cy="390" rx="17" ry="20"/><ellipse cx="476" cy="404" rx="22" ry="18"/></g>${noMouth}
    <g ${line} stroke-width="7"><path d="M262 392l34-14M480 392l32 16"/><path d="M356 498q12-14 24 0t24 0" stroke-width="8"/></g>
    <path d="M585 330q-26 40 0 48q26-8 0-48z" fill="#8fd3f4" stroke="${INK}" stroke-width="6"/>`,
  work: `<g ${line} stroke-width="11"><circle cx="277" cy="430" r="52" fill="#fff" fill-opacity=".35"/><circle cx="493" cy="447" r="52" fill="#fff" fill-opacity=".35"/><path d="M329 432q56-20 112 10M225 424l-90-14M545 452l66 6"/></g>`,
};
const variant = (overlay) => sharp(base).composite([{ input: svg(overlay) }]).png().toBuffer();

/** Extra room around the mascot for props, then WebP. */
async function save(name, image, { left = 0, right = 0, top = 0, props = "", width = 520 } = {}) {
  const w = W + left + right, h = H + top;
  const full = await sharp({ create: { width: w, height: h, channels: 4, background: "#0000" } })
    .composite([{ input: image, left, top }, { input: svg(props, w, h) }]).png().toBuffer();
  await sharp(full).resize({ width }).webp({ quality: 88 }).toFile(`${OUT}/${name}.webp`);
}

const star = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0-30Q5-5 30 0Q5 5 0 30Q-5 5-30 0Q-5-5 0-30z" fill="${YELLOW}" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>`;
const z = (x, y, s) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 0h40l-40 48h40" ${line} stroke-width="12"/>`;
const bubble = `<path d="M40 40h330a30 30 0 0 1 30 30v130a30 30 0 0 1-30 30H150l-60 60v-60H40a30 30 0 0 1-30-30V70a30 30 0 0 1 30-30z" fill="#fff" stroke="${INK}" stroke-width="12" stroke-linejoin="round"/>
  <text x="205" y="165" font-family="Khmer OS Siemreap" font-size="92" text-anchor="middle" fill="${INK}">សួស្តី</text>`;

const work = await variant(face.work), happy = await variant(face.happy);
const sleep = await variant(face.sleep), oops = await variant(face.oops);
await Promise.all([
  save("wave", base),
  save("talk", base, { right: 420, props: `<g transform="translate(700 60)">${bubble}</g>`, width: 820 }),
  save("work", work),
  save("happy", happy, { left: 60, right: 60, top: 20, props: star(60, 200, 1.5) + star(780, 150, 1.8) + star(770, 640, 1.1) }),
  save("sleep", sleep, { right: 150, top: 60, props: z(690, 190, 1) + z(750, 100, 1.4) + z(790, 10, 0.8) }),
  save("oops", oops),
  save("flip", await sharp(base).flop().png().toBuffer()),
  // Head only, cut flat, to sit on the top edge of a card.
  sharp(base).extract({ left: 0, top: 0, width: W, height: 505 }).resize({ width: 420 }).webp({ quality: 88 }).toFile(`${OUT}/peek.webp`),
]);

// Same mascot, other hoods: only green pixels change hue.
async function recolour(name, rgb) {
  const { data, info } = await sharp(base).raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const green = g - Math.max(r, b);
    if (green <= 6) continue;
    const mix = Math.min(1, green / 30), light = g / 235;
    for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c] * (1 - mix) + Math.min(255, rgb[c] * light) * mix);
  }
  await save(name, await sharp(data, { raw: info }).png().toBuffer());
}
await Promise.all([recolour("pink", [255, 178, 196]), recolour("sky", [158, 214, 250]), recolour("grape", [205, 184, 250])]);

// Avatar and icons: the mascot on a yellow disc or tile, clipped by its edge.
const bust = await sharp(base).resize({ width: 430 }).extract({ left: 0, top: 0, width: 430, height: 432 }).png().toBuffer();
async function tile(shape) {
  const clipped = await sharp({ create: { width: 512, height: 512, channels: 4, background: "#0000" } })
    .composite([{ input: bust, left: 41, top: 80 }]).png().toBuffer();
  const inside = await sharp(clipped)
    .composite([{ input: svg(shape("#fff", "none"), 512, 512), blend: "dest-in" }]).png().toBuffer();
  return sharp(svg(shape(YELLOW, "none"), 512, 512))
    .composite([{ input: inside }, { input: svg(shape("none", INK), 512, 512) }]).png().toBuffer();
}
const disc = await tile((fill, stroke) => `<circle cx="256" cy="256" r="244" fill="${fill}" stroke="${stroke}" stroke-width="20"/>`);
const square = await tile((fill, stroke) => `<rect x="10" y="10" width="492" height="492" rx="110" fill="${fill}" stroke="${stroke}" stroke-width="20"/>`);
await Promise.all([
  sharp(disc).resize(192).webp({ quality: 90 }).toFile(`${OUT}/avatar.webp`),
  sharp(square).resize(96).png().toFile("src/app/icon.png"),
  sharp(square).resize(180).flatten({ background: YELLOW }).png().toFile("src/app/apple-icon.png"),
]);
