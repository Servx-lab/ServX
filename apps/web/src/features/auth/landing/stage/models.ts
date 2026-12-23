/**
 * The nine models, built from code on the visitor's machine: nothing to download, no 3D library.
 * Each is a list of solid pieces, so any of them can crack, shed a part or pull itself back together.
 */

export type SceneId =
  | "rack"
  | "automedic"
  | "database"
  | "hosting"
  | "globalops"
  | "vscode"
  | "github"
  | "attackpath"
  | "mark";

/** Bytes per vertex: position, normal, piece centre + random (floats), colour + fault, group/light/metal (bytes) */
export const STRIDE = 48;

type V3 = [number, number, number];

const GRAPHITE: V3 = [0.055, 0.075, 0.12];
const STEEL: V3 = [0.42, 0.46, 0.53];
const CHROME: V3 = [0.72, 0.75, 0.8];
const TEAL: V3 = [0.0, 0.58, 0.64];
const AMBER: V3 = [1.0, 0.45, 0.06];

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1));

function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Piece {
  centre: V3;
  color?: V3;
  /** 0..1: how far this piece belongs to the fault */
  hot?: number;
  group?: number;
  /** 0..1: glows in its own colour while its group is on */
  light?: number;
  metal?: number;
  /** Pieces with the same bond stay locked together when the model bursts */
  bond?: number;
}

class Mesh {
  private data: number[] = [];
  private bytes: number[] = [];
  private rnd = random(5);

  /** Everything drawn by `draw` moves as one solid */
  piece(p: Piece, draw: (tri: (a: V3, b: V3, c: V3, na?: V3, nb?: V3, nc?: V3, over?: Partial<Piece>) => void) => void) {
    const r = p.bond === undefined ? this.rnd() : (p.bond * 0.6180339 + 0.21) % 1;
    draw((a, b, c, na, nb, nc, over) => {
      const flat = na ?? norm(cross(sub(b, a), sub(c, a)));
      const o = { ...p, ...over };
      const color = o.color ?? GRAPHITE;
      [[a, na ?? flat], [b, nb ?? flat], [c, nc ?? flat]].forEach(([v, n]) => {
        this.data.push(...v, ...n, ...p.centre, r);
        this.bytes.push(
          ...color.map((k) => Math.round(Math.min(1, k) * 255)),
          Math.round((o.hot ?? 1) * 255),
          o.group ?? 0,
          Math.round((o.light ?? 0) * 255),
          Math.round((o.metal ?? 0.85) * 255),
          0,
        );
      });
    });
  }

  /** Box with rounded edges, which is what catches the light on a machined part */
  box(centre: V3, size: V3, r: number, p: Omit<Piece, "centre"> & { centre?: V3 } = {}) {
    r = Math.min(r, ...size.map((s) => s * 0.45));
    this.piece({ centre, ...p }, (tri) => {
      for (let axis = 0; axis < 3; axis++)
        for (const side of [-1, 1]) {
          const [u, w] = [(axis + 1) % 3, (axis + 2) % 3];
          const at = (i: number, j: number) => {
            const raw: V3 = [0, 0, 0];
            const line = (k: number, s: number) => [-s / 2, -s / 2 + r, s / 2 - r, s / 2][k];
            raw[axis] = (side * size[axis]) / 2;
            raw[u] = line(i, size[u]);
            raw[w] = line(j, size[w]);
            const inner = raw.map((v, k) => Math.max(-size[k] / 2 + r, Math.min(size[k] / 2 - r, v))) as V3;
            const n = norm(sub(raw, inner));
            return { v: add(centre, add(inner, mul(n, r))), n };
          };
          for (let i = 0; i < 3; i++)
            for (let j = 0; j < 3; j++) {
              const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
              if (side > 0) {
                tri(a.v, b.v, c.v, a.n, b.n, c.n);
                tri(a.v, c.v, d.v, a.n, c.n, d.n);
              } else {
                tri(a.v, c.v, b.v, a.n, c.n, b.n);
                tri(a.v, d.v, c.v, a.n, d.n, c.n);
              }
            }
        }
    });
  }

