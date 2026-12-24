import { buildModel, STRIDE, type SceneId } from "./models";
import type { Built } from "./models.worker";
import { buildWord } from "./word";
import { isMoving } from "../quiet";
import { DEPTH_FS, DEPTH_VS, FLOOR_FS, FLOOR_VS, MODEL_FS, MODEL_VS } from "./shaders";

type V3 = [number, number, number];
type Mat = Float32Array;

/** What a section can ask of its model. Everything eases towards the value it is given. */
export interface SceneTarget {
  /** 0..1 failing: red, pieces pushed out of place */
  heat: number;
  /** 0..1 burst apart */
  shatter: number;
  /** 0..1 the healing front, bottom to top */
  heal: number;
  /** 0..1 skin buckling */
  distort: number;
  /** 0..1 whole model trembling */
  shake: number;
  /** Turn speed, 1 is the idle drift */
  spin: number;
  /** 0..1 repair particles */
  particles: number;
}

export interface GroupTarget {
  on: number;
  glow: number;
  twist: number;
  slide: number;
}

interface SceneConfig {
  yaw: number;
  pitch: number;
  size: number;
  /** Idle turn in radians a second; `sway` scenes rock around their best angle instead */
  turn: number;
  sway?: number;
  slide?: V3;
  /** What `twist` turns about. The model's own middle unless it has a hinge */
  pivot?: V3;
  /** How it arrives and leaves: offset in model sizes, share of its size it keeps, turns about y and z, and how far it bursts */
  enter?: { x?: number; y?: number; size?: number; spin?: number; roll?: number; burst?: number };
  /** This group keeps sweeping round */
  sweep?: number;
  facet?: boolean;
  /** Lit groups keep turning */
  spinLit?: boolean;
}

const SCENES: Record<SceneId, SceneConfig> = {
  rack: { yaw: -0.58, pitch: 0.2, size: 0.8, turn: 0, sway: 0.1, slide: [0, 0, 1] },
  automedic: { yaw: 0.3, pitch: 0.1, size: 0.72, turn: 0.2, facet: true },
  database: { yaw: 0.2, pitch: 0.42, size: 0.8, turn: 0.12, spinLit: true, enter: { y: 1.7, spin: 5, burst: 0 } },
  hosting: { yaw: 0.62, pitch: 0.46, size: 0.8, turn: 0.16, enter: { spin: 2.4, burst: 1.5 } },
  vscode: { yaw: -0.42, pitch: 0.14, size: 0.84, turn: 0, sway: 0.3, enter: { y: 1.9, roll: 0.9, burst: 0 } },
  github: { yaw: -0.36, pitch: 0.08, size: 1.12, turn: 0, sway: 0.34, enter: { x: -1.4, spin: -3, burst: 0.2 } },
  attackpath: { yaw: 0.66, pitch: 0.48, size: 0.74, turn: 0.1, enter: { size: 0.3, spin: 4.2, roll: 1.6, burst: 0.5 } },
  radar: { yaw: -0.5, pitch: 0.16, size: 0.84, turn: 0, sway: 0.12, sweep: 1, enter: { y: -1.2, spin: -2.6, burst: 0.25 } },
  vault: { yaw: -0.42, pitch: 0.1, size: 0.82, turn: 0, sway: 0.12, slide: [1, 0, 0], pivot: [-0.98, 0, 0.12], enter: { x: 2.4, roll: -2.4, burst: 0 } },
  rocket: { yaw: 0.42, pitch: 0.12, size: 0.82, turn: 0, sway: 0.14, enter: { y: -2.2, spin: 1.2, burst: 0 } },
  mark: { yaw: -0.3, pitch: 0.08, size: 0.9, turn: 0, sway: 0.3 },
};

const REST: SceneTarget = { heat: 0, shatter: 0, heal: 0, distort: 0, shake: 0, spin: 1, particles: 0 };
const PARTICLES = 7;

/** The opening, in seconds: solid letters rise one by one, a light crosses them, then they crumble into the rack */
const OPENING = { letter: 0.13, light: 0.34, sweep: 0.75, fly: 1.35, land: 0.74, reveal: 2, end: 2.9 };
/** The most pixels drawn in a frame, so large and sharp screens do not cost more than a laptop */
const PIXELS = 3_000_000;
/** Where the bar of light waits when there is none */
const NO_SWEEP = 99;

