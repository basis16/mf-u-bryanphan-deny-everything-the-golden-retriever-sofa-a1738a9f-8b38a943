// Deny Everything — a golden retriever, an exploded sofa cushion, and total innocence.
// Pure-pixel editorial cartoon renderer: no dependencies, seeded, deterministic.
// Writes a 1024x1024 PNG to /output/entry.png (falls back to ./output/entry.png locally).

import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";

const OUT = 1024;
const SS = 2; // supersample factor for anti-aliased edges
const W = OUT * SS;
const H = OUT * SS;
const buf = new Uint8Array(W * H * 4);

type RGB = [number, number, number];
const C = {
  wall: [246, 231, 199] as RGB,
  wallStripe: [240, 220, 182] as RGB,
  floor: [176, 106, 70] as RGB,
  floorLine: [145, 82, 52] as RGB,
  rug: [154, 52, 58] as RGB,
  rugEdge: [112, 34, 42] as RGB,
  ink: [38, 34, 44] as RGB,
  sofa: [23, 97, 107] as RGB,
  sofaLight: [31, 122, 132] as RGB,
  sofaDark: [15, 66, 76] as RGB,
  sofaInk: [13, 44, 54] as RGB,
  gold: [232, 163, 61] as RGB,
  goldLight: [247, 200, 115] as RGB,
  goldDark: [185, 111, 36] as RGB,
  goldInk: [74, 44, 20] as RGB,
  cream: [255, 240, 208] as RGB,
  white: [255, 255, 255] as RGB,
  fluffShadow: [214, 226, 233] as RGB,
  fluffInk: [156, 175, 188] as RGB,
  pink: [244, 164, 158] as RGB,
  pad: [122, 62, 58] as RGB,
  red: [196, 48, 49] as RGB,
  navy: [27, 42, 74] as RGB,
};

// Seeded RNG (mulberry32) — same seed, same fluff, byte-identical reruns.
let seed = 0x5eed1234;
function rnd(): number {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function px(x: number, y: number, c: RGB) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 4;
  buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255;
}
const S = (v: number) => v * SS;

function rect(x: number, y: number, w: number, h: number, c: RGB) {
  for (let j = Math.floor(S(y)); j < S(y + h); j++)
    for (let i = Math.floor(S(x)); i < S(x + w); i++) px(i, j, c);
}

function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, rot = 0) {
  const cos = Math.cos(rot), sin = Math.sin(rot);
  const R = Math.max(rx, ry) + 2;
  for (let j = Math.floor(S(cy - R)); j < S(cy + R); j++)
    for (let i = Math.floor(S(cx - R)); i < S(cx + R); i++) {
      const dx = i / SS - cx, dy = j / SS - cy;
      const u = (dx * cos + dy * sin) / rx, v = (-dx * sin + dy * cos) / ry;
      if (u * u + v * v <= 1) px(i, j, c);
    }
}
const circle = (cx: number, cy: number, r: number, c: RGB) => ellipse(cx, cy, r, r, c);

/** Ellipse with a bold cartoon outline. */
function oEllipse(cx: number, cy: number, rx: number, ry: number, fill: RGB, ink: RGB, lw = 7, rot = 0) {
  ellipse(cx, cy, rx + lw / 2, ry + lw / 2, ink, rot);
  ellipse(cx, cy, rx - lw / 2, ry - lw / 2, fill, rot);
}

function rrect(x: number, y: number, w: number, h: number, r: number, c: RGB) {
  rect(x + r, y, w - 2 * r, h, c);
  rect(x, y + r, w, h - 2 * r, c);
  circle(x + r, y + r, r, c); circle(x + w - r, y + r, r, c);
  circle(x + r, y + h - r, r, c); circle(x + w - r, y + h - r, r, c);
}
function oRrect(x: number, y: number, w: number, h: number, r: number, fill: RGB, ink: RGB, lw = 7) {
  rrect(x - lw / 2, y - lw / 2, w + lw, h + lw, r + lw / 2, ink);
  rrect(x + lw / 2, y + lw / 2, w - lw, h - lw, Math.max(2, r - lw / 2), fill);
}

type Pt = [number, number];
function poly(pts: Pt[], c: RGB) {
  let minY = 1e9, maxY = -1e9;
  for (const p of pts) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); }
  for (let j = Math.floor(S(minY)); j < S(maxY); j++) {
    const y = j / SS;
    const xs: number[] = [];
    for (let k = 0; k < pts.length; k++) {
      const [x1, y1] = pts[k], [x2, y2] = pts[(k + 1) % pts.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y))
        xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let i = Math.floor(S(xs[k])); i < S(xs[k + 1]); i++) px(i, j, c);
  }
}