  /** Solid of revolution around y. Profile runs [radius, height]; repeated points make a hard edge. */
  lathe(centre: V3, profile: [number, number][], segments: number, p: Partial<Piece> = {}, axis: "y" | "z" = "y") {
    const place = (r: number, h: number, a: number): V3 =>
      axis === "y" ? [Math.cos(a) * r, h, Math.sin(a) * r] : [Math.cos(a) * r, -Math.sin(a) * r, h];
    this.piece({ centre, ...p }, (tri) => {
      for (let k = 0; k < profile.length - 1; k++) {
        const [r0, h0] = profile[k];
        const [r1, h1] = profile[k + 1];
        const l = Math.hypot(r1 - r0, h1 - h0);
        if (l < 1e-6) continue;
        const nr = (h1 - h0) / l;
        const nh = -(r1 - r0) / l;
        for (let i = 0; i < segments; i++) {
          const a0 = (i / segments) * Math.PI * 2;
          const a1 = ((i + 1) / segments) * Math.PI * 2;
          const n0 = norm(place(nr, nh, a0));
          const n1 = norm(place(nr, nh, a1));
          const [A, B, C, D] = [place(r0, h0, a0), place(r1, h1, a0), place(r1, h1, a1), place(r0, h0, a1)].map((v) => add(centre, v));
          tri(A, B, C, n0, n0, n1);
          tri(A, C, D, n0, n1, n1);
        }
      }
    });
  }

  sphere(centre: V3, r: number, p: Partial<Piece> = {}, segments = 28) {
    this.piece({ centre, ...p }, (tri) => {
      const rows = segments / 2;
      const at = (i: number, j: number): V3 => {
        const t = (j / rows) * Math.PI;
        const a = (i / segments) * Math.PI * 2;
        return [Math.sin(t) * Math.cos(a), Math.cos(t), Math.sin(t) * Math.sin(a)];
      };
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < segments; i++) {
          const [a, b, c, d] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
          const v = (n: V3) => add(centre, mul(n, r));
          tri(v(a), v(b), v(c), a, b, c);
          tri(v(a), v(c), v(d), a, c, d);
        }
    });
  }

  /** Round bar along a path */
  tube(path: V3[], r: number, p: Partial<Piece> = {}, sides = 16) {
    const mid = path[Math.floor(path.length / 2)];
    const rings = path.map((v, i) => {
      const t = norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]));
      const u = norm(cross(t, Math.abs(t[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1]));
      const w = cross(t, u);
      return Array.from({ length: sides + 1 }, (_, k) => {
        const a = (k / sides) * Math.PI * 2;
        const n = add(mul(u, Math.cos(a)), mul(w, Math.sin(a)));
        return { v: add(v, mul(n, r)), n };
      });
    });
    this.piece({ centre: mid, ...p }, (tri) => {
      for (let i = 0; i < rings.length - 1; i++)
        for (let k = 0; k < sides; k++) {
          const [a, b, c, d] = [rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]];
          tri(a.v, c.v, b.v, a.n, c.n, b.n);
          tri(a.v, d.v, c.v, a.n, d.n, c.n);
        }
      [0, rings.length - 1].forEach((i) => {
        for (let k = 0; k < sides; k++) {
          const [a, b] = [rings[i][k].v, rings[i][k + 1].v];
          if (i) tri(path[i], b, a);
          else tri(path[i], a, b);
        }
      });
    });
  }

  /** Teal sparks that stream into the core while it heals (group 7) */
  particles(count = 70) {
    const rnd = random(13);
    for (let i = 0; i < count; i++) {
      const s = 0.012 + rnd() * 0.02;
      const o: V3[] = [[s, 0, 0], [0, s, 0], [0, 0, s], [-s, 0, 0], [0, -s, 0], [0, 0, -s]];
      this.piece({ centre: [0, 0, 0], color: [0.2, 0.95, 1], group: 7, light: 1, metal: 0, hot: 0 }, (tri) => {
        [[0, 1, 2], [1, 3, 2], [3, 4, 2], [4, 0, 2], [1, 0, 5], [3, 1, 5], [4, 3, 5], [0, 4, 5]].forEach(([a, b, c]) => tri(o[a], o[b], o[c]));
      });
    }
  }

  pack() {
    const count = this.data.length / 10;
    const buffer = new ArrayBuffer(count * STRIDE);
    const f = new Float32Array(buffer);
    const u = new Uint8Array(buffer);
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 10; k++) f[i * 12 + k] = this.data[i * 10 + k];
      for (let k = 0; k < 8; k++) u[i * STRIDE + 40 + k] = this.bytes[i * 8 + k];
    }
    return { buffer, count };
  }
}

