import { STRIDE } from "./models";
import { LETTERS } from "./word-outline";

type V3 = [number, number, number];

/** Half the width of the word in font units: in the model it runs from x = -1 to 1 */
const HALF = 531;
const DEPTH = 0.17;
const EDGE = 0.0055;
const SEAM = 0.0006;
/** About how wide a piece is, in font units */
const CHUNK = 30;
/** How brightly the breaks glow */
const LIT = 0.32;
const FACE: V3 = [0.8, 0.84, 0.9];
const SIDE: V3 = [0.3, 0.34, 0.42];

/** The rack unit each letter turns into, a touch smaller so the finished server covers it */
const UNIT = { width: 1.44, height: 0.32, depth: 1.14, y: (u: number) => 0.8 - u * 0.4 };

/** Steady noise, so the letters break the same way every time */
const noise = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * "ServX" in five solid letters, each held twice: whole, and broken into pieces that take its place the
 * moment it cracks. Only the outline has a bevel. Every point also carries its place in the server its letter becomes: the
 * pieces of one letter end up as the sheets of one rack unit.
 */
export function buildWord() {
  const data: number[] = [];
  const bytes: number[] = [];
  const goal: number[] = [];

  LETTERS.forEach(({ top, step, slabs }, letter) => {
    slabs.forEach((bands, i) => {
      const spans = bands.flat();
      const [first, last] = [Math.min(...spans.flatMap((s) => [s[0], s[2]])), Math.max(...spans.flatMap((s) => [s[1], s[3]]))];
      const [left, right] = [(first - HALF) / HALF, (last - HALF) / HALF];
      const high = (top - 100 - i * step) / HALF;
      const tall = step / HALF;
      const sheet = UNIT.y(letter) + (0.5 - (i + 0.5) / slabs.length) * UNIT.height;
      const broken = Math.max(1, Math.round((last - first) / CHUNK));
      const seed = letter * 97 + i * 13;

      // Where one piece ends and the next begins: a crooked line down through the bands
      const cut = (c: number, level: number, cells: number) => {
        if (c === 0) return -1e4;
        if (c === cells) return 1e4;
        const at = first + ((last - first) * (c + (noise(seed + c) - 0.5) * 0.5)) / cells;
        return at + (noise(seed + c * 7 + level * 31) - 0.5) * 9;
      };

      const pieces = [{ cell: 0, cells: 1, whole: true }, ...Array.from({ length: broken }, (_, cell) => ({ cell, cells: broken, whole: false }))];
      pieces.forEach(({ cell, cells, whole }) => {
        const parts = bands.flatMap((band, b) => {
          const [a0, a1, z0, z1] = [cut(cell, b, cells), cut(cell, b + 1, cells), cut(cell + 1, b, cells), cut(cell + 1, b + 1, cells)];
          return band.flatMap(([l0, r0, l1, r1]) => {
            const clip = (v: number, a: number, z: number) => Math.min(z, Math.max(a, v));
            const s = [clip(l0, a0, z0), clip(r0, a0, z0), clip(l1, a1, z1), clip(r1, a1, z1)];
            if (s[1] - s[0] + s[3] - s[2] < 0.05) return [];
            // Only the outline is bevelled: a cut stays invisible until the letter breaks
            return [{ b, s: s.map((v) => (v - HALF) / HALF), openLeft: l0 >= a0 || l1 >= a1, openRight: r0 <= z0 || r1 <= z1 }];
          });
        });
        if (!parts.length) return;
        const xs = parts.flatMap(({ s }) => s);
        const middle = (Math.min(...xs) + Math.max(...xs)) / 2;
        const place = (x: number) => ((x - left) / (right - left) - 0.5) * UNIT.width;
        const centre: V3 = [middle, high - tall / 2, place(middle)];
        // 2 marks the whole letter, for the shader to swap
        const chance = whole ? 2 : noise(seed * 3 + cell * 17 + 5);

        const quad = (corners: V3[], n: V3, color: V3, light = 0) => {
          const l = Math.hypot(...n) || 1;
          [0, 1, 2, 0, 2, 3].forEach((k) => {
            const p = corners[k];
            data.push(...p, n[0] / l, n[1] / l, n[2] / l, ...centre, chance);
            bytes.push(...color.map((c) => Math.round(c * 255)), 0, letter, Math.round(light * 255), light ? 0 : 150, 0);
            goal.push(place(p[0]), sheet + ((p[1] - centre[1]) / tall) * (UNIT.height / slabs.length) * 0.8, (p[2] / DEPTH) * UNIT.depth, sheet);
          });
        };

        parts.forEach(({ b, s: [l0, r0, l1, r1], openLeft, openRight }) => {
          // Neighbours overlap by a hair, so no seam shows
          const [y0, y1] = [high - (b / bands.length) * tall + SEAM, high - ((b + 1) / bands.length) * tall - SEAM];
          const [back, front] = [-DEPTH / 2, DEPTH / 2];
          const [el, er] = [openLeft ? EDGE : -SEAM, openRight ? EDGE : -SEAM];
          const [zl, zr] = [openLeft ? front - EDGE : front, openRight ? front - EDGE : front];
          quad([[l0 + el, y0, front], [l1 + el, y1, front], [r1 - er, y1, front], [r0 - er, y0, front]], [0, 0, 1], FACE);
          if (openLeft) quad([[l0, y0, zl], [l1, y1, zl], [l1 + el, y1, front], [l0 + el, y0, front]], [-1, 0, 1], FACE);
          if (openRight) quad([[r0 - er, y0, front], [r1 - er, y1, front], [r1, y1, zr], [r0, y0, zr]], [1, 0, 1], FACE);
          quad([[r0, y0, back], [r1, y1, back], [l1, y1, back], [l0, y0, back]], [0, 0, -1], SIDE);
          // Broken faces are marked as lit: they glow while the letter comes apart
          const lit = (open: boolean) => (open ? 0 : LIT);
          quad([[l0, y0, back], [l1, y1, back], [l1, y1, zl], [l0, y0, zl]], [y1 - y0, l0 - l1, 0], SIDE, lit(openLeft));
          quad([[r0, y0, zr], [r1, y1, zr], [r1, y1, back], [r0, y0, back]], [y0 - y1, r1 - r0, 0], SIDE, lit(openRight));
          quad([[l0, y0, back], [l0, y0, zl], [r0, y0, zr], [r0, y0, back]], [0, 1, 0], SIDE, LIT);
          quad([[l1, y1, zl], [l1, y1, back], [r1, y1, back], [r1, y1, zr]], [0, -1, 0], SIDE, LIT);
        });
      });
    });
  });

  const count = data.length / 10;
  const buffer = new ArrayBuffer(count * STRIDE);
  const f = new Float32Array(buffer);
  const u = new Uint8Array(buffer);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 10; k++) f[i * 12 + k] = data[i * 10 + k];
    for (let k = 0; k < 8; k++) u[i * STRIDE + 40 + k] = bytes[i * 8 + k];
  }
  return { buffer, goal: new Float32Array(goal), count };
}