function capsule(x1: number, y1: number, x2: number, y2: number, w: number, c: RGB) {
  const r = w / 2, dx = x2 - x1, dy = y2 - y1, len2 = dx * dx + dy * dy || 1;
  const minX = Math.min(x1, x2) - r - 1, maxX = Math.max(x1, x2) + r + 1;
  const minY = Math.min(y1, y2) - r - 1, maxY = Math.max(y1, y2) + r + 1;
  for (let j = Math.floor(S(minY)); j < S(maxY); j++)
    for (let i = Math.floor(S(minX)); i < S(maxX); i++) {
      const x = i / SS, y = j / SS;
      let t = ((x - x1) * dx + (y - y1) * dy) / len2;
      t = Math.max(0, Math.min(1, t));
      const ex = x - (x1 + t * dx), ey = y - (y1 + t * dy);
      if (ex * ex + ey * ey <= r * r) px(i, j, c);
    }
}

/** Thick quadratic-bezier stroke (for mouths, brows, wag arcs, collar). */
function curve(p0: Pt, p1: Pt, p2: Pt, w: number, c: RGB) {
  let prev: Pt = p0;
  for (let k = 1; k <= 40; k++) {
    const t = k / 40, u = 1 - t;
    const p: Pt = [
      u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
      u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ];
    capsule(prev[0], prev[1], p[0], p[1], w, c);
    prev = p;
  }
}

function strokePoly(pts: Pt[], w: number, c: RGB, close = true) {
  const n = close ? pts.length : pts.length - 1;
  for (let k = 0; k < n; k++) {
    const a = pts[k], b = pts[(k + 1) % pts.length];
    capsule(a[0], a[1], b[0], b[1], w, c);
  }
}

/** One puff of cushion fluff: clustered circles, pale outline, soft shadow belly. */
function fluff(cx: number, cy: number, scale: number) {
  const blobs: [number, number, number][] = [];
  const n = 5 + Math.floor(rnd() * 3);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + rnd() * 0.7;
    blobs.push([cx + Math.cos(a) * scale * 0.55, cy + Math.sin(a) * scale * 0.34,
      scale * (0.42 + rnd() * 0.3)]);
  }
  blobs.push([cx, cy - scale * 0.15, scale * 0.62]);
  for (const [x, y, r] of blobs) circle(x, y + 3, r + 3.5, C.fluffInk);
  for (const [x, y, r] of blobs) circle(x, y, r, C.white);
  ellipse(cx, cy + scale * 0.42, scale * 0.62, scale * 0.2, C.fluffShadow);
  for (const [x, y, r] of blobs) circle(x, y - r * 0.18, r * 0.82, C.white);
}

/** Tiny airborne tuft. */
function tuft(cx: number, cy: number, r: number) {
  circle(cx, cy + 2, r + 2.5, C.fluffInk);
  circle(cx - r * 0.7, cy + r * 0.3, r * 0.7 + 2.5, C.fluffInk);
  circle(cx + r * 0.7, cy + r * 0.3, r * 0.7 + 2.5, C.fluffInk);
  circle(cx, cy, r, C.white);
  circle(cx - r * 0.7, cy + r * 0.3, r * 0.7, C.white);
  circle(cx + r * 0.7, cy + r * 0.3, r * 0.7, C.white);
}

// 5x7 bitmap glyphs for the speech bubble.
const GLYPH: Record<string, string[]> = {
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
};
function text(str: string, cx: number, y: number, block: number, c: RGB) {
  const w = str.length * 6 * block - block;
  let x = cx - w / 2;
  for (const ch of str) {
    const g = GLYPH[ch];
    if (g) for (let r = 0; r < 7; r++) for (let col = 0; col < 5; col++)
      if (g[r][col] === "1") rect(x + col * block, y + r * block, block, block, c);
    x += 6 * block;
  }
}

