/** The pictures that fill the mosaic: captures of the landing page's own previews. */
import type { GridLayout } from './layout';

export interface Shot {
  name: string;
  /** Landing page section the picture was taken from; null is the top of the page. */
  section: string | null;
  /** Width divided by height of the file in `public/mosaic`. */
  aspect: number;
}

const shot = (name: string, section: string | null, aspect: number): Shot => ({ name, section, aspect });

const SHOTS: Shot[] = [
  shot('auto-medic', 'showcase-automedic', 0.5),
  shot('medic-logs', 'showcase-automedic', 1),
  shot('medic-fix', 'showcase-automedic', 1),
  shot('databases', 'showcase-database', 0.85),
  shot('db-connections', 'showcase-database', 0.83),
  shot('db-explorer', 'showcase-database', 0.83),
  shot('dashboard', 'showcase-hosting', 1),
  shot('hosting', 'showcase-hosting', 0.67),
  shot('render-dashboard', 'showcase-hosting', 1.4),
  shot('global-ops', 'showcase-globalops', 1.33),
  shot('ops-lockdown', 'showcase-globalops', 1),
  shot('vscode', 'showcase-vscode', 1.23),
  shot('vscode-terminal', 'showcase-vscode', 2),
  shot('kill-switch', 'showcase-vscode', 0.67),
  shot('github', 'showcase-github', 0.67),
  shot('github-analytics', 'showcase-github', 1.54),
  shot('github-access', 'showcase-github', 1.54),
  shot('github-authorize', 'showcase-github', 1.54),
  shot('attack-paths', 'showcase-attackpath', 1.47),
  shot('attack-queue', 'showcase-attackpath', 1.47),
  shot('exposure', 'showcase-attackpath', 0.67),
  shot('headline', null, 1),
  shot('connect', null, 1),
  shot('defend', null, 1),
  shot('auto-heal', null, 1),
  shot('access', null, 2),
  shot('deploy', null, 2),
];

export const shotUrl = (shot: Shot) => `/mosaic/${shot.name}.jpg`;

/**
 * Picks one picture per block, in block order. Shapes should match so little gets
 * cropped, sections should not crowd out one another, and chance does the rest.
 */
export function assignShots(layout: GridLayout, screenAspect: number, random: () => number): Shot[] {
  // A window that has no size yet reports a meaningless shape; assume a wide screen.
  const aspect = Number.isFinite(screenAspect) && screenAspect > 0 ? screenAspect : 1.6;
  const unitAspect = (aspect * layout.rows) / layout.cols;
  const chosen: Shot[] = [];
  const used = new Map<string | null, number>();
  // The largest blocks choose first, while every picture is still available.
  const order = layout.blocks.map((_, i) => i)
    .sort((a, b) => layout.blocks[b].cols * layout.blocks[b].rows - layout.blocks[a].cols * layout.blocks[a].rows);

  for (const index of order) {
    const block = layout.blocks[index];
    const target = (block.cols / block.rows) * unitAspect;
    let best: Shot | undefined;
    let bestCost = Infinity;
    for (const candidate of SHOTS) {
      if (chosen.includes(candidate)) continue;
      const cost = Math.abs(Math.log(candidate.aspect / target))
        + (used.get(candidate.section) ?? 0) * 0.18
        + random() * 0.25;
      if (cost < bestCost) {
        best = candidate;
        bestCost = cost;
      }
    }
    chosen[index] = best!;
    used.set(best!.section, (used.get(best!.section) ?? 0) + 1);
  }
  return chosen;
}