interface Opening {
  t: number;
  rate: number;
  begun: boolean;
  onStart: () => void;
  /** Called once, when the page's words can come in */
  onReveal: (() => void) | null;
}

class Scene {
  target = { ...REST };
  now = { ...REST };
  groupTarget: GroupTarget[] = Array.from({ length: 8 }, (_, i) => ({ on: i === PARTICLES ? 0 : 1, glow: 0, twist: 0, slide: 0 }));
  groups = new Float32Array(32).map((_, i) => (i % 4 === 0 && i < PARTICLES * 4 ? 1 : 0));
  spun = new Float32Array(8);
  show = new Float32Array(8).fill(1);
  /** Stands on the other side of its words from how it was written, so it faces the other way */
  mirrored = false;
  angle = 0;
  /** Pieces fly in the first time the model is seen, and whenever it scrolls away */
  apart = 1;
  slot: HTMLElement | null = null;
  vao: WebGLVertexArrayObject | null = null;
  count = 0;
  model: Mat = new Float32Array(16);
  visible = false;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function multiply(a: Mat, b: Mat): Mat {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}

const EYE_FOV = (26 * Math.PI) / 180;
/** The camera sits where the plane z = 0 is exactly two units tall: one unit is half the window */
const EYE_Z = 1 / Math.tan(EYE_FOV / 2);
const KEY: V3 = (() => {
  const v = [-0.42, 0.82, 0.6];
  const l = Math.hypot(...v);
  return v.map((x) => x / l) as V3;
})();

export class StageEngine {
  private scenes = new Map<SceneId, Scene>();
  private listeners = new Set<() => void>();
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGL2RenderingContext | null = null;
  private programs: Record<string, { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }> = {};
  private quad: WebGLVertexArrayObject | null = null;
  private shadowTex: WebGLTexture | null = null;
  private shadowFbo: WebGLFramebuffer | null = null;
  private shadowSize = 1024;
  private raf = 0;
  private last = 0;
  private time = 0;
  private night = 1;
  private nightTarget = 1;
  private alarm = 0;
  private pointer = { x: 0, y: 0, tx: 0, ty: 0 };
  private quality = 1;
  private slowFrames = 0;
  private wakeUntil = 0;
  private painted = false;
  private worker: Worker | null = null;
  /** Models the worker is asked for, and those it has finished but the graphics card does not have yet */
  private asked = new Set<SceneId>();
  private built = new Map<SceneId, Built>();
  private viewProj: Mat = new Float32Array(16);
  private cleanup: (() => void)[] = [];
  private opening: Opening | null = null;
  private word: { vao: WebGLVertexArrayObject; count: number; model: Mat; show: Float32Array; groups: Float32Array } | null = null;
  reduced = false;
  /** True while every section fills one window and scrolling snaps */
  snaps = false;

  private scene(id: SceneId) {
    let s = this.scenes.get(id);
    if (!s) this.scenes.set(id, (s = new Scene()));
    return s;
  }

  setSlot(id: SceneId, el: HTMLElement | null, mirrored = false) {
    this.scene(id).slot = el;
    this.scene(id).mirrored = mirrored;
    this.wake();
  }

  set(id: SceneId, target: Partial<SceneTarget>) {
    Object.assign(this.scene(id).target, target);
    this.wake();
  }

  setGroup(id: SceneId, group: number, target: Partial<GroupTarget>) {
    Object.assign(this.scene(id).groupTarget[group], target);
    this.wake();
  }

  setNight(night: boolean) {
    this.nightTarget = night ? 1 : 0;
    this.wake();
  }

  playOpening(onStart: () => void, onReveal: () => void) {
    this.opening = { t: 0, rate: 1, begun: false, onStart, onReveal };
  }

  /** The visitor is moving on: finish what is left in a fraction of a second */
  hurryOpening() {
    if (this.opening?.begun) this.opening.rate = 5;
    else this.endOpening();
  }

  /** Gives up on an opening that has not begun. Returns whether there was one to give up. */
  dropOpening() {
    if (!this.opening || this.opening.begun) return false;
    this.endOpening();
    return true;
  }

  private endOpening() {
    const reveal = this.opening?.onReveal;
    this.opening = null;
    this.scenes.get("rack")?.show.fill(1);
    if (this.word) this.gl?.deleteVertexArray(this.word.vao);
    this.word = null;
    reveal?.();
  }