/* ------------------------------------------------------------- solids */

const PHI = (1 + Math.sqrt(5)) / 2;
const ICO: V3[] = (
  [[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]] as V3[]
).map(norm);
const ICO_FACES = [
  [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
  [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
];

/** The five-unit server rack in the hero. Units are groups 0-4, so each can lose power and slide out. */
function rack(m: Mesh) {
  const rnd = random(3);
  const W = 1.5;
  const D = 1.2;
  const front = D / 2;
  // Posts and plates of the cabinet belong to group 5, which never switches off
  for (const x of [-1, 1]) for (const z of [-1, 1]) m.box([x * (W / 2 + 0.06), 0, z * (D / 2 - 0.05)], [0.07, 2.04, 0.09], 0.014, { color: GRAPHITE, group: 5 });
  m.box([0, 1.03, 0], [W + 0.22, 0.05, D + 0.04], 0.02, { color: GRAPHITE, group: 5 });
  m.box([0, -1.03, 0], [W + 0.22, 0.05, D + 0.04], 0.02, { color: GRAPHITE, group: 5 });
  for (let u = 0; u < 5; u++) {
    const y = 0.8 - u * 0.4;
    const centre: V3 = [0, y, 0];
    const part = (c: V3, s: V3, r: number, p: Partial<Piece> = {}) => m.box(c, s, r, { group: u, centre, bond: u, ...p });
    part([0, y, 0], [W, 0.34, D], 0.018, { color: STEEL });
    part([0, y, front], [W - 0.04, 0.29, 0.03], 0.01, { color: GRAPHITE });
    for (const x of [-1, 1]) part([x * (W / 2 - 0.05), y, front + 0.045], [0.03, 0.2, 0.05], 0.012, { color: CHROME });
    if (u % 2 === 0) {
      // Drive bays
      for (let i = 0; i < 8; i++) {
        const x = -0.55 + i * 0.128;
        part([x, y - 0.012, front + 0.018], [0.112, 0.225, 0.03], 0.008, { color: STEEL });
        part([x, y - 0.075, front + 0.036], [0.07, 0.018, 0.012], 0.004, { color: CHROME });
        part([x - 0.03, y + 0.075, front + 0.036], [0.018, 0.018, 0.01], 0.004, { color: rnd() < 0.16 ? AMBER : TEAL, light: 1, metal: 0 });
      }
    } else {
      // Vent slots and a status bar
      for (let i = 0; i < 15; i++) part([-0.6 + i * 0.066, y, front + 0.018], [0.03, 0.2, 0.02], 0.006, { color: i % 5 === 4 ? CHROME : STEEL });
      part([0.51, y - 0.05, front + 0.022], [0.16, 0.035, 0.016], 0.006, { color: TEAL, light: 0.9, metal: 0 });
    }
    for (let i = 0; i < 3; i++) part([0.535 + (i - 1) * 0.05, y + 0.05, front + 0.022], [0.024, 0.024, 0.016], 0.008, { color: i === 1 && u === 1 ? AMBER : TEAL, light: 1, metal: 0 });
    part([0, y + 0.172, 0], [W - 0.2, 0.012, D - 0.3], 0.004, { color: GRAPHITE });
  }
}

/** The Auto-Medic node: the faceted solid from the original showcase, cut into its twenty shards */
function automedic(m: Mesh) {
  const R = 0.98;
  ICO_FACES.forEach(([a, b, c]) => {
    const [A, B, C] = [ICO[a], ICO[b], ICO[c]].map((v) => mul(v, R));
    const centre = mul(add(add(A, B), C), 0.28);
    const inset = (v: V3) => add(centre, mul(sub(v, centre), 0.992));
    const [p, q, r] = [A, B, C].map(inset);
    const o: V3 = mul(centre, 0.12);
    m.piece({ centre, color: [0.2, 0.235, 0.31], metal: 0.9 }, (tri) => {
      tri(p, q, r);
      tri(p, o, q);
      tri(q, o, r);
      tri(r, o, p);
    });
  });
  // The light inside, seen only through the cracks
  m.sphere([0, 0, 0], 0.4, { color: [0.3, 0.02, 0.02], light: 0.35, metal: 0, hot: 1 }, 20);
  m.particles();
}

/** Four disk platters on a spindle; each is a group that lights and spins up when its database connects */
function database(m: Mesh) {
  const S = 72;
  for (let d = 0; d < 4; d++) {
    const y = 0.72 - d * 0.48;
    const c: V3 = [0, y, 0];
    const R = 0.92;
    m.lathe(c, [[0.17, 0.15], [R - 0.03, 0.15], [R, 0.12], [R, 0.075]], S, { color: CHROME, group: d, bond: d, metal: 1 });
    m.lathe(c, [[R - 0.025, 0.075], [R - 0.025, 0.035]], S, { color: TEAL, group: d, bond: d, light: 0.18, metal: 0.2 });
    m.lathe(c, [[R, 0.035], [R, -0.12], [R - 0.03, -0.15], [0.17, -0.15]], S, { color: STEEL, group: d, bond: d });
    // Grooves on the platter face, and lamps around the rim
    [0.36, 0.52, 0.7].forEach((r, k) => m.lathe(c, [[r, 0.1505], [r + 0.012, 0.156], [r + 0.024, 0.1505]], S, { color: k === 1 ? TEAL : GRAPHITE, group: d, bond: d, light: k === 1 ? 0.25 : 0 }));
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      m.sphere([Math.cos(a) * R, y - 0.045, Math.sin(a) * R], 0.02, { color: i % 6 === 0 ? TEAL : CHROME, light: i % 6 === 0 ? 1 : 0, group: d, bond: d, centre: c }, 10);
    }
  }
  m.lathe([0, 0, 0], [[0, 1.0], [0.08, 1.0], [0.11, 0.97], [0.11, -0.97], [0.08, -1.0], [0, -1.0]], 32, { color: GRAPHITE, group: 5 });
  m.particles(50);
}

type Face = { pts: V3[]; cut: boolean };

/** Cuts a convex solid with a plane, closing both halves */
function slice(solid: Face[], n: V3, d: number): [Face[], Face[]] {
  const halves: [Face[], Face[]] = [[], []];
  const rim: V3[] = [];
  solid.forEach(({ pts, cut }) => {
    const sides: [V3[], V3[]] = [[], []];
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      const [dp, dq] = [dot(p, n) - d, dot(q, n) - d];
      sides[dp >= 0 ? 0 : 1].push(p);
      if (dp >= 0 !== dq >= 0) {
        const x = add(p, mul(sub(q, p), dp / (dp - dq)));
        sides[0].push(x);
        sides[1].push(x);
        rim.push(x);
      }
    });
    sides.forEach((s, k) => s.length > 2 && halves[k].push({ pts: s, cut }));
  });
  if (rim.length > 2) {
    const mid = mul(rim.reduce(add, [0, 0, 0] as V3), 1 / rim.length);
    const u = norm(sub(rim[0], mid));
    const w = cross(n, u);
    const ring = [...rim].sort((a, b) => Math.atan2(dot(sub(a, mid), w), dot(sub(a, mid), u)) - Math.atan2(dot(sub(b, mid), w), dot(sub(b, mid), u)));
    halves[0].push({ pts: [...ring].reverse(), cut: true });
    halves[1].push({ pts: ring, cut: true });
  }
  return halves;
}

