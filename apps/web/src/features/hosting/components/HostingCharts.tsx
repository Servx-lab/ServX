import React from 'react';
import {
  ResponsiveContainer,
  XAxis,
  YAxis,
  CartesianGrid,
  BarChart,
  Bar,
  Cell,
} from 'recharts';
import { FieldLabel, Panel, sentence } from '@/components/kit';
import { ChartTooltip, ChartTooltipContent, TOOLTIP_GLIDE_MS } from '@/components/vendor/evilcharts/chart-tooltip';
import { ShareMeter } from '@/components/vendor/bencho/share-meter';

/** Markup tone for a provider state word (matches the tones of `Status`). */
export type StateTone = 'redline' | 'hold' | 'approved' | 'note' | 'neutral';

interface HostingChartsProps {
  deploymentTimeline: { date: string, count: number }[];
  serviceStatusData: { name: string, value: number, tone?: StateTone }[];
  deploysReady: number;
  deploysFailed: number;
  deploysTotal: number;
}

const TONE_VAR: Record<StateTone, string> = {
  redline: '--redline',
  hold: '--hold-mark',
  approved: '--approved',
  note: '--note',
  neutral: '--line-strong',
};
const toneColor = (tone: StateTone) => `hsl(var(${TONE_VAR[tone]}))`;
/** Deploys per week are a plain count, not a state, so they take the accent */
const COUNT = 'hsl(var(--brand))';

const tick = { fontSize: 12, fill: 'hsl(var(--muted-foreground))' };
const entryTone = (item: { payload?: unknown }) =>
  toneColor(((item.payload as { tone?: StateTone } | undefined)?.tone) ?? 'neutral');

const NoData = ({ children = 'No data' }: { children?: React.ReactNode }) => (
  <div className="absolute inset-0 flex items-center justify-center rounded-2xl bg-secondary/50 text-sm text-muted-foreground">
    {children}
  </div>
);

export const HostingCharts: React.FC<HostingChartsProps> = ({
  deploymentTimeline,
  serviceStatusData,
  deploysReady,
  deploysFailed,
  deploysTotal,
}) => {
  const outcomes = [
    { name: 'Ready', value: deploysReady, tone: 'approved' as StateTone },
    { name: 'Failed', value: deploysFailed, tone: 'redline' as StateTone },
    { name: 'Other', value: deploysTotal - deploysReady - deploysFailed, tone: 'neutral' as StateTone },
  ].filter((d) => d.value > 0);
  const shown = deploymentTimeline.reduce((acc, curr) => acc + curr.count, 0);

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
      <Panel
        title="Deployments over time"
        description={`Latest ${deploysTotal} deploys, by week`}
        actions={<FieldLabel>Total {shown}</FieldLabel>}
        className="flex flex-col"
        bodyClassName="flex flex-1 flex-col"
      >
        <div className="relative min-h-44 flex-1">
          {shown > 0 ? (
            <div className="absolute inset-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deploymentTimeline} margin={{ top: 8, right: 22, left: -20, bottom: 0 }} barCategoryGap="22%" maxBarSize={24}>
                <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
                <XAxis dataKey="date" tick={tick} tickLine={false} axisLine={{ stroke: 'hsl(var(--border))' }} interval="preserveStartEnd" minTickGap={16} />
                <YAxis tick={tick} tickLine={false} axisLine={false} allowDecimals={false} />
                <ChartTooltip animationDuration={TOOLTIP_GLIDE_MS} cursor={{ fill: 'hsl(var(--accent))' }} content={<ChartTooltipContent indicatorColor={() => COUNT} labelFormatter={(label) => `Week of ${label}`} />} />
                <Bar dataKey="count" name="Deploys" fill={COUNT} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
            </div>
          ) : (
            <NoData>No deploys yet</NoData>
          )}
        </div>
      </Panel>

      <Panel
        title="Service status"
        description="Services by state"
        className="flex flex-col"
        bodyClassName="flex flex-1 flex-col"
      >
        <div className="relative min-h-44 flex-1">
          {serviceStatusData.length > 0 ? (
            <div className="absolute inset-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                key={`bar-${serviceStatusData.length}`}
                layout="vertical"
                data={serviceStatusData}
                margin={{ top: 8, right: 16, left: 0, bottom: 0 }}
              >
                <CartesianGrid stroke="hsl(var(--border))" horizontal={false} />
                <XAxis type="number" tick={tick} tickLine={false} axisLine={{ stroke: 'hsl(var(--border))' }} allowDecimals={false} />
                <YAxis type="category" dataKey="name" width={96} tick={tick} tickFormatter={sentence} tickLine={false} axisLine={{ stroke: 'hsl(var(--border))' }} interval={0} />
                <ChartTooltip animationDuration={TOOLTIP_GLIDE_MS} cursor={{ fill: 'hsl(var(--accent) / 0.6)' }} content={<ChartTooltipContent indicatorColor={entryTone} />} />
                <Bar dataKey="value" name="Services" maxBarSize={20} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                  {serviceStatusData.map((entry, index) => {
                    const tone = entry.tone ?? 'neutral';
                    return (
                      <Cell
                        key={`cell-${index}`}
                        fill={toneColor(tone)}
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

      <Panel title="Deploy outcomes" description="Latest deploys, by state" className="flex flex-col" bodyClassName="flex flex-1 flex-col justify-center">
        {outcomes.length > 0 ? (
          <ShareMeter parts={outcomes.map((d) => ({ id: d.name, ...d }))} unit="Latest deploys" />
        ) : (
          <div className="relative h-44 w-full">
            <NoData />
          </div>
        )}
      </Panel>
    </div>
  );
};
