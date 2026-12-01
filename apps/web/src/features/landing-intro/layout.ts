/**
 * The mosaic is a grid of small square-ish units. Images cover rectangles of
 * units; after the zoom, single units flip to show icons, letters and the logo.
 */
export interface Cell {
  col: number;
  row: number;
}

export interface Block extends Cell {
  cols: number;
  rows: number;
}

export interface GridLayout {
  cols: number;
  rows: number;
  /** Image rectangles, together covering every unit exactly once. */
  blocks: Block[];
  /** How far the mosaic zooms before units start flipping. */
  zoom: number;
  /** Units still fully on screen after the zoom (inclusive ranges). */
  visible: { cols: [number, number]; rows: [number, number] };
  /** Whether the word reads across the columns or down the rows. */
  reads: 'across' | 'down';
}

export const WORD = ['S', 'E', 'R', 'V', 'X'];

const block = (col: number, row: number, cols: number, rows: number): Block => ({ col, row, cols, rows });

/** Wide screens: 12×8 units, with the reference's 4×2, 3×3, 2×3, 2×4 and 2×2 shapes. */
const LANDSCAPE: GridLayout = {
  cols: 12,
  rows: 8,
  blocks: [
    block(0, 0, 2, 2), block(2, 0, 4, 2), block(6, 0, 2, 2), block(8, 0, 2, 2), block(10, 0, 2, 2),
    block(0, 2, 2, 4), block(2, 2, 3, 3), block(5, 2, 2, 3), block(7, 2, 3, 3), block(10, 2, 2, 3),
    block(2, 5, 4, 3), block(6, 5, 2, 3), block(8, 5, 2, 3), block(10, 5, 2, 3), block(0, 6, 2, 2),
  ],
  zoom: 1.55,
  visible: { cols: [3, 8], rows: [2, 5] },
  reads: 'across',
};

/** Tall screens: 6×12 units. */
const PORTRAIT: GridLayout = {
  cols: 6,
  rows: 12,
  blocks: [
    block(0, 0, 2, 2), block(2, 0, 4, 2),
    block(0, 2, 3, 3), block(3, 2, 3, 3),
    block(0, 5, 2, 3), block(2, 5, 4, 2), block(2, 7, 2, 3), block(4, 7, 2, 3),
    block(0, 8, 2, 4), block(2, 10, 4, 2),
  ],
  zoom: 1.4,
  visible: { cols: [1, 4], rows: [2, 9] },
  reads: 'down',
};

export const layoutFor = (width: number, height: number) => (width < height * 0.85 ? PORTRAIT : LANDSCAPE);

const shuffle = <T,>(items: T[], random: () => number) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const range = ([from, to]: [number, number]) => Array.from({ length: to - from + 1 }, (_, i) => from + i);

export const sameCell = (a: Cell, b: Cell) => a.col === b.col && a.row === b.row;

export interface Placement {
  logo: Cell;
  /** One per letter of the word, in reading order. */
  letters: Cell[];
  /** One per feature. */
  icons: Cell[];
  /** Units left showing only their image; icons hop between these. */
  free: Cell[];
}

/**
 * Scatters the logo, letters and icons over random visible units. The logo takes
 * the first unit; letters are random but keep their reading order.
 */
export function placeUnits(layout: GridLayout, iconCount: number, random: () => number): Placement {
  const cols = range(layout.visible.cols);
  const rows = range(layout.visible.rows);
  const logo = { col: cols[0], row: rows[0] };

  const across = layout.reads === 'across';
  const main = across ? cols : rows;
  const cross = across ? rows : cols;
  // Skipping the first lane keeps every letter clear of the logo.
  const lanes = shuffle(main.slice(1), random).slice(0, WORD.length).sort((a, b) => a - b);
  const letters = lanes.map((lane) => {
    const other = cross[Math.floor(random() * cross.length)];
    return across ? { col: lane, row: other } : { col: other, row: lane };
  });

  const taken = [logo, ...letters];
  const open = shuffle(
    rows.flatMap((row) => cols.map((col) => ({ col, row }))).filter((c) => !taken.some((t) => sameCell(t, c))),
    random,
  );
  return { logo, letters, icons: open.slice(0, iconCount), free: open.slice(iconCount) };
}