/** Hosting: a cube fractured into irregular shards, teal where it is broken open */
function hosting(m: Mesh) {
  const h = 0.72;
  const q = (a: V3, b: V3, c: V3, d: V3): Face => ({ pts: [a, b, c, d], cut: false });
  const cube: Face[] = [
    q([-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h]), q([h, -h, -h], [-h, -h, -h], [-h, h, -h], [h, h, -h]),
    q([h, -h, h], [h, -h, -h], [h, h, -h], [h, h, h]), q([-h, -h, -h], [-h, -h, h], [-h, h, h], [-h, h, -h]),
    q([-h, h, h], [h, h, h], [h, h, -h], [-h, h, -h]), q([-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h]),
  ];
  const rnd = random(42);
  const centreOf = (s: Face[]) => {
    const all = s.flatMap((f) => f.pts);
    return mul(all.reduce(add, [0, 0, 0] as V3), 1 / all.length);
  };
  const spread = (s: Face[]) => {
    const c = centreOf(s);
    return Math.max(...s.flatMap((f) => f.pts).map((p) => Math.hypot(...sub(p, c))));
  };
  const shards = [cube];
  while (shards.length < 64) {
    shards.sort((a, b) => spread(b) - spread(a));
    const big = shards.shift()!;
    const c = centreOf(big);
    const n = norm([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]);
    shards.push(...slice(big, n, dot(c, n) + (rnd() - 0.5) * 0.12).filter((s) => s.length > 3));
  }
  shards.forEach((s) => {
    const centre = centreOf(s);
    const inset = (p: V3) => add(centre, mul(sub(p, centre), 0.985));
    m.piece({ centre, color: [0.2, 0.235, 0.31], metal: 0.92 }, (tri) => {
      s.forEach(({ pts, cut }) => {
        for (let i = 1; i < pts.length - 1; i++)
          tri(inset(pts[0]), inset(pts[i]), inset(pts[i + 1]), undefined, undefined, undefined, cut ? { color: [0.01, 0.34, 0.4], light: 0.16, metal: 0.75 } : undefined);
      });
    });
  });
  m.particles(60);
}

