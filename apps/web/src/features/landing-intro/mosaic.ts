/**
 * Canvas renderer for the opening. The wordmark is cut into squares one letter at
 * a time; each square flies to a grid unit, grows and turns into a piece of an
 * image; the finished mosaic then zooms in. Every frame is a pure function of
 * (reveal, sweep, zoom), so scrolling back replays it in reverse.
 */
import type { Block, Cell, GridLayout } from './layout';

const NAME = 'ServX';
const NAME_FONT = '"Arial Black", "Helvetica Neue", Arial, sans-serif';
const BLACK = '#0A0A0B';
const WHITE = '#FFFFFF';
const PENDING = '#D4D6D9';
const TINT = '#EEF0F3';
/** White line between units, in screen pixels. */
export const GAP = 2;

/** Share of the sweep between one letter starting to break and the next. */
const LETTER_STEP = 0.145;
/** Time a letter spends being sliced before its squares leave. */
const SLICE = 0.05;
/** Spread of departure times within one letter, and the length of each flight. */
const SPREAD = 0.12;
const FLIGHT = 0.22;

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Stable pseudo-random number in [0, 1) for a cell. */
const noise = (x: number, y: number, salt = 0) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

interface Point {
  x: number;
  y: number;
}

interface Flight {
  cell: Cell;
  block: number;
  /** Centre of the wordmark square this unit starts as. */
  from: Point;
  leaves: number;
}

interface Letter {
  char: string;
  x: number;
  starts: number;
  flights: Flight[];
  /** Squares no unit needs; they shrink away. */
  leftovers: Point[];
}

export interface Scene {
  width: number;
  height: number;
  layout: GridLayout;
  fontSize: number;
  baseline: number;
  left: number;
  textWidth: number;
  /** Side of one wordmark square. */
  piece: number;
  letters: Letter[];
}

const CONDENSE = 0.95;

export const blockAt = (layout: GridLayout, { col, row }: Cell) =>
  layout.blocks.findIndex((b) => col >= b.col && col < b.col + b.cols && row >= b.row && row < b.row + b.rows);

/** Works out the squares of each letter and which grid unit each one flies to. */
export function buildScene(width: number, height: number, layout: GridLayout): Scene {
  const probe = document.createElement('canvas');
  probe.width = Math.ceil(width);
  probe.height = Math.ceil(height);
  const ctx = probe.getContext('2d', { willReadFrequently: true })!;

  ctx.font = `900 100px ${NAME_FONT}`;
  const unit = ctx.measureText(NAME).width * CONDENSE;
  const fontSize = Math.min((width * 0.8 * 100) / unit, height * 0.5);
  const textWidth = (unit * fontSize) / 100;
  const left = (width - textWidth) / 2;
  const baseline = height / 2 + fontSize * 0.36;
  const piece = fontSize / 11;
  ctx.font = `900 ${fontSize}px ${NAME_FONT}`;

  // Units in left-to-right order, so earlier letters fill earlier columns.
  const cells: Cell[] = [];
  for (let row = 0; row < layout.rows; row++) {
    for (let col = 0; col < layout.cols; col++) cells.push({ col, row });
  }
  cells.sort((a, b) => a.col + noise(a.col, a.row, 5) * 1.5 - (b.col + noise(b.col, b.row, 5) * 1.5));

  let offset = 0;
  const letters = [...NAME].map((char, i): Letter => {
    const x = left + offset * CONDENSE;
    const advance = ctx.measureText(char).width;
    offset += advance;

    ctx.clearRect(0, 0, probe.width, probe.height);
    ctx.save();
    ctx.translate(x, baseline);
    ctx.scale(CONDENSE, 1);
    ctx.fillText(char, 0, 0);
    ctx.restore();
    const { data } = ctx.getImageData(0, 0, probe.width, probe.height);
    const inked = (px: number, py: number) =>
      px >= 0 && py >= 0 && px < probe.width && py < probe.height && data[(Math.floor(py) * probe.width + Math.floor(px)) * 4 + 3] > 100;

    const squares: Point[] = [];
    for (let px = x + piece / 2; px < x + advance * CONDENSE; px += piece) {
      for (let py = baseline - fontSize * 0.82 + piece / 2; py < baseline + piece; py += piece) {
        if (inked(px, py)) squares.push({ x: px, y: py });
      }
    }
    if (squares.length === 0) squares.push({ x: x + piece, y: baseline - piece });

    const starts = i * LETTER_STEP;
    const share = cells.slice(
      Math.floor((i * cells.length) / NAME.length),
      Math.floor(((i + 1) * cells.length) / NAME.length),
    );
    const used = new Set<number>();
    const flights = share.map((cell, j): Flight => {
      const index = Math.floor((j * squares.length) / share.length);
      used.add(index);
      return { cell, block: blockAt(layout, cell), from: squares[index], leaves: starts + SLICE + noise(cell.col, cell.row) * SPREAD };
    });
    return { char, x, starts, flights, leftovers: squares.filter((_, n) => !used.has(n)) };
  });

  return { width, height, layout, fontSize, baseline, left, textWidth, piece, letters };
}

export type BlockArt = HTMLCanvasElement;

