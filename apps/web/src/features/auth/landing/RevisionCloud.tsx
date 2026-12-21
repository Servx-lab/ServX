import { useEffect, useRef, useState } from "react";

/** Scalloped path along a w x h rectangle, one arc every ~2r. */
function cloudPath(w: number, h: number, r: number) {
  const parts: string[] = [`M ${r} 0`];
  const run = (len: number, dx: number, dy: number) => {
    const n = Math.max(1, Math.round(len / (r * 2)));
    for (let i = 0; i < n; i++) parts.push(`a ${r} ${r} 0 0 1 ${dx / n} ${dy / n}`);
  };
  run(w - 2 * r, w - 2 * r, 0);
  parts.push(`a ${r} ${r} 0 0 1 ${r} ${r}`);
  run(h - 2 * r, 0, h - 2 * r);
  parts.push(`a ${r} ${r} 0 0 1 ${-r} ${r}`);
  run(w - 2 * r, -(w - 2 * r), 0);
  parts.push(`a ${r} ${r} 0 0 1 ${-r} ${-r}`);
  run(h - 2 * r, 0, -(h - 2 * r));
  parts.push(`a ${r} ${r} 0 0 1 ${r} ${-r}`);
  return parts.join(" ");
}

/** The "revision cloud" a reviewer draws around something that needs attention. Sized to its box. */
export function RevisionCloud({ className, radius = 9 }: { className?: string; radius?: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const pad = radius + 2;
  return (
    <svg ref={ref} aria-hidden className={className}>
      {size && size.w > 4 * pad && size.h > 4 * pad && (
        <path
          transform={`translate(${pad} ${pad})`}
          d={cloudPath(size.w - 2 * pad, size.h - 2 * pad, radius)}
          fill="none"
          stroke="hsl(var(--redline))"
          strokeWidth={1.75}
        />
      )}
    </svg>
  );
}
