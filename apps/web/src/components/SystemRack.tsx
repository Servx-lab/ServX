import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";
import { sentence, toneText, type Tone } from "@/components/kit";
import { Stage, StageSlot, useStage } from "@/features/auth/landing/stage/Stage";

export interface System {
  id: string;
  name: string;
  provider: string;
  to: string;
  /** What its provider last said. Null while we do not know. */
  status: string | null;
  tone: Tone;
}

/** The rack has five units */
const UNITS = 5;
/** Outer back edge of each unit, where its name is tied on (the landing hero uses the same points) */
const anchor = (unit: number): [number, number, number] => [0.86, 0.8 - unit * 0.4, -0.55];

const DOT: Record<Tone, string> = {
  redline: "bg-redline",
  hold: "bg-hold-mark",
  approved: "bg-approved",
  note: "bg-note",
  neutral: "bg-line-strong",
};

function Tag({ system, className }: { system: System; className?: string }) {
  return (
    <Link
      to={system.to}
      className={cn("flex min-w-0 items-center gap-3 rounded-full border bg-card py-2 pl-3.5 pr-5 transition-colors hover:border-brand", className)}
    >
      <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0 rounded-full", DOT[system.tone])} />
      <span className="min-w-0 text-sm leading-tight">
        <span className="block truncate font-semibold">{system.name}</span>
        <span className="block truncate text-[13px] text-muted-foreground">
          {system.provider}
          {system.status && <span className={system.tone === "redline" ? toneText("redline") : undefined}>, {sentence(system.status).toLowerCase().replace("api", "API")}</span>}
        </span>
      </span>
    </Link>
  );
}

function Rack({ systems }: { systems: System[] }) {
  const stage = useStage();
  const { resolvedTheme } = useTheme();
  const tags = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => stage.setNight(resolvedTheme !== "light"), [stage, resolvedTheme]);

  // A unit is lit when something is plugged into it, and pulled out when that thing is failing
  useEffect(() => {
    for (let unit = 0; unit < UNITS; unit++) {
      const system = systems[unit];
      const failing = system?.tone === "redline";
      stage.setGroup("rack", unit, { on: system && !failing ? 1 : 0, slide: failing ? 0.42 : 0 });
    }
  }, [stage, systems]);

  useEffect(
    () =>
      stage.onFrame(() => {
        const list = tags.current.find(Boolean)?.parentElement?.getBoundingClientRect();
        if (!list) return;
        const points = systems.map((_, unit) => stage.project("rack", anchor(unit)));
        const widths = tags.current.map((tag) => tag?.offsetWidth ?? 0);
        points.forEach((at, unit) => {
          const tag = tags.current[unit];
          if (!tag) return;
          tag.style.visibility = at ? "visible" : "";
          if (at) tag.style.transform = `translate(${Math.min(at[0] - list.left, list.width - widths[unit])}px, ${at[1] - list.top}px) translateY(-50%)`;
        });
      }),
    [stage, systems],
  );

  return (
    <div className="relative h-[420px] group-data-[models=off]/stage:h-auto xl:h-[460px]">
      <StageSlot id="rack" className="absolute inset-y-0 left-0 w-[72%]" />
      <ul aria-label="Your systems" className="absolute inset-0 group-data-[models=off]/stage:static group-data-[models=off]/stage:space-y-2">
        {systems.map((system, unit) => (
          <li
            key={system.id}
            ref={(el) => (tags.current[unit] = el)}
            className="invisible absolute left-0 top-0 z-10 flex max-w-[270px] items-center group-data-[models=off]/stage:visible group-data-[models=off]/stage:static group-data-[models=off]/stage:max-w-none"
          >
            <span aria-hidden className={cn("h-px w-7 shrink-0 group-data-[models=off]/stage:hidden", system.tone === "redline" ? "bg-redline" : "bg-brand")} />
            <Tag system={system} className="group-data-[models=off]/stage:flex-1" />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The landing page's rack, holding the user's own systems: one unit each, the first five.
 * Failing units come first, stand pulled out and go dark. Without WebGL2 the names show as a plain list.
 */
export function SystemRack({ systems }: { systems: System[] }) {
  return (
    <Stage still>
      <Rack systems={systems.slice(0, UNITS)} />
    </Stage>
  );
}