/** Rough continents as ellipses: lat, lon, lat radius, lon radius, in degrees */
const LAND = [
  [62, -105, 17, 38], [42, -100, 13, 24], [22, -101, 9, 9], [72, -40, 11, 17],
  [-6, -60, 14, 18], [-28, -65, 20, 10], [12, 5, 14, 23], [12, 38, 9, 11], [-12, 26, 21, 13],
  [50, 14, 12, 19], [63, 20, 8, 13], [58, 78, 17, 52], [62, 135, 12, 40], [36, 100, 14, 24],
  [22, 79, 12, 9], [27, 46, 11, 11], [13, 104, 10, 7], [-1, 114, 6, 16], [-25, 134, 11, 19], [37, 138, 6, 4],
];
const HUBS = [[39, -77], [37, -121], [51, 4], [19, 74], [2, 103], [-33, 150], [-23, -47], [36, 138]];

/** Global operations: a planet in 1,280 armour plates. A lockdown lifts them off a red core. */
function globalops(m: Mesh) {
  const R = 0.93;
  let tris: [V3, V3, V3][] = ICO_FACES.map(([a, b, c]) => [ICO[a], ICO[b], ICO[c]]);
  for (let k = 0; k < 3; k++)
    tris = tris.flatMap(([a, b, c]) => {
      const [ab, bc, ca] = [norm(add(a, b)), norm(add(b, c)), norm(add(c, a))];
      return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]] as [V3, V3, V3][];
    });
  const rad = Math.PI / 180;
  tris.forEach(([a, b, c]) => {
    const dir = norm(add(add(a, b), c));
    const lat = Math.asin(dir[1]) / rad;
    const lon = Math.atan2(-dir[2], dir[0]) / rad;
    const span = (o: number) => Math.abs(((lon - o + 540) % 360) - 180);
    const land = LAND.some(([la, lo, rl, rn]) => ((lat - la) / rl) ** 2 + (span(lo) / rn) ** 2 < 1);
    const hub = HUBS.some(([la, lo]) => Math.hypot(lat - la, span(lo) * Math.cos(lat * rad)) < 4);
    const top = R + (hub ? 0.075 : land ? 0.04 : 0);
    const mid = mul(dir, 1);
    const ring = [a, b, c].map((v) => norm(add(mul(v, 0.93), mul(mid, 0.07))));
    const up = ring.map((v) => mul(v, top));
    const low = ring.map((v) => mul(v, 0.8));
    m.piece(
      { centre: mul(dir, R), color: hub ? TEAL : land ? CHROME : GRAPHITE, light: hub ? 0.9 : 0, metal: hub ? 0.2 : 0.92, hot: hub ? 1 : land ? 0.95 : 0.55 },
      (tri) => {
        tri(up[0], up[1], up[2]);
        for (let i = 0; i < 3; i++) {
          const j = (i + 1) % 3;
          tri(up[i], low[i], low[j]);
          tri(up[i], low[j], up[j]);
        }
      },
    );
  });
  m.sphere([0, 0, 0], 0.72, { color: [0.4, 0.02, 0.02], light: 0.6, metal: 0, hot: 1, group: 1 }, 32);
}