/** Crops an image to a block's shape once. */
export function renderArt(image: HTMLImageElement, width: number, height: number): BlockArt {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext('2d')!;
  const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
  const w = image.naturalWidth * scale;
  const h = image.naturalHeight * scale;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  // Tint pale screens very slightly so the white lines between units stay visible.
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = TINT;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Screen rectangle of a unit (or block of units) at a zoom level. */
export const unitRect = (scene: Pick<Scene, 'width' | 'height' | 'layout'>, area: Cell & Partial<Block>, zoom: number) => {
  const { width, height, layout } = scene;
  const uw = width / layout.cols;
  const uh = height / layout.rows;
  return {
    x: width / 2 + (area.col * uw - width / 2) * zoom,
    y: height / 2 + (area.row * uh - height / 2) * zoom,
    w: (area.cols ?? 1) * uw * zoom,
    h: (area.rows ?? 1) * uh * zoom,
  };
};

export interface MosaicFrame {
  /** 0–1: the on-load entrance of guides and letters. */
  reveal: number;
  /** 0–1: wordmark → mosaic. */
  sweep: number;
  /** Mosaic scale about the screen centre. */
  zoom: number;
  /** Loaded images, by block index. */
  art: (BlockArt | undefined)[];
  /** Block under the pointer, or -1. */
  hovered: number;
}

/** Draws one unit's slice of its block image into a rectangle. */
export function drawSlice(
  ctx: CanvasRenderingContext2D, block: Block, cell: Cell, image: HTMLCanvasElement | undefined,
  x: number, y: number, w: number, h: number,
) {
  if (!image) {
    ctx.fillStyle = PENDING;
    ctx.fillRect(x, y, w, h);
    return;
  }
  const sw = image.width / block.cols;
  const sh = image.height / block.rows;
  ctx.drawImage(image, (cell.col - block.col) * sw, (cell.row - block.row) * sh, sw, sh, x, y, w, h);
}

export function drawMosaic(ctx: CanvasRenderingContext2D, scene: Scene, frame: MosaicFrame) {
  const { width, height, layout, fontSize, baseline, left, textWidth, piece, letters } = scene;
  const { reveal, sweep, zoom, art, hovered } = frame;
  ctx.fillStyle = WHITE;
  ctx.fillRect(0, 0, width, height);

  const guides = easeOut(clamp(reveal * 2)) * (1 - clamp(sweep * 6));
  if (guides > 0) {
    ctx.fillStyle = `rgba(10, 10, 11, ${0.12 * guides})`;
    for (const y of [baseline - fontSize * 0.73, baseline - fontSize * 0.53, baseline]) ctx.fillRect(0, Math.round(y), width * guides, 1);
    for (const x of [left, left + textWidth]) ctx.fillRect(Math.round(x), 0, 1, height * guides);
  }

  // Letters still whole, or being sliced by thin white lines.
  letters.forEach((letter, i) => {
    if (sweep > letter.starts + SLICE) return;
    ctx.save();
    ctx.translate(letter.x, baseline);
    ctx.scale(CONDENSE, 1);
    ctx.font = `900 ${fontSize}px ${NAME_FONT}`;
    ctx.globalAlpha = easeOut(clamp(reveal * 2.2 - 0.35 - i * 0.18));
    ctx.fillStyle = BLACK;
    ctx.fillText(letter.char, 0, 0);
    const letterWidth = ctx.measureText(letter.char).width * CONDENSE;
    ctx.restore();

    const slice = sweep > 0 ? clamp((sweep - letter.starts) / SLICE) : 0;
    if (slice <= 0) return;
    const line = piece * 0.14 * slice;
    const top = baseline - fontSize * 0.82;
    ctx.fillStyle = WHITE;
    for (let x = letter.x + piece; x < letter.x + letterWidth; x += piece) ctx.fillRect(x - line / 2, top, line, fontSize);
    for (let y = top + piece; y < baseline + piece; y += piece) ctx.fillRect(letter.x, y - line / 2, letterWidth, line);
  });

  // Squares of broken letters that have not left yet, or never will.
  const square = (p: Point, size: number) => ctx.fillRect(p.x - size / 2, p.y - size / 2, size, size);
  ctx.fillStyle = BLACK;
  for (const letter of letters) {
    if (sweep <= letter.starts + SLICE) continue;
    for (const flight of letter.flights) if (sweep <= flight.leaves) square(flight.from, piece * 0.86);
    letter.leftovers.forEach((p) => {
      const gone = clamp((sweep - letter.starts - SLICE - noise(p.x, p.y) * 0.2) / 0.2);
      if (gone < 1) square({ x: p.x - gone * piece * 3, y: p.y + (noise(p.y, p.x) - 0.5) * gone * piece * 3 }, piece * 0.86 * (1 - gone));
    });
  }

  // Squares in flight and landed units. Landed ones go first so flyers pass over them.
  const departed = letters.flatMap((l) => l.flights).filter((f) => sweep > f.leaves);
  departed.sort((a, b) => a.leaves - b.leaves);
  for (const flight of departed) {
    const k = clamp((sweep - flight.leaves) / FLIGHT);
    const e = easeInOut(k);
    const target = unitRect(scene, flight.cell, zoom);
    const w = lerp(piece * 0.86, target.w - GAP, e);
    const h = lerp(piece * 0.86, target.h - GAP, e);
    const x = lerp(flight.from.x, target.x + target.w / 2, e) - w / 2;
    const y = lerp(flight.from.y, target.y + target.h / 2, e) - h / 2;
    if (x > width || y > height || x + w < 0 || y + h < 0) continue;

    const shown = clamp((k - 0.3) / 0.45);
    if (shown < 1) {
      ctx.fillStyle = BLACK;
      ctx.fillRect(x, y, w, h);
    }
    if (shown > 0) {
      ctx.globalAlpha = shown;
      drawSlice(ctx, layout.blocks[flight.block], flight.cell, art[flight.block], x, y, w, h);
      ctx.globalAlpha = 1;
      // The picture under the pointer dims to show it can be opened.
      if (flight.block === hovered) {
        ctx.fillStyle = 'rgba(10, 10, 11, 0.22)';
        ctx.fillRect(x, y, w, h);
      }
    }
  }
}