  /** Called after every drawn frame, for DOM labels that follow a model */
  onFrame(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }

  /** Where a point of a model is on screen, in CSS pixels */
  project(id: SceneId, p: V3): [number, number] | null {
    const s = this.scenes.get(id);
    if (!s?.visible) return null;
    const m = multiply(this.viewProj, s.model);
    const at = (r: number) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r];
    const w = at(3);
    return [((at(0) / w) * 0.5 + 0.5) * window.innerWidth, (0.5 - (at(1) / w) * 0.5) * this.height()];
  }

  private height() {
    return this.canvas?.clientHeight || window.innerHeight;
  }

  private wake() {
    this.wakeUntil = performance.now() + 1600;
  }

  /** Starts drawing. Returns false when the browser has no WebGL2, and the page then lays out without models. */
  attach(canvas: HTMLCanvasElement): boolean {
    const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    if (!gl) {
      this.endOpening();
      return false;
    }
    this.canvas = canvas;
    this.gl = gl;
    const small = Math.min(window.innerWidth, window.innerHeight) < 700;
    this.shadowSize = small ? 512 : 1024;
    try {
      this.setup();
    } catch (error) {
      console.warn("Landing models are off:", error);
      this.gl = null;
      this.endOpening();
      return false;
    }

    const on = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void) => {
      window.addEventListener(type, fn, { passive: true });
      this.cleanup.push(() => window.removeEventListener(type, fn));
    };
    on("scroll", () => this.wake());
    on("resize", () => this.wake());
    on("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      this.pointer.tx = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointer.ty = (e.clientY / window.innerHeight) * 2 - 1;
    });
    const lost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(this.raf);
      this.scenes.forEach((s) => (s.vao = null));
      this.asked.clear();
      this.endOpening();
    };
    const restored = () => {
      this.setup();
      this.start();
    };
    const visibility = () => (document.hidden ? cancelAnimationFrame(this.raf) : this.start());
    canvas.addEventListener("webglcontextlost", lost);
    canvas.addEventListener("webglcontextrestored", restored);
    document.addEventListener("visibilitychange", visibility);
    this.cleanup.push(() => {
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      document.removeEventListener("visibilitychange", visibility);
    });
    this.hire();
    this.wake();
    this.start();
    return true;
  }

  detach() {
    cancelAnimationFrame(this.raf);
    this.cleanup.forEach((fn) => fn());
    this.cleanup = [];
    this.dismiss();
    this.scenes.forEach((s) => (s.vao = null));
    this.gl = null;
    this.canvas = null;
  }

  private start() {
    cancelAnimationFrame(this.raf);
    this.last = 0;
    this.raf = requestAnimationFrame(this.frame);
  }

  /** Another thread for building models. Without one they are built here, as they come near. */
  private hire() {
    try {
      this.worker = new Worker(new URL("./models.worker.ts", import.meta.url), { type: "module" });
      this.worker.onmessage = ({ data }: MessageEvent<Built>) => {
        this.built.set(data.id, data);
        this.wake();
      };
      this.worker.onerror = () => this.dismiss();
    } catch {
      this.worker = null;
    }
  }

  private dismiss() {
    this.worker?.terminate();
    this.worker = null;
    this.asked.clear();
    this.built.clear();
  }

  /* ------------------------------------------------------------ set-up */

  private program(name: string, vs: string, fs: string) {
    const gl = this.gl!;
    const p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const logs = gl.getAttachedShaders(p)!.map((s) => gl.getShaderInfoLog(s)).join("\n");
      throw new Error(`${name}: ${gl.getProgramInfoLog(p)}\n${logs}`);
    }
    const u: Record<string, WebGLUniformLocation | null> = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const key = gl.getActiveUniform(p, i)!.name.replace("[0]", "");
      u[key] = gl.getUniformLocation(p, key);
    }
    this.programs[name] = { p, u };
  }

  private setup() {
    const gl = this.gl!;
    this.program("model", MODEL_VS, MODEL_FS);
    this.program("depth", DEPTH_VS, DEPTH_FS);
    this.program("floor", FLOOR_VS, FLOOR_FS);

    this.quad = gl.createVertexArray();
    gl.bindVertexArray(this.quad);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, this.shadowSize, this.shadowSize);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.DEPTH_TEST);
  }

  private load(id: SceneId, s: Scene) {
    const { buffer, count } = this.built.get(id) ?? buildModel(id);
    this.built.delete(id);
    s.vao = this.upload(buffer);
    s.count = count;
  }

  private upload(buffer: ArrayBuffer, goal?: Float32Array) {
    const gl = this.gl!;
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, buffer, gl.STATIC_DRAW);
    ([[3, gl.FLOAT, 0], [3, gl.FLOAT, 12], [4, gl.FLOAT, 24], [4, gl.UNSIGNED_BYTE, 40], [4, gl.UNSIGNED_BYTE, 44]] as const).forEach(
      ([size, type, offset], i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, type, type === gl.UNSIGNED_BYTE, STRIDE, offset);
      },
    );
    if (goal) {
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ARRAY_BUFFER, goal, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(5);
      gl.vertexAttribPointer(5, 4, gl.FLOAT, false, 0, 0);
    }
    gl.bindVertexArray(null);
    return vao;
  }

  /* ------------------------------------------------------------- frames */

  private frame = (t: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const gap = this.last ? t - this.last : 16;
    this.last = t;
    // Without motion there is nothing to redraw until something changes
    if (this.reduced && t > this.wakeUntil && this.painted) return;
    this.watchSpeed(gap);
    this.draw(Math.min(gap / 1000, 0.1), gap / 1000);
  };

  /** Drops resolution before it drops frames */
  private watchSpeed(gap: number) {
    if (gap > 21 && gap < 400) this.slowFrames++;
    else this.slowFrames = Math.max(0, this.slowFrames - 0.5);
    // A new size costs a frame of its own, so not in the middle of a glide
    if (this.slowFrames > 14 && this.quality > 0.65 && !isMoving()) {
      this.quality = Math.max(0.65, this.quality - 0.175);
      this.slowFrames = 0;
    }
  }

  private step(id: SceneId, s: Scene, dt: number, offset: number) {
    const cfg = SCENES[id];
    const ease = (rate: number) => 1 - Math.exp(-dt * rate);
    const { now, target } = s;
    now.heat += (target.heat - now.heat) * ease(target.heat > now.heat ? 6 : 2.2);
    now.shatter += (target.shatter - now.shatter) * ease(target.shatter > now.shatter ? 5 : 2.6);
    now.distort += (target.distort - now.distort) * ease(3);
    now.shake += (target.shake - now.shake) * ease(6);
    now.spin += (target.spin - now.spin) * ease(3);
    now.particles += (target.particles - now.particles) * ease(3);
    // The front climbs at a steady pace, and only resets once the colour it leaves behind has faded
    if (target.heal > now.heal) now.heal = Math.min(target.heal, now.heal + dt / 1.7);
    else if (target.heat > 0.5 || now.heat < 0.03) now.heal = target.heal;

    const g = s.groups;
    s.groupTarget.forEach((q, i) => {
      const o = i * 4;
      g[o] += ((i === PARTICLES ? now.particles : q.on) - g[o]) * ease(7);
      g[o + 1] += (q.glow - g[o + 1]) * ease(4);
      if (cfg.spinLit && !this.reduced) s.spun[i] += dt * g[o + 1] * (i % 2 ? -1 : 1) * 1.1;
      if (cfg.sweep === i && !this.reduced) s.spun[i] += dt * now.spin * 0.7;
      const twist = q.twist + s.spun[i];
      g[o + 2] += (twist - g[o + 2]) * ease(5.5);
      g[o + 3] += (q.slide - g[o + 3]) * ease(5);
    });

    // The rack starts the page, often low in the window, so it only comes apart on its way out at the top
    const off = id === "rack" ? -offset : Math.abs(offset);
    const away = this.reduced ? 0 : smooth(0.42, 0.78, off) * 0.8;
    s.apart += (away - s.apart) * (this.reduced ? 1 : ease(away > s.apart ? 9 : 2.4));
    if (!this.reduced) s.angle += dt * cfg.turn * now.spin;
  }

  private place(id: SceneId, s: Scene, rect: DOMRect, H: number, W: number) {
    const cfg = SCENES[id];
    // Where sections snap, the neighbours' models stay out of the section being read
    const inside = this.snaps ? smooth(0, 0.18, Math.min(H - rect.top, rect.bottom) / H) : 1;
    const full = (Math.min(rect.width, rect.height) / H) * cfg.size * inside;
    const face = s.mirrored ? -1 : 1;
    const { x: ax = 0, y: ey = 0, size = 1, spin: turn = 0, roll: tip = 0 } = cfg.enter ?? {};
    const [ex, spin, roll] = [ax * face, turn * face, tip * face];
    const scale = full * (1 - (1 - size) * s.apart);
    const x = ((rect.left + rect.width / 2 - W / 2) / H) * 2 + ex * full * s.apart;
    const y = ((H / 2 - rect.top - rect.height / 2) / H) * 2 + ey * full * s.apart;
    const t = this.time;
    const sway = cfg.sway ? Math.sin(t * 0.45) * cfg.sway : 0;
    const yaw = cfg.yaw * face + spin * s.apart + s.angle + sway + this.pointer.x * 0.2 + y * 0.12;
    const pitch = cfg.pitch + this.pointer.y * 0.12 + (this.reduced ? 0 : Math.sin(t * 0.5) * 0.04) - y * 0.1;
    const shake = this.reduced ? 0 : s.now.shake * scale * 0.05;
    const jitter = () => (Math.random() - 0.5) * shake;
    const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
    // prettier-ignore
    s.model.set([
      cy * scale, sp * sy * scale, -cp * sy * scale, 0,
      0, cp * scale, sp * scale, 0,
      sy * scale, -sp * cy * scale, cp * cy * scale, 0,
      x + jitter(), y + jitter() + (this.reduced ? 0 : Math.sin(t * 0.8) * 0.012), jitter(), 1,
    ]);
    if (roll && s.apart > 0.001) {
      const [c, z] = [Math.cos(roll * s.apart), Math.sin(roll * s.apart)];
      for (let k = 0; k < 12; k += 4) {
        const [a, b] = [s.model[k], s.model[k + 1]];
        s.model[k] = a * c - b * z;
        s.model[k + 1] = a * z + b * c;
      }
    }
    return scale;
  }

  private light(model: Mat, r: number): Mat {
    const side: V3 = (() => {
      const l = Math.hypot(KEY[2], KEY[0]);
      return [KEY[2] / l, 0, -KEY[0] / l];
    })();
    const up: V3 = [KEY[1] * side[2] - KEY[2] * side[1], KEY[2] * side[0] - KEY[0] * side[2], KEY[0] * side[1] - KEY[1] * side[0]];
    const c = [model[12], model[13], model[14]];
    const d = (v: V3) => v[0] * c[0] + v[1] * c[1] + v[2] * c[2];
    // prettier-ignore
    return new Float32Array([
      side[0] / r, up[0] / r, -KEY[0] / r, 0,
      side[1] / r, up[1] / r, -KEY[1] / r, 0,
      side[2] / r, up[2] / r, -KEY[2] / r, 0,
      -d(side) / r, -d(up) / r, d(KEY) / r, 1,
    ]);
  }

  private draw(dt: number, gap: number) {
    const gl = this.gl;
    const canvas = this.canvas;
    if (!gl || !canvas) return;
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    const cap = Math.min(1.5, Math.sqrt(PIXELS / Math.max(1, W * H)));
    const dpr = Math.max(0.65, Math.min(window.devicePixelRatio || 1, cap) * this.quality);
    const [bw, bh] = [Math.round(W * dpr), Math.round(H * dpr)];
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }

    if (!this.reduced) this.time += dt;
    const ease = 1 - Math.exp(-dt * 5);
    this.night += (this.nightTarget - this.night) * ease;
    this.pointer.x += ((this.reduced ? 0 : this.pointer.tx) - this.pointer.x) * ease * 0.6;
    this.pointer.y += ((this.reduced ? 0 : this.pointer.ty) - this.pointer.y) * ease * 0.6;

    const near = 0.5;
    const far = 14;
    const f = EYE_Z;
    // prettier-ignore
    this.viewProj = new Float32Array([
      f / (W / H), 0, 0, 0,  0, f, 0, 0,  0, 0, (far + near) / (near - far), -1,
      0, 0, (2 * far * near) / (near - far) + EYE_Z * (-(far + near) / (near - far)), EYE_Z,
    ]);

    const seen: { id: SceneId; s: Scene; rect: DOMRect }[] = [];
    let waiting: [SceneId, Scene] | null = null;
    this.scenes.forEach((s, id) => {
      s.visible = false;
      if (!s.slot) return;
      const rect = s.slot.getBoundingClientRect();
      if (rect.width < 2) return;
      const distance = Math.max(rect.top - H, -rect.bottom);
      const show = distance < H * 0.12 || (id === "rack" && !!this.opening);
      if (!s.vao) {
        // The rack is wanted at once. The others come from the worker, and reach the graphics card while the page is still.
        const alone = id === "rack" || !this.worker;
        if (!alone && !this.asked.has(id) && this.painted) {
          this.asked.add(id);
          this.worker!.postMessage(id);
        }
        const ready = alone || this.built.has(id);
        if (show && ready) this.load(id, s);
        else if (ready && !isMoving() && (this.worker || distance < H * 1.5)) waiting ??= [id, s];
      }
      if (!show) {
        s.apart = this.reduced ? 0 : 1;
        return;
      }
      if (!s.vao) return;
      s.visible = true;
      seen.push({ id, s, rect });
    });
    // Get the next model ready ahead of time, one a frame
    if (waiting && this.painted && !this.opening) this.load(waiting[0], waiting[1]);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, bw, bh);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    for (const { id, s, rect } of seen) {
      this.step(id, s, dt, (rect.top + rect.height / 2) / H - 0.5);
      if (id === "rack") this.stepOpening(gap);
      const scale = this.place(id, s, rect, H, W);
      const alarm = s.now.heat * (1 - s.now.heal);
      const lightProj = this.light(s.model, scale * 2.7);
      this.solid(s.vao!, s.count, lightProj, alarm, (u, view) => this.pieces(u, id, s, view));

      const floorY = s.model[13] - scale * 1.34;
      const strength = smooth(0.02, 0.3, -floorY) * (1 - Math.min(1, s.apart)) * s.show[5];
      if (strength > 0.01) {
        const floor = this.programs.floor;
        gl.useProgram(floor.p);
        gl.bindVertexArray(this.quad);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.depthMask(false);
        gl.uniformMatrix4fv(floor.u.uViewProj, false, this.viewProj);
        gl.uniformMatrix4fv(floor.u.uLightProj, false, lightProj);
        gl.uniform4f(floor.u.uFloor, s.model[12] + scale * 0.4, floorY, -scale * 0.4, scale * 2.1);
        gl.uniform1i(floor.u.uShadow, 0);
        gl.uniform1f(floor.u.uNight, this.night);
        gl.uniform1f(floor.u.uAlarm, alarm);
        gl.uniform1f(floor.u.uStrength, strength);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.depthMask(true);
      }
    }
    this.drawOpening(W, H);
    gl.bindVertexArray(null);
    this.painted = true;
    this.listeners.forEach((fn) => fn());
  }

  /** Draws one model twice: its depth from the light, then the model itself */
  private solid(
    vao: WebGLVertexArrayObject,
    count: number,
    lightProj: Mat,
    alarm: number,
    uniforms: (u: Record<string, WebGLUniformLocation | null>, viewProj: Mat) => void,
  ) {
    const gl = this.gl!;
    gl.bindVertexArray(vao);
    gl.disable(gl.BLEND);
    gl.depthMask(true);

    const depth = this.programs.depth;
    gl.useProgram(depth.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    uniforms(depth.u, lightProj);
    gl.drawArrays(gl.TRIANGLES, 0, count);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas!.width, this.canvas!.height);
    const model = this.programs.model;
    gl.useProgram(model.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    uniforms(model.u, this.viewProj);
    gl.uniformMatrix4fv(model.u.uLightProj, false, lightProj);
    gl.uniform1i(model.u.uShadow, 0);
    gl.uniform3f(model.u.uEye, 0, 0, EYE_Z);
    gl.uniform3f(model.u.uKey, ...KEY);
    gl.uniform1f(model.u.uNight, this.night);
    gl.uniform1f(model.u.uAlarm, alarm);
    gl.uniform1f(model.u.uTexel, 1 / this.shadowSize);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }

  /** Moves the opening on, and says how much of the rack is there yet. Runs before the rack is placed. */
  private stepOpening(gap: number) {
    const o = this.opening;
    const rack = this.scenes.get("rack");
    if (!o || !rack?.vao) return;
    if (!this.word) {
      const { buffer, goal, count } = buildWord();
      this.word = { vao: this.upload(buffer, goal), count, model: new Float32Array(16), show: new Float32Array(8), groups: new Float32Array(32) };
    }
    // The clock starts on the first frame that follows a drawn one, once everything is ready
    if (!o.begun) {
      if (this.painted) {
        o.begun = true;
        o.onStart();
      }
    } else o.t += Math.min(gap, 0.25) * o.rate;

    rack.apart = 0;
    rack.show[5] = smooth(OPENING.fly - 0.1, OPENING.fly + 0.6, o.t);
    for (let i = 0; i < 5; i++) {
      const lit = o.t - i * OPENING.letter;
      this.word.show[i] = smooth(0, OPENING.light, lit);
      this.word.groups[i * 4] = this.word.show[i];
      this.word.groups[i * 4 + 1] = 1.5 * smooth(0, 0.12, lit) * (1 - smooth(0.12, 0.6, lit));
      const landed = o.t - OPENING.fly - OPENING.land - i * 0.07;
      rack.show[i] = smooth(0, 0.2, landed);
      rack.groups[i * 4 + 1] = 0.75 * smooth(-0.05, 0.05, landed) * (1 - smooth(0.05, 0.5, landed));
    }
    if (o.t >= OPENING.reveal) {
      o.onReveal?.();
      o.onReveal = null;
    }
    if (o.t >= OPENING.end) this.endOpening();
  }

  private drawOpening(W: number, H: number) {
    const { opening: o, word } = this;
    const rack = this.scenes.get("rack");
    if (!o || !word || !rack) return;
    const gl = this.gl!;
    const wide = W / H;
    const scale = wide * (W < 800 ? 0.9 : 0.72) * (0.93 + 0.07 * smooth(0, 1.3, o.t));
    const yaw = -0.5 * Math.exp(-o.t * 2.4) + 0.12 * smooth(0.3, 1.4, o.t) + this.pointer.x * 0.1;
    const pitch = 0.05 + this.pointer.y * 0.06;
    const [cy, sy, cp, sp] = [Math.cos(yaw), Math.sin(yaw), Math.cos(pitch), Math.sin(pitch)];
    // prettier-ignore
    word.model.set([
      cy * scale, sp * sy * scale, -cp * sy * scale, 0,
      0, cp * scale, sp * scale, 0,
      sy * scale, -sp * cy * scale, cp * cy * scale, 0,
      0, 0.02, 0, 1,
    ]);
    const sweep = o.t < OPENING.sweep ? NO_SWEEP : ((o.t - OPENING.sweep) / 0.5) * 2.8 * scale - 1.4 * scale;
    this.solid(word.vao, word.count, this.light(word.model, Math.max(1.4, wide * 1.3)), 0, (u, view) => {
      gl.uniformMatrix4fv(u.uModel, false, word.model);
      gl.uniformMatrix4fv(u.uRack, false, rack.model);
      gl.uniformMatrix4fv(u.uViewProj, false, view);
      gl.uniform4f(u.uState, 0, 0, 0, 0);
      gl.uniform4fv(u.uGroup, word.groups);
      gl.uniform1fv(u.uShow, word.show);
      gl.uniform1f(u.uWord, 1);
      gl.uniform1f(u.uFly, o.t - OPENING.fly);
      gl.uniform1f(u.uSweep, sweep);
      gl.uniform1f(u.uFacet, 0);
    });
  }

  private pieces(u: Record<string, WebGLUniformLocation | null>, id: SceneId, s: Scene, viewProj: Mat) {
    const gl = this.gl!;
    gl.uniformMatrix4fv(u.uModel, false, s.model);
    gl.uniformMatrix4fv(u.uViewProj, false, viewProj);
    gl.uniform4f(u.uState, s.now.heat, Math.max(s.now.shatter, s.apart * (SCENES[id].enter?.burst ?? 1)), s.now.heal, s.now.distort);
    gl.uniform4fv(u.uGroup, s.groups);
    gl.uniform3f(u.uSlide, ...(SCENES[id].slide ?? ([0, 1, 0] as V3)));
    gl.uniform3f(u.uPivot, ...(SCENES[id].pivot ?? ([0, 0, 0] as V3)));
    gl.uniform1f(u.uTime, this.time);
    gl.uniform1f(u.uMotion, this.reduced ? 0 : 1);
    gl.uniform1fv(u.uShow, s.show);
    gl.uniform1f(u.uWord, 0);
    gl.uniform1f(u.uSweep, NO_SWEEP);
    gl.uniform1f(u.uFacet, SCENES[id].facet ? 1 : 0);
  }
}