/** CLI sync: a padlock. The shackle is group 1: open while the repository is unsecured, shut once it is linked. */
function padlock(m: Mesh) {
  const path: V3[] = [];
  const r = 0.42;
  for (let i = 0; i <= 6; i++) path.push([-r, 0.02 + (i / 6) * 0.44, 0]);
  for (let i = 1; i < 26; i++) {
    const a = Math.PI - (i / 26) * Math.PI;
    path.push([Math.cos(a) * r, 0.46 + Math.sin(a) * r, 0]);
  }
  for (let i = 6; i >= 0; i--) path.push([r, 0.16 + (i / 6) * 0.3, 0]);
  m.tube(path, 0.105, { color: CHROME, group: 1, metal: 1, centre: [0, 0.5, 0] }, 24);
  const body = { bond: 1, centre: [0, -0.4, 0] as V3 };
  m.box([0, -0.4, 0], [1.36, 1.02, 0.52], 0.09, { ...body, color: STEEL, metal: 0.95 });
  for (const x of [-r, r]) m.lathe([x, 0.105, 0], [[0.125, 0], [0.15, 0.012], [0.15, 0.035], [0.12, 0.045]], 32, { ...body, color: GRAPHITE });
  // Face plate, keyway and the status lamp
  m.box([0, -0.4, 0.262], [1.12, 0.78, 0.03], 0.014, { ...body, color: GRAPHITE });
  m.lathe([0, -0.35, 0.285], [[0, 0.03], [0.17, 0.03], [0.19, 0.012], [0.19, -0.02]], 40, { ...body, color: CHROME }, "z");
  m.lathe([0, -0.33, 0.318], [[0, 0.004], [0.052, 0.004], [0.052, -0.004]], 24, { ...body, color: [0, 0, 0.01], metal: 0 }, "z");
  m.box([0, -0.42, 0.318], [0.045, 0.14, 0.008], 0.003, { ...body, color: [0, 0, 0.01], metal: 0 });
  m.box([0, -0.67, 0.285], [0.5, 0.04, 0.02], 0.008, { ...body, color: TEAL, light: 1, metal: 0, group: 2 });
  for (const x of [-1, 1]) for (const y of [-0.71, -0.09]) m.lathe([x * 0.5, y, 0.28], [[0, 0.014], [0.026, 0.014], [0.034, 0.004], [0.034, -0.01]], 18, { ...body, color: CHROME }, "z");
  m.particles(50);
}

/** GitHub: a branch graph in solid metal. Main is group 0, two branches follow, and group 3 is the contributor who loses access. */
function branches(m: Mesh) {
  const curve = (a: V3, b: V3): V3[] =>
    Array.from({ length: 22 }, (_, i) => {
      const t = i / 21;
      const k = t * t * (3 - 2 * t);
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * k];
    });
  const bar = (a: V3, b: V3, group: number, color = STEEL) => m.tube(curve(a, b), 0.05, { color, group, metal: 0.95, hot: group === 3 ? 1 : 0 });
  const node = (p: V3, group: number, r = 0.15) => {
    const bond = p[1] * 7 + group;
    m.sphere(p, r, { color: CHROME, group, bond, metal: 1, hot: group === 3 ? 1 : 0 }, 36);
    m.lathe(p, [[r + 0.012, -0.03], [r + 0.045, -0.02], [r + 0.045, 0.02], [r + 0.012, 0.03]], 44, { color: TEAL, light: 0.8, metal: 0.2, group, bond, hot: group === 3 ? 1 : 0 });
  };
  const main = [-0.88, -0.3, 0.28, 0.86].map((y) => [-0.34, y, 0] as V3);
  bar(main[0], main[3], 0);
  main.forEach((p, i) => node(p, 0, i === 3 ? 0.18 : 0.15));
  const b1: V3[] = [[0.2, -0.28, 0.24], [0.2, 0.24, 0.24]];
  bar(main[0], b1[0], 1);
  bar(b1[0], b1[1], 1);
  bar(b1[1], main[3], 1);
  b1.forEach((p) => node(p, 1, 0.13));
  const b2: V3[] = [[0.72, 0.1, -0.12], [0.72, 0.62, -0.12]];
  bar(b1[0], b2[0], 2);
  node(b2[0], 2, 0.13);
  bar(b2[0], b2[1], 3);
  node(b2[1], 3, 0.15);
}

