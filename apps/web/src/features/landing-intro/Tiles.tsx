import React, { useEffect, useRef } from 'react';
import { ArrowRight } from 'lucide-react';
import type { Feature } from './features';
import type { Block, Cell } from './layout';
import { drawSlice, type BlockArt } from './mosaic';

/** What the visitor opened: a feature box or one of the images. */
export interface Selection {
  key: string;
  /** Landing page section to land on; null is the top of the page. */
  section: string | null;
  rect: DOMRect;
  Icon?: Feature['Icon'];
  image?: string;
}

export type Select = (selection: Selection) => void;

export interface UnitFrame {
  left: number;
  top: number;
  width: number;
  height: number;
}

const face = 'absolute inset-0 flex flex-col items-center justify-center gap-2 [backface-visibility:hidden]';
const turned = '[transform:rotateY(180deg)]';

interface FlipUnitProps {
  frame: UnitFrame;
  shown: boolean;
  /** The image under this unit, so the front of the card matches it. */
  under?: { block: Block; cell: Cell; art?: BlockArt };
  children: React.ReactNode;
}

/** One grid unit that turns over from its piece of image to a card. */
export const FlipUnit = ({ frame, shown, under, children }: FlipUnitProps) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx || !under) return;
    canvas.width = Math.round(frame.width * 2);
    canvas.height = Math.round(frame.height * 2);
    drawSlice(ctx, under.block, under.cell, under.art, 0, 0, canvas.width, canvas.height);
  }, [frame.width, frame.height, under]);

  return (
    // A unit stays invisible until it turns, and until it has finished turning back.
    <div
      className="absolute"
      style={{
        ...frame,
        perspective: 800,
        opacity: shown ? 1 : 0,
        visibility: shown ? 'visible' : 'hidden',
        transition: shown ? 'none' : 'opacity 0s 0.7s, visibility 0s 0.7s',
      }}
    >
      <div className="absolute inset-0 bg-white" />
      <div className={`relative h-full w-full transition-transform duration-700 [transform-style:preserve-3d] ${shown ? turned : ''}`}>
        <canvas ref={canvasRef} className={`${face} h-full w-full`} aria-hidden="true" />
        <div className={`${face} ${turned} [transform-style:preserve-3d]`}>{children}</div>
      </div>
    </div>
  );
};

interface FeatureCardProps {
  feature: Feature;
  interactive: boolean;
  onSelect: Select;
  onHover: (hovering: boolean) => void;
}

export const FeatureCard = ({ feature, interactive, onSelect, onHover }: FeatureCardProps) => {
  const { Icon } = feature;
  return (
    <button
      type="button"
      tabIndex={interactive ? 0 : -1}
      onClick={(e) => onSelect({ key: feature.id, section: feature.section, rect: e.currentTarget.getBoundingClientRect(), Icon })}
      onPointerEnter={() => onHover(true)}
      onPointerLeave={() => onHover(false)}
      aria-label={`Show ${feature.title}`}
      className="group absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white text-[#0A0A0B] outline-none transition-colors hover:bg-[#0A0A0B] hover:text-white focus-visible:bg-[#0A0A0B] focus-visible:text-white"
      style={{ pointerEvents: interactive ? 'auto' : 'none' }}
    >
      <Icon className="h-[46%] w-[46%]" />
      <span className="flex items-center gap-1 px-1 text-center text-[11px] font-bold leading-tight md:hidden md:text-sm md:group-hover:flex md:group-focus-visible:flex">
        {feature.title}
        <ArrowRight className="hidden h-4 w-4 shrink-0 md:block" aria-hidden="true" />
      </span>
    </button>
  );
};

export const LetterCard = ({ letter, size }: { letter: string; size: number }) => (
  <span
    className="absolute inset-0 flex items-center justify-center bg-[#0A0A0B] font-black leading-none text-white"
    style={{ fontFamily: '"Arial Black", Arial, sans-serif', fontSize: size * 0.58 }}
  >
    {letter}
  </span>
);

export const LogoCard = () => (
  <span className="absolute inset-0 flex items-center justify-center bg-white">
    <img src="/Servx.webp" alt="ServX" className="h-[72%] w-[72%] object-contain" />
  </span>
);
