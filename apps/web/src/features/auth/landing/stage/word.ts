import { STRIDE } from "./models";
import { LETTERS } from "./word-outline";

type V3 = [number, number, number];

/** Half the width of the word in font units: in the model it runs from x = -1 to 1 */
const HALF = 531;
const DEPTH = 0.17;
const GAP = 0.0062;
const EDGE = 0.0055;
const FACE: V3 = [0.8, 0.84, 0.9];
const SIDE: V3 = [0.3, 0.34, 0.42];
const LIT: V3 = [0.05, 0.75, 0.82];

/** The rack unit each letter turns into, a touch smaller so the finished server covers it */
const UNIT = { width: 1.44, height: 0.32, depth: 1.14, y: (u: number) => 0.8 - u * 0.4 };

/**
 * "ServX" in five letters of thin metal slabs. Every point also carries its place in the server its letter
 * becomes: the slabs of one letter end up stacked as the sheets of one rack unit.
 */
export function buildWord() {
  const data: number[] = [];
  const bytes: number[] = [];
  const goal: number[] = [];

  LETTERS.forEach(({ top, step, slabs }, letter) => {
    slabs.forEach((bands, i) => {
      const spans = bands.flat();
      const left = (Math.min(...spans.flatMap((s) => [s[0], s[2]])) - HALF) / HALF;
      const right = (Math.max(...spans.flatMap((s) => [s[1], s[3]])) - HALF) / HALF;
      const high = (top - 100 - i * step) / HALF - GAP / 2;
      const tall = step / HALF - GAP;
      const centre: V3 = [(left + right) / 2, high - tall / 2, 0];
      const sheet = UNIT.y(letter) + (0.5 - (i + 0.5) / slabs.length) * UNIT.height;
      const order = i / (slabs.length - 1);

      const quad = (corners: V3[], n: V3, color: V3, light = 0) => {
        const l = Math.hypot(...n);
        [0, 1, 2, 0, 2, 3].forEach((k) => {
          const p = corners[k];
          data.push(...p, n[0] / l, n[1] / l, n[2] / l, ...centre, order);
          bytes.push(...color.map((c) => Math.round(c * 255)), 0, letter, Math.round(light * 255), light ? 0 : 225, 0);
          goal.push(
            ((p[0] - left) / (right - left) - 0.5) * UNIT.width,
            sheet + ((p[1] - centre[1]) / tall) * (UNIT.height / slabs.length) * 0.8,
            (p[2] / DEPTH) * UNIT.depth,
            sheet,
          );
        });
      };

      bands.forEach((band, b) => {
        const [y0, y1] = [high - (b / bands.length) * tall, high - ((b + 1) / bands.length) * tall];
        const [first, last] = [b === 0, b === bands.length - 1];
        band.forEach((s) => {
          const [l0, r0, l1, r1] = s.map((v) => (v - HALF) / HALF);
          const [back, front, lip] = [-DEPTH / 2, DEPTH / 2, DEPTH / 2 - EDGE];
          const [f0, f1] = [first ? y0 - EDGE : y0, last ? y1 + EDGE : y1];
          // Face, then the bevels that catch the light, then the sides
          quad([[l0 + EDGE, f0, front], [l1 + EDGE, f1, front], [r1 - EDGE, f1, front], [r0 - EDGE, f0, front]], [0, 0, 1], FACE);
          quad([[l0, y0, lip], [l1, y1, lip], [l1 + EDGE, f1, front], [l0 + EDGE, f0, front]], [-1, 0, 1], FACE);
          quad([[r0 - EDGE, f0, front], [r1 - EDGE, f1, front], [r1, y1, lip], [r0, y0, lip]], [1, 0, 1], FACE);
          if (first) quad([[l0, y0, lip], [l0 + EDGE, f0, front], [r0 - EDGE, f0, front], [r0, y0, lip]], [0, 1, 1], FACE);
          if (last) quad([[l1 + EDGE, f1, front], [l1, y1, lip], [r1, y1, lip], [r1 - EDGE, f1, front]], [0, -1, 1], FACE);
          quad([[l0, y0, back], [l1, y1, back], [l1, y1, lip], [l0, y0, lip]], [y1 - y0, l0 - l1, 0], SIDE);
          quad([[r0, y0, lip], [r1, y1, lip], [r1, y1, back], [r0, y0, back]], [y0 - y1, r1 - r0, 0], SIDE);
          quad([[r0, y0, back], [r1, y1, back], [l1, y1, back], [l0, y0, back]], [0, 0, -1], SIDE);
          // Lit from inside: the glow shows in the gaps between slabs
          quad([[l0, y0, back], [l0, y0, lip], [r0, y0, lip], [r0, y0, back]], [0, 1, 0], LIT, 0.55);
          quad([[l1, y1, lip], [l1, y1, back], [r1, y1, back], [r1, y1, lip]], [0, -1, 0], LIT, 0.55);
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