/** Attack paths: a Rubik's cube. Layers are groups 0-2; the red stickers trace the route in. */
function puzzle(m: Mesh) {
  const cell = 0.5;
  const route = new Set(["2,2,2", "1,2,2", "1,1,2", "0,1,2", "0,0,2", "2,1,2", "0,0,1"]);
  const faces: V3[] = [[0.5, 0.54, 0.61], CHROME, TEAL];
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++)
      for (let k = 0; k < 3; k++) {
        const c: V3 = [(i - 1) * cell, (j - 1) * cell, (k - 1) * cell];
        const hot = route.has(`${i},${j},${k}`) ? 1 : 0;
        const bond = i * 9 + j * 3 + k;
        m.box(c, [cell * 0.985, cell * 0.985, cell * 0.985], 0.055, { color: GRAPHITE, group: j, bond, hot: hot * 0.35, metal: 0.6 });
        [i, j, k].forEach((idx, axis) => {
          if (idx === 1) return;
          const side = idx === 2 ? 1 : -1;
          const p: V3 = [...c];
          const s: V3 = [0.385, 0.385, 0.385];
          p[axis] += side * cell * 0.49;
          s[axis] = 0.03;
          m.box(p, s, 0.014, { color: faces[axis], group: j, bond, hot, centre: c, metal: 0.92 });
        });
      }
}

/** The ServX mark as a machined ribbon, following the strokes of public/Servx.webp */
function mark(m: Mesh) {
  const path: [number, number][] = [];
  const line = (x: number, y: number) => path.push([x, y]);
  const arc = (cx: number, cy: number, r: number, from: number, to: number) => {
    for (let i = 0; i <= 14; i++) {
      const a = ((from + ((to - from) * i) / 14) * Math.PI) / 180;
      line(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
  };
  // Logo pixels, y down
  line(78, 260);
  arc(134, 229, 31, 90, 0);
  arc(134, 229, 31, 0, -90);
  arc(120, 168, 30, 90, 180);
  arc(120, 168, 30, 180, 270);
  arc(172, 160, 22, -90, -20);
  line(217, 218);
  arc(232, 212, 18, 160, 20);
  line(268, 158);
  arc(283, 158, 20, 200, 360);
  line(303, 274);
  const half = 14.5;
  const pts = path.filter((p, i) => !i || Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) > 0.5);
  const to = (x: number, y: number, z: number): V3 => [(x - 196) / 122, (199 - y) / 122, z];
  const depth = 0.15;
  const edge = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
    return [
      [p[0] + n[0] * half, p[1] + n[1] * half],
      [p[0] - n[0] * half, p[1] - n[1] * half],
    ];
  });
  // Short segments, so the mark can assemble itself from pieces
  for (let i = 0; i < edge.length - 1; i += 1) {
    const [[l0, r0], [l1, r1]] = [edge[i], edge[i + 1]];
    const centre = to((l0[0] + r1[0]) / 2, (l0[1] + r1[1]) / 2, 0);
    const F = [l0, r0, r1, l1].map(([x, y]) => to(x, y, depth));
    const B = [l0, r0, r1, l1].map(([x, y]) => to(x, y, -depth));
    m.piece({ centre, color: CHROME, metal: 0.25, hot: 0 }, (tri) => {
      const quad = (a: V3, b: V3, c: V3, d: V3, over?: Partial<Piece>) => {
        tri(a, b, c, undefined, undefined, undefined, over);
        tri(a, c, d, undefined, undefined, undefined, over);
      };
      quad(F[0], F[1], F[2], F[3]);
      quad(B[3], B[2], B[1], B[0]);
      quad(F[1], B[1], B[2], F[2], { color: TEAL, metal: 0.7, light: 0.12 });
      quad(F[3], B[3], B[0], F[0], { color: TEAL, metal: 0.7, light: 0.12 });
      if (i === 0) quad(F[0], B[0], B[1], F[1]);
      if (i === edge.length - 2) quad(F[2], B[2], B[3], F[3]);
    });
  }
  m.particles(40);
}

const BUILD: Record<SceneId, (m: Mesh) => void> = {
  rack,
  automedic,
  database,
  hosting,
  globalops,
  vscode: padlock,
  github: branches,
  attackpath: puzzle,
  mark,
};

export function buildModel(id: SceneId) {
  const mesh = new Mesh();
  BUILD[id](mesh);
  return mesh.pack();
}
