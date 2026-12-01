import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  animate, motion, useMotionValue, useMotionValueEvent, useReducedMotion, useScroll, useTransform,
  type MotionValue,
} from 'framer-motion';
import { GRID } from './features';
import { assignShots, shotUrl, type Shot } from './images';
import { layoutFor, placeUnits, WORD, type Cell, type Placement } from './layout';
import { blockAt, buildScene, drawMosaic, GAP, renderArt, unitRect, type BlockArt, type Scene } from './mosaic';
import { FeatureCard, FlipUnit, LetterCard, LogoCard, type Select, type UnitFrame } from './Tiles';

/** Scroll progress (0–1) at which each beat of the intro starts and ends. */
const AT = {
  sweep: [0.02, 0.4],
  zoom: [0.42, 0.55],
  open: [0.67, 0.8],
};
/** The box that opens at the end of the intro; its section is first below. */
const HERO = GRID.findIndex((f) => f.id === 'auto-medic');

const span = (v: number, [from, to]: number[]) => Math.min(1, Math.max(0, (v - from) / (to - from)));
const smooth = (t: number) => t * t * (3 - 2 * t);

const useViewport = () => {
  const read = () => ({ w: window.innerWidth, h: window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const onResize = () => setSize(read());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return size;
};

/** A flag derived from scroll progress; re-renders only when it changes. */
const useProgressFlag = (progress: MotionValue<number>, test: (v: number) => boolean) => {
  const [value, setValue] = useState(false);
  useMotionValueEvent(progress, 'change', (v) => setValue(test(v)));
  useEffect(() => setValue(test(progress.get())), [progress]);
  return value;
};

/** Loads each block's image and crops it to the block. */
const useArt = (scene: Scene, shots: Shot[]) => {
  const [art, setArt] = useState<(BlockArt | undefined)[]>([]);
  useEffect(() => {
    let live = true;
    // Sharp enough for the zoomed view without holding oversized bitmaps.
    const sharpness = Math.min(2.4, (window.devicePixelRatio || 1) * scene.layout.zoom);
    setArt([]);
    shots.forEach((shot, i) => {
      const image = new Image();
      image.onload = () => {
        if (!live) return;
        const rect = unitRect(scene, scene.layout.blocks[i], 1);
        const cropped = renderArt(image, rect.w * sharpness, rect.h * sharpness);
        setArt((previous) => {
          const next = [...previous];
          next[i] = cropped;
          return next;
        });
      };
      image.src = shotUrl(shot);
    });
    return () => {
      live = false;
    };
  }, [scene, shots]);
  return art;
};

/** Feature icons on screen at once, so most units keep showing their picture. */
const ICONS_SHOWN = 4;

const pick = <T,>(items: T[]) => items[Math.floor(Math.random() * items.length)];

/**
 * Turns units over one at a time in random order: the logo, the letters and a few
 * feature icons. Afterwards an icon now and then turns back and another takes over.
 */
const useFlips = (active: boolean, held: React.MutableRefObject<number>) => {
  const total = 1 + WORD.length + ICONS_SHOWN;
  const order = useMemo(
    () => Array.from({ length: total }, (_, i) => i).sort(() => Math.random() - 0.5),
    [total],
  );
  const [count, setCount] = useState(0);
  // The hero stays up; the other places are shared by the remaining features.
  const [onShow, setOnShow] = useState(() => [
    HERO,
    ...GRID.map((_, i) => i).filter((i) => i !== HERO).sort(() => Math.random() - 0.5).slice(0, ICONS_SHOWN - 1),
  ]);
  const [away, setAway] = useState(-1);

  useEffect(() => {
    if (!active) {
      setCount(0);
      setAway(-1);
      return;
    }
    if (count >= total) return;
    const timer = setTimeout(() => setCount((c) => c + 1), count === 0 ? 250 : 170);
    return () => clearTimeout(timer);
  }, [active, count, total]);

  useEffect(() => {
    if (!active || count < total) return;
    const timer = setTimeout(() => {
      if (away < 0) {
        const choices = onShow.filter((i) => i !== HERO && i !== held.current);
        setAway(pick(choices));
        return;
      }
      // The card has turned back: a feature that was waiting takes its place.
      const waiting = GRID.map((_, i) => i).filter((i) => !onShow.includes(i));
      const next = pick(waiting);
      setOnShow((current) => current.map((i) => (i === away ? next : i)));
      setAway(-1);
    }, away < 0 ? 2200 : 800);
    return () => clearTimeout(timer);
  }, [active, count, total, away, onShow, held]);

  const turnedUp = new Set(order.slice(0, count));
  return {
    logo: turnedUp.has(0),
    letter: (i: number) => turnedUp.has(1 + i),
    icon: (i: number) => {
      const place = onShow.indexOf(i);
      return place >= 0 && turnedUp.has(1 + WORD.length + place) && away !== i;
    },
  };
};

/** The one box that leaves the grid: it turns over while growing to fill the screen. */
const OpeningBox = ({ frame, progress }: { frame: UnitFrame; progress: MotionValue<number> }) => {
  const t = useTransform(progress, (v) => smooth(span(v, AT.open)));
  const left = useTransform(t, (k) => frame.left * (1 - k));
  const top = useTransform(t, (k) => frame.top * (1 - k));
  const width = useTransform(t, (k) => `calc(${frame.width * (1 - k)}px + ${100 * k}%)`);
  const height = useTransform(t, (k) => `calc(${frame.height * (1 - k)}px + ${100 * k}%)`);
  const rotateY = useTransform(t, [0, 1], [0, 180]);
  const display = useTransform(progress, (v) => (v > AT.open[0] ? 'block' : 'none'));
  const { Icon } = GRID[HERO];
  const face = 'absolute inset-0 flex items-center justify-center bg-white text-[#0A0A0B] [backface-visibility:hidden]';

  return (
    <motion.div className="pointer-events-none absolute z-10" style={{ left, top, width, height, display, perspective: 1600 }} aria-hidden="true">
      <motion.div className="relative h-full w-full [transform-style:preserve-3d]" style={{ rotateY }}>
        <div className={face}><Icon className="h-[46%] w-[46%]" /></div>
        <div className={`${face} [transform:rotateY(180deg)]`}><Icon className="h-32 w-32" /></div>
      </motion.div>
    </motion.div>
  );
};

const AnimatedIntro = ({ onSelect }: { onSelect: Select }) => {
  const ref = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { w, h } = useViewport();
  const layout = layoutFor(w, h);
  const { scrollYProgress: p } = useScroll({ target: ref, offset: ['start start', 'end end'] });
  const reveal = useMotionValue(0);

  // Each visit gets its own arrangement; resizing keeps it unless the grid changes.
  const placement = useMemo(() => placeUnits(layout, GRID.length, Math.random), [layout]);
  const shots = useMemo(() => assignShots(layout, w / h, Math.random), [layout]);
  const scene = useMemo(() => buildScene(w, h, layout), [w, h, layout]);
  const art = useArt(scene, shots);
  const hovered = useRef(-1);
  const heldIcon = useRef(-1);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawMosaic(ctx, scene, {
      reveal: reveal.get(),
      sweep: span(p.get(), AT.sweep),
      zoom: 1 + (layout.zoom - 1) * smooth(span(p.get(), AT.zoom)),
      art,
      hovered: hovered.current,
    });
  }, [w, h, scene, layout, art, p, reveal]);

  useLayoutEffect(draw, [draw]);
  useMotionValueEvent(p, 'change', draw);
  useMotionValueEvent(reveal, 'change', draw);
  useEffect(() => {
    const controls = animate(reveal, 1, { duration: 1.8, ease: 'linear' });
    return () => controls.stop();
  }, [reveal]);

  const zoomed = useProgressFlag(p, (v) => v >= AT.zoom[1] - 0.005 && v < AT.open[1]);
  const interactive = useProgressFlag(p, (v) => v >= AT.zoom[1] - 0.005 && v < AT.open[0]);
  const opening = useProgressFlag(p, (v) => v > AT.open[0]);
  const flips = useFlips(zoomed, heldIcon);
  const tagOpacity = useTransform(p, [0, AT.sweep[0] + 0.04], [1, 0]);

  const frameOf = useCallback((cell: Cell): UnitFrame => {
    const r = unitRect(scene, cell, layout.zoom);
    return { left: r.x + GAP / 2, top: r.y + GAP / 2, width: r.w - GAP, height: r.h - GAP };
  }, [scene, layout]);

  const underOf = useCallback((cell: Cell) => {
    const index = blockAt(layout, cell);
    return { block: layout.blocks[index], cell, art: art[index] };
  }, [layout, art]);
  const unitSize = Math.min(w / layout.cols, h / layout.rows) * layout.zoom;

  /** The image block under the pointer, once the mosaic is complete. */
  const blockUnder = (e: React.PointerEvent | React.MouseEvent) => {
    const v = p.get();
    if (v < AT.sweep[1] || v > AT.open[0]) return -1;
    const zoom = 1 + (layout.zoom - 1) * smooth(span(v, AT.zoom));
    const box = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - box.left - w / 2) / zoom + w / 2;
    const y = (e.clientY - box.top - h / 2) / zoom + h / 2;
    return blockAt(layout, { col: Math.floor((x / w) * layout.cols), row: Math.floor((y / h) * layout.rows) });
  };

  const hover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const next = e.type === 'pointerleave' ? -1 : blockUnder(e);
    if (next === hovered.current) return;
    hovered.current = next;
    e.currentTarget.style.cursor = next < 0 ? 'default' : 'pointer';
    draw();
  };

  const openImage = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const index = blockUnder(e);
    if (index < 0) return;
    const box = e.currentTarget.getBoundingClientRect();
    const zoom = 1 + (layout.zoom - 1) * smooth(span(p.get(), AT.zoom));
    const r = unitRect(scene, layout.blocks[index], zoom);
    const shot = shots[index];
    onSelect({ key: shot.name, section: shot.section, image: shotUrl(shot), rect: new DOMRect(box.left + r.x, box.top + r.y, r.w, r.h) });
  };

  return (
    <div ref={ref} className="relative h-[520vh] bg-white">
      <h1 className="sr-only">ServX — we&apos;re making servers work</h1>
      <div className="sticky top-0 h-screen overflow-hidden">
        <canvas ref={canvasRef} className="block h-full w-full" aria-hidden="true"
          onPointerMove={hover} onPointerLeave={hover} onClick={openImage} />

        <div className="pointer-events-none absolute inset-0">
          <FlipUnit frame={frameOf(placement.logo)} shown={flips.logo} under={underOf(placement.logo)}>
            <LogoCard />
          </FlipUnit>
          {WORD.map((letter, i) => (
            <FlipUnit key={letter} frame={frameOf(placement.letters[i])} shown={flips.letter(i)} under={underOf(placement.letters[i])}>
              <LetterCard letter={letter} size={unitSize} />
            </FlipUnit>
          ))}
          {GRID.map((feature, i) => {
            const cell = placement.icons[i];
            return (
              <FlipUnit key={feature.id} frame={frameOf(cell)} shown={flips.icon(i) && !(i === HERO && opening)} under={underOf(cell)}>
                <FeatureCard feature={feature} interactive={interactive && flips.icon(i)} onSelect={onSelect}
                  onHover={(on) => { heldIcon.current = on ? i : -1; }} />
              </FlipUnit>
            );
          })}
        </div>

        <OpeningBox frame={frameOf(placement.icons[HERO])} progress={p} />

        <motion.div className="pointer-events-none absolute inset-x-0 bottom-[16%] text-center" style={{ opacity: tagOpacity }}>
          <motion.p
            className="px-6 text-base font-black uppercase tracking-wide text-[#0A0A0B] md:text-xl"
            initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 1.3, duration: 0.5 }}
          >
            We&apos;re making servers work.
          </motion.p>
        </motion.div>
      </div>
    </div>
  );
};

