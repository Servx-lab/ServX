// Adapted from EvilCharts (https://evilcharts.com), MIT License, Copyright (c) 2026 Gurbinder. See apps/web/THIRD_PARTY_NOTICES.md.
// Changes: no chart-config context (colours come from the series or `indicatorColor`), ServX tokens, dot indicator.
import * as React from "react";
import { Tooltip, type TooltipProps } from "recharts";
import type { NameType, Payload, ValueType } from "recharts/types/component/DefaultTooltipContent";
import { cn } from "@/lib/utils";

type Item = Payload<ValueType, NameType>;

type ChartTooltipContentProps = TooltipProps<ValueType, NameType> & {
  hideLabel?: boolean;
  indicator?: "square" | "line";
  /** The series colour for an item, when its fill is a gradient rather than a colour. */
  indicatorColor?: (item: Item) => string | undefined;
  valueFormatter?: (value: ValueType, item: Item) => React.ReactNode;
};

const plainColor = (value: unknown) => (typeof value === "string" && !value.startsWith("url(") ? value : undefined);

function ChartTooltipContent({
  active,
  payload,
  label,
  labelFormatter,
  hideLabel = false,
  indicator = "square",
  indicatorColor,
  valueFormatter,
}: ChartTooltipContentProps) {
  if (!active || !payload?.length) {
    // An empty box keeps the tooltip's last position, so the next one glides from there instead of from 0,0.
    return <span className="p-4" />;
  }

  const heading = hideLabel ? null : labelFormatter ? labelFormatter(label, payload) : label;

  return (
    <div className="grid min-w-36 items-start gap-1.5 rounded-xl border bg-popover px-3.5 py-3 text-[13px] text-popover-foreground shadow-float">
      {heading != null && heading !== "" && <div className="font-medium">{heading}</div>}
      <div className="grid gap-1.5">
        {payload
          .filter((item) => item.type !== "none")
          .map((item, index) => {
            const color =
              indicatorColor?.(item) ??
              plainColor(item.stroke) ??
              plainColor(item.color) ??
              plainColor((item.payload as { fill?: string } | undefined)?.fill) ??
              "hsl(var(--foreground))";
            return (
              <div key={`${item.dataKey ?? item.name ?? index}`} className="flex w-full items-center gap-2">
                <span
                  aria-hidden
                  className={cn(
                    "shrink-0 rounded-full",
                    indicator === "square" ? "h-2.5 w-2.5" : "h-3.5 w-1",
                  )}
                  style={{ backgroundColor: color }}
                />
                <div className="flex flex-1 items-center justify-between gap-4 leading-none">
                  <span className="text-muted-foreground">{item.name}</span>
                  {item.value != null && (
                    <span className="font-medium tabular-nums text-foreground">
                      {valueFormatter
                        ? valueFormatter(item.value, item)
                        : typeof item.value === "number"
                          ? item.value.toLocaleString()
                          : String(item.value)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
      </div>
    </div>
  );
}

/**
 * Recharts 2 finds its tooltip by component type, so this is Tooltip itself rather than EvilCharts' wrapper.
 * Pass animationDuration={TOOLTIP_GLIDE_MS} for EvilCharts' short glide between points.
 */
const ChartTooltip = Tooltip;
const TOOLTIP_GLIDE_MS = 200;

export { ChartTooltip, ChartTooltipContent, TOOLTIP_GLIDE_MS };