// ---------------------------------------------------------------- scene
function draw() {
  // Wall with quiet stripes, floor, rug.
  rect(0, 0, 1024, 1024, C.wall);
  for (let x = 0; x < 1024; x += 128) rect(x, 0, 54, 712, C.wallStripe);
  rect(0, 700, 1024, 324, C.floor);
  rect(0, 692, 1024, 12, C.floorLine);
  for (let y = 762; y < 1024; y += 62) rect(0, y, 1024, 5, C.floorLine);
  ellipse(512, 928, 470, 96, C.rugEdge);
  ellipse(512, 922, 442, 84, C.rug);
  ellipse(512, 922, 372, 62, C.rugEdge);
  ellipse(512, 922, 348, 54, C.rug);

  // Crooked picture frame — something definitely happened here.
  const frame: Pt[] = [[86, 118], [318, 82], [348, 268], [116, 304]];
  poly(frame, C.goldDark); strokePoly(frame, 9, C.ink);
  const inner: Pt[] = [[116, 140], [300, 112], [324, 252], [140, 280]];
  poly(inner, [190, 220, 228]); strokePoly(inner, 5, C.ink);
  circle(262, 158, 24, [250, 205, 92]); // little sun in the painting
  poly([[128, 272], [196, 188], [248, 240], [292, 196], [318, 246]], [92, 148, 106]);

  // Sofa shadow, then the sofa itself: deep teal against the golden dog.
  ellipse(512, 884, 452, 52, [120, 66, 44]);
  oRrect(96, 352, 832, 372, 64, C.sofa, C.sofaInk, 9);            // backrest
  oRrect(126, 382, 352, 300, 44, C.sofaLight, C.sofaInk, 7);      // left back cushion
  oRrect(546, 382, 352, 300, 44, C.sofaLight, C.sofaInk, 7);      // right back cushion
  for (const bx of [212, 392, 632, 812]) for (const by of [462, 588])
    circle(bx, by, 9, C.sofaDark);                                 // cushion buttons
  oRrect(84, 636, 856, 216, 40, C.sofa, C.sofaInk, 9);            // seat base
  oRrect(118, 648, 330, 104, 34, C.sofaLight, C.sofaInk, 7);      // left seat cushion (survivor)
  oRrect(576, 648, 330, 104, 34, C.sofaLight, C.sofaInk, 7);      // right seat cushion
  // The exploded centre cushion: dark burst hole with a jagged torn rim.
  const hole: Pt[] = [[392, 660], [452, 628], [512, 656], [578, 626], [640, 662],
    [618, 724], [652, 776], [560, 800], [512, 768], [452, 802], [380, 772], [410, 716]];
  poly(hole, [10, 34, 42]); strokePoly(hole, 8, C.sofaInk);
  // (Torn cushion halves are drawn after the arms, below, so they flop into view.)
  // Burst seam threads springing from the hole.
  for (const [x, y, dx, dy] of [[420, 650, -46, -40], [512, 640, 6, -52], [604, 650, 48, -38],
    [392, 730, -54, 6], [632, 730, 54, 6]] as const)
    curve([x, y], [x + dx * 0.6, y + dy], [x + dx, y + dy * 0.4], 5, C.cream);
  // Arms over everything, big and round.
  oRrect(52, 486, 168, 366, 70, C.sofa, C.sofaInk, 9);
  oRrect(804, 486, 168, 366, 70, C.sofa, C.sofaInk, 9);
  ellipse(136, 540, 58, 34, C.sofaLight);
  ellipse(888, 540, 58, 34, C.sofaLight);
  rect(150, 846, 34, 52, C.sofaInk); rect(840, 846, 34, 52, C.sofaInk); // legs

  // Two torn cushion halves flopped wide open either side of the dog,
  // pale torn lining and jagged burst edges facing the viewer.
  const flapL: Pt[] = [[372, 612], [238, 664], [196, 764], [214, 848], [372, 842],
    [330, 772], [384, 724], [332, 682]];
  poly(flapL, C.sofaLight); strokePoly(flapL, 9, C.sofaInk);
  const flapLi: Pt[] = [[344, 652], [262, 696], [238, 776], [252, 818], [344, 812],
    [312, 758], [352, 720], [316, 690]];
  poly(flapLi, C.cream); strokePoly(flapLi, 5, C.sofaInk);
  const flapR: Pt[] = [[584, 612], [718, 664], [760, 764], [742, 848], [584, 842],
    [626, 772], [572, 724], [624, 682]];
  poly(flapR, C.sofaLight); strokePoly(flapR, 9, C.sofaInk);
  const flapRi: Pt[] = [[612, 652], [694, 696], [718, 776], [704, 818], [612, 812],
    [644, 758], [604, 720], [640, 690]];
  poly(flapRi, C.cream); strokePoly(flapRi, 5, C.sofaInk);

  // Burst cushion halves sprung open behind the dog's shoulders, lining out.
  const wingL: Pt[] = [[352, 486], [222, 516], [186, 648], [318, 700], [292, 606], [366, 562]];
  poly(wingL, C.sofaLight); strokePoly(wingL, 9, C.sofaInk);
  const wingLi: Pt[] = [[330, 522], [248, 546], [224, 632], [306, 666], [288, 600], [340, 566]];
  poly(wingLi, C.cream); strokePoly(wingLi, 5, C.sofaInk);
  const wingR: Pt[] = [[604, 486], [734, 516], [770, 648], [638, 700], [664, 606], [590, 562]];
  poly(wingR, C.sofaLight); strokePoly(wingR, 9, C.sofaInk);
  const wingRi: Pt[] = [[626, 522], [708, 546], [732, 632], [650, 666], [668, 600], [616, 566]];
  poly(wingRi, C.cream); strokePoly(wingRi, 5, C.sofaInk);

  // Fluff erupting behind the dog's shoulders and piled on both seat cushions.
  fluff(238, 716, 54); fluff(722, 716, 54);
  // Fluff mound the dog is planted in, spilling over the seat.
  fluff(330, 742, 74); fluff(694, 742, 74);
  fluff(512, 776, 96); fluff(404, 792, 80); fluff(622, 792, 80);
  fluff(252, 796, 58); fluff(772, 796, 58);

  // Tail, wagging hard behind him — the one honest part of the dog.
  curve([636, 742], [788, 724], [824, 596], 74, C.goldInk);
  curve([636, 742], [788, 724], [824, 596], 56, C.gold);
  curve([800, 640], [838, 612], [826, 566], 40, C.goldLight);
  curve([852, 520], [896, 566], [886, 630], 9, C.ink);   // wag arcs
  curve([822, 478], [886, 540], [872, 628], 9, C.ink);

  // Body: proud, upright, chest out.
  oEllipse(478, 626, 196, 216, C.gold, C.goldInk, 9);
  ellipse(478, 676, 118, 142, C.cream);                       // chest / belly
  oEllipse(330, 772, 96, 74, C.gold, C.goldInk, 8, -0.35);    // haunches
  oEllipse(626, 772, 96, 74, C.gold, C.goldInk, 8, 0.35);
  oEllipse(322, 846, 76, 36, C.goldLight, C.goldInk, 7);      // hind paws
  oEllipse(634, 846, 76, 36, C.goldLight, C.goldInk, 7);
  for (const fx of [292, 322, 352, 604, 634, 664])
    capsule(fx, 828, fx, 852, 6, C.goldInk);                  // toes
  // One front leg planted straight down, very formal, shoulder tucked into the chest.
  capsule(392, 612, 386, 820, 86, C.goldInk);
  capsule(392, 612, 386, 820, 68, C.gold);
  ellipse(446, 622, 104, 66, C.cream); // chest fur swallows the leg's top
  oEllipse(386, 838, 58, 34, C.goldLight, C.goldInk, 7);
  for (const fx of [360, 386, 412]) capsule(fx, 822, fx, 846, 6, C.goldInk);

  // Collar with a tag: a good boy, officially.
  curve([392, 486], [478, 540], [564, 486], 34, C.red);
  curve([392, 486], [478, 540], [564, 486], 34, C.red);
  oEllipse(478, 540, 24, 24, [250, 205, 92], C.goldInk, 6);
  circle(478, 540, 7, C.goldDark);

  // Head: big, golden, unshakeably calm.
  oEllipse(306, 356, 72, 148, C.goldDark, C.goldInk, 9, 0.28);   // ears
  oEllipse(650, 356, 72, 148, C.goldDark, C.goldInk, 9, -0.28);
  ellipse(316, 372, 38, 104, C.gold, 0.28);
  ellipse(640, 372, 38, 104, C.gold, -0.28);
  oEllipse(478, 336, 188, 172, C.gold, C.goldInk, 9);
  ellipse(478, 268, 128, 84, C.goldLight);                        // forehead light
  // Cheek fluff zigzags.
  poly([[308, 420], [262, 452], [314, 470], [276, 508], [344, 500]], C.gold);
  poly([[648, 420], [694, 452], [642, 470], [680, 508], [612, 500]], C.gold);
  // Muzzle, nose, smug little mouth.
  oEllipse(478, 424, 104, 76, C.cream, C.goldInk, 7);
  oEllipse(478, 384, 44, 32, [40, 32, 36], C.ink, 6);
  ellipse(462, 372, 14, 9, [120, 110, 116], -0.4);                // nose shine
  capsule(478, 414, 478, 440, 7, C.goldInk);
  curve([478, 440], [438, 470], [398, 452], 8, C.goldInk);        // smirk, longer left
  curve([478, 440], [512, 462], [540, 448], 8, C.goldInk);
  ellipse(478, 486, 34, 16, C.pink);                              // tongue tip, unbothered
  // Eyes: half-lidded, glancing away from the evidence.
  for (const ex of [404, 552]) {
    oEllipse(ex, 322, 40, 34, C.white, C.goldInk, 7);
    circle(ex - 16, 312, 16, C.ink);                              // pupils look up-left
    circle(ex - 22, 304, 6, C.white);
    ellipse(ex, 300, 42, 20, C.gold);                             // heavy innocent lids
    curve([ex - 40, 306], [ex, 292], [ex + 40, 306], 7, C.goldInk);
  }
  curve([362, 262], [404, 244], [446, 260], 11, C.goldInk);       // raised brows
  curve([510, 260], [552, 244], [594, 262], 11, C.goldInk);
  ellipse(356, 404, 30, 17, C.pink);                              // blush
  ellipse(600, 404, 30, 17, C.pink);

  // The denial paw, drawn over everything: raised, pad to the viewer — "stop, wasn't me."
  capsule(596, 606, 736, 452, 92, C.goldInk);
  capsule(596, 606, 736, 452, 74, C.gold);
  oEllipse(772, 408, 70, 84, C.goldLight, C.goldInk, 9, 0.22);
  ellipse(772, 438, 32, 26, C.pad, 0.22);                         // main pad
  for (const [tx, ty] of [[726, 378], [764, 358], [802, 374]] as const)
    ellipse(tx, ty, 16, 21, C.pad, 0.22);                         // toe beans

  // Evidence on the suspect: fluff hat, fluff on ear, fluff on the denial paw.
  fluff(398, 176, 52);
  tuft(664, 470, 20);
  tuft(706, 356, 17);

  // Fluff everywhere else: arms, floor drifts, still falling.
  fluff(140, 512, 46); fluff(888, 512, 46);
  fluff(168, 912, 66); fluff(856, 912, 66);
  fluff(330, 946, 54); fluff(694, 946, 54);
  fluff(512, 962, 60);
  for (let k = 0; k < 26; k++) {
    const x = 60 + rnd() * 904, y = 90 + rnd() * 560;
    if (x > 270 && x < 690 && y > 140 && y < 540) continue;       // keep the face clear
    if (x > 600 && y < 230) continue;                             // keep the bubble clear
    tuft(x, y, 10 + rnd() * 13);
  }
  for (let k = 0; k < 40; k++) circle(40 + rnd() * 944, 120 + rnd() * 820, 3 + rnd() * 4, C.white);

  // Speech bubble: the whole defence, in two words.
  poly([[668, 168], [606, 238], [712, 196]], C.white);
  strokePoly([[668, 168], [606, 238], [712, 196]], 7, C.ink, false);
  oRrect(624, 30, 368, 168, 52, C.white, C.ink, 9);
  poly([[660, 186], [618, 232], [706, 190]], C.white);            // clean the tail join
  text("WASN'T", 808, 52, 9, C.navy);
  text("ME!", 808, 126, 9, C.navy);
}