/** Reduced motion: the same nine features as a plain, static grid. */
const StaticIntro = ({ onSelect }: { onSelect: Select }) => (
  <div className="flex min-h-screen flex-col items-center justify-center gap-10 bg-white px-6 py-16">
    <h1 className="text-6xl font-black tracking-tighter text-[#0A0A0B] md:text-8xl">ServX</h1>
    <div className="grid w-full max-w-xl grid-cols-3 gap-1">
      {GRID.map((feature) => (
        <button key={feature.id} type="button"
          onClick={(e) => onSelect({ key: feature.id, section: feature.section, rect: e.currentTarget.getBoundingClientRect(), Icon: feature.Icon })}
          className="flex aspect-square flex-col items-center justify-center gap-2 bg-[#D4D6D9] text-[#0A0A0B] hover:bg-[#F5F5F6] focus-visible:ring-4 focus-visible:ring-[#7A7D82]">
          <feature.Icon className="h-2/5 w-2/5" />
          <span className="px-1 text-xs font-semibold md:text-sm">{feature.title}</span>
        </button>
      ))}
    </div>
  </div>
);

export const LandingIntro = ({ onSelect }: { onSelect: Select }) =>
  useReducedMotion() ? <StaticIntro onSelect={onSelect} /> : <AnimatedIntro onSelect={onSelect} />;
