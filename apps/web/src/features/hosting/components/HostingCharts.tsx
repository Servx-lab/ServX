import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  BarChart,
  Bar,
  Cell,
  PieChart,
  Pie,
} from 'recharts';
import { Caps, Panel, Status } from '@/components/drawing';
import { ChartTooltip, ChartTooltipContent, TOOLTIP_GLIDE_MS } from '@/components/vendor/evilcharts/chart-tooltip';

/** Markup tone for a provider state word (matches the tones of `Status`). */
export type StateTone = 'redline' | 'hold' | 'approved' | 'note' | 'neutral';

interface HostingChartsProps {
  deploymentTimeline: { date: string, count: number }[];
  serviceStatusData: { name: string, value: number, tone?: StateTone }[];
  readyCount: number;
  errorCount: number;
  totalResources: number;
}

const TONES: StateTone[] = ['redline', 'hold', 'approved', 'note', 'neutral'];
const TONE_VAR: Record<StateTone, string> = {
  redline: '--redline',
  hold: '--hold',
  approved: '--approved',
  note: '--note',
  neutral: '--muted-foreground',
};
const toneColor = (tone: StateTone) => `hsl(var(${TONE_VAR[tone]}))`;

/** 45-degree hatch in each markup tone: the fill texture of the drawing set. Returns a native <defs>, the only kind of child recharts passes through. */
const hatchDefs = (prefix: string) => (
  <defs>
    {TONES.map((tone) => (
      <pattern key={tone} id={`${prefix}-${tone}`} patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="6" style={{ stroke: toneColor(tone), strokeWidth: 1.5 }} />
      </pattern>
    ))}
  </defs>
);

const tick = { fontSize: 11, fill: 'hsl(var(--muted-foreground))' };
/** Bars and pie sectors are hatched: their tooltip square takes the colour of the entry's state. */
const entryTone = (item: { payload?: unknown }) =>
  toneColor(((item.payload as { tone?: StateTone } | undefined)?.tone) ?? 'neutral');

const NoData = ({ children = 'No data' }: { children?: React.ReactNode }) => (
  <div className="absolute inset-0 flex items-center justify-center rounded-sm border border-dashed border-line-strong text-sm text-muted-foreground">
    {children}
  </div>
);

export const HostingCharts: React.FC<HostingChartsProps> = ({
  deploymentTimeline,
  serviceStatusData,
  readyCount,
  errorCount,
  totalResources
}) => {
  const health = [
    { name: 'Healthy', value: readyCount, tone: 'approved' as StateTone },
    { name: 'Errors', value: errorCount, tone: 'redline' as StateTone },
    { name: 'Other', value: totalResources - readyCount - errorCount, tone: 'neutral' as StateTone },
  ].filter((d) => d.value > 0);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <Panel
        title="Deployments over time"
        description="Deployments per day"
        actions={<Caps>Total {deploymentTimeline.reduce((acc, curr) => acc + curr.count, 0)}</Caps>}
        className="flex flex-col"
        bodyClassName="flex flex-1 flex-col"
      >
        <div className="relative min-h-44 flex-1 font-mono">
          {deploymentTimeline.length > 0 ? (
            <div className="absolute inset-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                key={`area-${deploymentTimeline.length}-${deploymentTimeline[0]?.date}`}
                data={deploymentTimeline}
                margin={{ top: 8, right: 22, left: -20, bottom: 0 }}
              >
                {hatchDefs('hatch-deploys')}
                <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="date" tick={tick} tickLine={false} axisLine={{ stroke: 'hsl(var(--line-strong))' }} interval="preserveStartEnd" minTickGap={16} />
                <YAxis tick={tick} tickLine={false} axisLine={false} allowDecimals={false} />
                <ChartTooltip animationDuration={TOOLTIP_GLIDE_MS} cursor={{ stroke: 'hsl(var(--line-strong))' }} content={<ChartTooltipContent indicator="line" />} />
                <Area
                  type="linear"
                  dataKey="count"
                  name="Deployments"
                  stroke={toneColor('note')}
                  strokeWidth={1.5}
                  fill="url(#hatch-deploys-note)"
                  fillOpacity={1}
                  dot={{ r: 2.5, fill: 'hsl(var(--card))', stroke: toneColor('note'), strokeWidth: 1.5 }}
                  activeDot={{ r: 3.5, fill: toneColor('note'), stroke: 'hsl(var(--card))', strokeWidth: 1.5 }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
            </div>
          ) : (
            <NoData />
          )}
        </div>
      </Panel>

      <Panel
        title="Service status"
        description="Services by state"
        className="flex flex-col"
        bodyClassName="flex flex-1 flex-col"
      >
        <div className="relative min-h-44 flex-1 font-mono">
          {serviceStatusData.length > 0 ? (
            <div className="absolute inset-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                key={`bar-${serviceStatusData.length}`}
                layout="vertical"
                data={serviceStatusData}
                margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
              >
                {hatchDefs('hatch-status')}
                <CartesianGrid stroke="hsl(var(--border))" horizontal={false} />
                <XAxis type="number" tick={tick} tickLine={false} axisLine={{ stroke: 'hsl(var(--line-strong))' }} allowDecimals={false} />
                <YAxis type="category" dataKey="name" width={92} tick={tick} tickLine={false} axisLine={{ stroke: 'hsl(var(--line-strong))' }} interval={0} />
                <ChartTooltip animationDuration={TOOLTIP_GLIDE_MS} cursor={{ fill: 'hsl(var(--accent) / 0.6)' }} content={<ChartTooltipContent indicatorColor={entryTone} />} />
                <Bar dataKey="value" name="Services" maxBarSize={28} isAnimationActive={false}>
                  {serviceStatusData.map((entry, index) => {
                    const tone = entry.tone ?? 'neutral';
                    return (
                      <Cell
                        key={`cell-${index}`}
                        fill={`url(#hatch-status-${tone})`}
                        stroke={toneColor(tone)}
                        strokeWidth={1.5}
                      />
                    );
                  })}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            </div>
          ) : (
            <NoData />
          )}
        </div>
      </Panel>

      <Panel title="Health overview" description="Healthy vs errors" className="flex flex-col" bodyClassName="flex flex-1 flex-col justify-center">
        <div className="relative h-44 w-full">
          {health.length > 0 ? (
            <>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  {hatchDefs('hatch-health')}
                  <Pie
                    key={`pie-${readyCount}-${errorCount}`}
                    data={health}
                    cx="50%"
                    cy="50%"
                    innerRadius={44}
                    outerRadius={66}
                    paddingAngle={2}
                    dataKey="value"
                    stroke="none"
                    isAnimationActive={false}
                  >
                    {health.map((entry) => (
                      <Cell
                        key={entry.name}
                        fill={`url(#hatch-health-${entry.tone})`}
                        stroke={toneColor(entry.tone)}
                        strokeWidth={1.5}
                      />
                    ))}
                  </Pie>
                  <ChartTooltip animationDuration={TOOLTIP_GLIDE_MS} content={<ChartTooltipContent hideLabel indicatorColor={entryTone} />} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-xl font-semibold tabular-nums">{readyCount}</span>
                <span className="label-caps text-muted-foreground">Healthy</span>
              </div>
            </>
          ) : (
            <NoData />
          )}
        </div>
        {health.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {health.map((d) => (
              <Status key={d.name} tone={d.tone}>
                {d.name} {d.value}
              </Status>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
};