// ---------------------------------------------------------------- PNG out
const CRC = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

function encodePng(): Uint8Array {
  // Box-downsample the supersampled buffer to 1024x1024.
  const raw = new Uint8Array(OUT * (1 + OUT * 4));
  for (let y = 0; y < OUT; y++) {
    const row = y * (1 + OUT * 4);
    raw[row] = 0;
    for (let x = 0; x < OUT; x++) {
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < SS; dy++) for (let dx = 0; dx < SS; dx++) {
        const i = ((y * SS + dy) * W + x * SS + dx) * 4;
        r += buf[i]; g += buf[i + 1]; b += buf[i + 2];
      }
      const o = row + 1 + x * 4, n = SS * SS;
      raw[o] = Math.round(r / n); raw[o + 1] = Math.round(g / n);
      raw[o + 2] = Math.round(b / n); raw[o + 3] = 255;
    }
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, OUT); dv.setUint32(4, OUT);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit RGBA
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ];
  const png = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let off = 0;
  for (const p of parts) { png.set(p, off); off += p.length; }
  return png;
}

draw();
const png = encodePng();
let dest = "/output/entry.png";
try {
  mkdirSync("/output", { recursive: true });
  writeFileSync(dest, png);
} catch {
  mkdirSync("output", { recursive: true });
  dest = "output/entry.png";
  writeFileSync(dest, png);
}
console.log(`wrote ${dest} (${OUT}x${OUT}, ${png.length} bytes)`);
