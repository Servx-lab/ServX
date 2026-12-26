import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { ChartTooltip, ChartTooltipContent, TOOLTIP_GLIDE_MS } from '@/components/vendor/evilcharts/chart-tooltip';
import { PageLayout } from '@/components/layout/PageLayout';
import { Caps, EmptySheet, Figure, Panel, Status } from '@/components/drawing';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { openFindingsTrend, type FindingSpan } from '@/features/exposure/trend';
import apiClient from '@/lib/apiClient';
import { cn } from '@/lib/utils';
import {
  ShieldAlert,
  ShieldCheck,
  Globe,
  Server,
  Cloud,
  ChevronDown,
  Lock,
  X,
  KeyRound,
  Wallet,
  RefreshCw,
  LineChart,
} from 'lucide-react';

// ─── Types ──────────────────────────────────────────────────────────────────

type TimeRange = '1h' | '24h' | '1w' | '1m' | '6m' | '1y';
type ExposureCategory = 'network' | 'cloud_storage' | 'dns' | 'iam' | 'web_headers';
type ExposureSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';

/** Real shape returned by GET /api/exposure/summary */
interface ExposureSummary {
  score: { score: number; grade: string; status: string; breakdown: Record<ExposureCategory, number> };
  assets: { total: number; domains: number; ips: number; buckets: number };
  criticalFindings: number;
  openFindings: { total: number; bySeverity: Partial<Record<ExposureSeverity, number>> };
  checkedCategories: ExposureCategory[];
  /** The domain a scan is running on right now. */
  scanning?: string | null;
  history: FindingSpan[];
}

/** Real shape returned by POST /api/exposure/scan */
interface ScanResult {
  hosts: number;
  reachable: number;
  skipped: number;
  findings: number;
}

/** Real shape returned by GET /api/exposure/findings (rows of exposure_findings) */
interface FindingRow {
  id: string;
  asset_value: string;
  category: ExposureCategory;
  severity: ExposureSeverity;
  title: string;
  description?: string;
  remediation?: string;
  created_at: string;
  updated_at: string;
}

const DAY_MS = 86_400_000;
const RANGE_MS: Record<TimeRange, number> = {
  '1h': DAY_MS / 24,
  '24h': DAY_MS,
  '1w': 7 * DAY_MS,
  '1m': 30 * DAY_MS,
  '6m': 182 * DAY_MS,
  '1y': 365 * DAY_MS,
};
const TIME_RANGES = Object.keys(RANGE_MS) as TimeRange[];

// Mirrors the server-side SEVERITY_WEIGHT scale in apps/api/.../exposure/scoring.ts
// so the "Score Impact" column reflects the same weights actually used to compute the score.
const SEVERITY_WEIGHT: Record<ExposureSeverity, number> = {
  CRITICAL: 40, HIGH: 20, MEDIUM: 10, LOW: 5, INFO: 0,
};

const CATEGORY_ICON: Record<ExposureCategory, React.ElementType> = {
  network: Server,
  cloud_storage: Cloud,
  dns: Globe,
  iam: KeyRound,
  web_headers: Lock,
};

const CATEGORY_LABEL: Record<ExposureCategory, string> = {
  network: 'Network',
  cloud_storage: 'Cloud Storage',
  dns: 'DNS & email',
  iam: 'IAM',
  web_headers: 'Web Headers',
};

function timeAgo(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

const SEVERITY_STYLES: Record<ExposureSeverity, { tone: 'redline' | 'hold' | 'note'; label: string }> = {
  CRITICAL: { tone: 'redline', label: 'Critical' },
  HIGH: { tone: 'redline', label: 'High' },
  MEDIUM: { tone: 'hold', label: 'Medium' },
  LOW: { tone: 'hold', label: 'Low' },
  INFO: { tone: 'note', label: 'Info' },
};

type Filter = 'all' | ExposureSeverity;
const FILTERS: Filter[] = ['all', 'CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'];
const TOP_N = 8;

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

const weightTone = (weight: number) => (weight >= 20 ? 'text-redline' : weight >= 10 ? 'text-hold' : 'text-approved');

// ─── Open findings over time ─────────────────────────────────────────────────

const axisTick = { fontSize: 11, fill: 'hsl(var(--muted-foreground))', fontFamily: 'Martian Mono Variable, monospace' };

/** Step area, hatched in ink: every severity is in this count, so redline stays for critical alone. */
const OpenFindingsChart: React.FC<{ history: FindingSpan[]; range: TimeRange }> = ({ history, range }) => {
  const points = useMemo(() => openFindingsTrend(history, RANGE_MS[range], Date.now()), [history, range]);

  if (!points.length) {
    return (
      <EmptySheet icon={LineChart} title="No findings recorded yet." className="py-12">
        Open findings appear here over time once a scan has found something.
      </EmptySheet>
    );
  }

  const spansDays = points[points.length - 1].time - points[0].time > 2 * DAY_MS;
  const tick = (time: number) =>
    new Date(time).toLocaleString('en-US', spansDays ? { month: 'short', day: 'numeric' } : { hour: 'numeric', minute: '2-digit' });

  const first = points[0].time;
  const last = points[points.length - 1].time;

  return (
    <div
      role="img"
      aria-label={`Open findings over time, ${points[points.length - 1].open} open now`}
      className="min-h-[240px] w-full flex-1"
    >
      <ResponsiveContainer width="100%" height="100%" minHeight={240}>
        <AreaChart data={points} margin={{ top: 8, right: 32, left: 0, bottom: 0 }}>
          <defs>
            <pattern id="open-findings-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="hsl(var(--foreground))" strokeWidth={1.25} strokeOpacity={0.45} />
            </pattern>
          </defs>
          <CartesianGrid stroke="hsl(var(--border))" vertical={false} />
          <XAxis
            dataKey="time"
            type="number"
            domain={['dataMin', 'dataMax']}
            tickFormatter={tick}
            // Several scans within a minute would repeat the same time
            ticks={tick(first) === tick(last) ? [last] : undefined}
            minTickGap={48}
            tickMargin={8}
            tick={axisTick}
            tickLine={false}
            axisLine={{ stroke: 'hsl(var(--line-strong))' }}
          />
          <YAxis allowDecimals={false} width={32} tick={axisTick} tickLine={false} axisLine={false} />
          <ChartTooltip
            animationDuration={TOOLTIP_GLIDE_MS}
            cursor={{ stroke: 'hsl(var(--line-strong))' }}
            content={
              <ChartTooltipContent
                indicator="line"
                labelFormatter={(time) =>
                  new Date(Number(time)).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
                }
              />
            }
          />
          <Area
            type="stepAfter"
            dataKey="open"
            name="Open findings"
            stroke="hsl(var(--foreground))"
            strokeWidth={1.5}
            fill="url(#open-findings-hatch)"
            fillOpacity={1}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
};

// ─── Component ───────────────────────────────────────────────────────────────

const POLL_INTERVAL_MS = 45000;

const ExposureAnalysis = () => {
  const [timeRange, setTimeRange] = useState<TimeRange>('1m');
  const navigate = useNavigate();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [showAll, setShowAll] = useState(false);
  const [targetOpen, setTargetOpen] = useState(false);
  const [domains, setDomains] = useState<string[]>([]);
  const [selectedTarget, setSelectedTarget] = useState('');
  const [newDomain, setNewDomain] = useState('');

  const [summary, setSummary] = useState<ExposureSummary | null>(null);
  const [findings, setFindings] = useState<FindingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [startingScan, setStartingScan] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  const fetchLiveData = useCallback(async (isBackground = false) => {
    if (!isBackground) setLoading(true);
    try {
      const [summaryRes, findingsRes, assetsRes] = await Promise.all([
        apiClient.get<ExposureSummary>('/exposure/summary'),
        apiClient.get<{ findings: FindingRow[] }>('/exposure/findings'),
        apiClient.get<{ assets: { asset_type: string; value: string }[] }>('/exposure/assets'),
      ]);
      const monitored = assetsRes.data.assets.filter((a) => a.asset_type === 'DOMAIN').map((a) => a.value);
      setDomains(monitored);
      setSelectedTarget((current) => current || monitored[0] || '');
      setSummary(summaryRes.data);
      setFindings(findingsRes.data.findings || []);
      setLastUpdated(new Date());
      setLoadFailed(false);
    } catch (err) {
      console.error('[ExposureAnalysis] Failed to fetch live data:', err);
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLiveData();
    const interval = setInterval(() => fetchLiveData(true), POLL_INTERVAL_MS);
    return () => clearInterval(interval);
  }, [fetchLiveData]);

  // Also true when the scan was started before a reload or in another tab
  const scanning = startingScan || Boolean(summary?.scanning);

  // A scan started elsewhere has no answer to wait for here, so ask more often until it is done
  useEffect(() => {
    if (startingScan || !summary?.scanning) return;
    const timer = setTimeout(() => fetchLiveData(true), 5000);
    return () => clearTimeout(timer);
  }, [startingScan, summary, fetchLiveData]);

  const handleRunScan = async () => {
    setStartingScan(true);
    try {
      const { data } = await apiClient.post<ScanResult>('/exposure/scan', { domain: selectedTarget });
      await fetchLiveData(true);
      const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
      toast.success(`Scan of ${selectedTarget} finished`, {
        description:
          `${plural(data.hosts, 'host')} found, ${data.reachable} answered, ${plural(data.findings, 'finding')}.` +
          (data.skipped ? ` ${data.skipped} more were not checked.` : ''),
      });
    } catch (err: any) {
      console.error('[ExposureAnalysis] Scan failed:', err);
      toast.error(err.response?.data?.message || 'Scan failed. Please try again.');
    } finally {
      setStartingScan(false);
    }
  };

  const handleRemoveDomain = async (domain: string) => {
    if (!window.confirm(`Stop watching ${domain}? Its findings are deleted.`)) return;
    try {
      await apiClient.delete(`/exposure/domains/${encodeURIComponent(domain)}`);
      setSelectedTarget((current) => (current === domain ? '' : current));
      await fetchLiveData(true);
    } catch (err: any) {
      toast.error(err.response?.data?.message || `Could not remove ${domain}. Please try again.`);
    }
  };

  const handleAddDomain = (e: React.FormEvent) => {
    e.preventDefault();
    const domain = newDomain.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    if (!domain) return;
    setSelectedTarget(domain);
    setNewDomain('');
    setTargetOpen(false);
  };

  // With nothing scanned the API has no findings to subtract, so its score is a meaningless 100
  const scanned = (summary?.assets.total ?? 0) > 0;
  const bySeverity = summary?.openFindings.bySeverity ?? {};
  // The same five levels the Dashboard counts by; Info only when there is any
  const severityParts = (['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO'] as const)
    .filter((s) => s !== 'INFO' || (bySeverity.INFO ?? 0) > 0)
    .map((s) => `${bySeverity[s] ?? 0} ${SEVERITY_STYLES[s].label}`);

  const sortedFindings = useMemo(
    () => [...findings].sort((a, b) => SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity]),
    [findings],
  );
  const filterCounts = useMemo(() => {
    const counts: Record<Filter, number> = { all: findings.length, CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 };
    for (const f of findings) counts[f.severity] += 1;
    return counts;
  }, [findings]);
  const filtered = useMemo(
    () => (filter === 'all' ? sortedFindings : sortedFindings.filter((f) => f.severity === filter)),
    [sortedFindings, filter],
  );
  const visibleFindings = showAll ? filtered : filtered.slice(0, TOP_N);

  const healthRows = (['web_headers', 'dns', 'cloud_storage', 'network'] as ExposureCategory[]).map((cat) => {
    const val = summary?.score.breakdown[cat] ?? 0;
    const checked = Boolean(scanned && summary?.checkedCategories.includes(cat));
    const tone = val >= 80 ? 'approved' : val >= 50 ? 'hold' : 'redline';
    return { cat, val, checked, tone };
  });

  return (
    <PageLayout
      title="Exposure Analysis"
      subtitle="Discovery and risk scoring for the domains and servers you expose to the internet."
      fullWidth
      headerContent={
        <div role="status" className="inline-flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
          <span
            aria-hidden
            className={cn('h-2 w-2 shrink-0', loadFailed ? 'bg-redline' : lastUpdated ? 'bg-approved' : 'bg-muted-foreground')}
          />
          {loadFailed
            ? 'Could not load the latest data'
            : lastUpdated
              ? `Updated ${timeAgo(lastUpdated.toISOString())}`
              : 'Loading…'}
        </div>
      }
    >
      <div className="animate-sheet-in space-y-5">
        {/* ─── Overview: score, assets, open findings ───────────────────── */}
        <Panel bodyClassName="p-0">
          <div className="grid grid-cols-1 divide-y sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            <div className="p-4 sm:p-5">
              <h2><Caps>Exposure score</Caps></h2>
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <span className="font-mono text-5xl font-semibold leading-none tabular-nums">
                  <Figure value={scanned ? summary?.score.score ?? null : null} />
                </span>
                {scanned && summary && (
                  <Status tone={summary.score.score >= 80 ? 'approved' : summary.score.score >= 50 ? 'hold' : 'redline'}>
                    {summary.score.grade} · {summary.score.status}
                  </Status>
                )}
              </div>
              <p className="mt-3 text-[13px] text-muted-foreground">
                {summary && !scanned ? 'Not scanned yet · Run a scan to get a score' : 'Global score · all monitored assets'}
              </p>
            </div>

            <div className="p-4 sm:p-5">
              <h2><Caps>Assets you monitor</Caps></h2>
              <div className="mt-2 font-mono text-5xl font-semibold leading-none tabular-nums">
                <Figure value={summary?.assets.total ?? null} />
              </div>
              <p className="mt-3 font-mono text-[12px] text-muted-foreground">
                {summary
                  ? [count(summary.assets.domains, 'Domain'), count(summary.assets.ips, 'IP'), count(summary.assets.buckets, 'Bucket')].join(' · ')
                  : '–'}
              </p>
            </div>

            <div className="p-4 sm:p-5">
              <h2><Caps>Open findings</Caps></h2>
              <div className="mt-2 font-mono text-5xl font-semibold leading-none tabular-nums">
                <Figure value={summary?.openFindings.total ?? null} />
              </div>
              <p className="mt-3 font-mono text-[12px] text-muted-foreground">
                {summary
                  ? severityParts.map((part, i) => (
                      // A count never wraps away from its label
                      <React.Fragment key={part}>
                        {i > 0 && ' · '}
                        <span className="whitespace-nowrap">{part}</span>
                      </React.Fragment>
                    ))
                  : '–'}
              </p>
            </div>
          </div>
        </Panel>

        {/* ─── Chart + scan controls ─────────────────────────────────────── */}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <Panel
            title="Open findings over time"
            className="flex flex-col"
            bodyClassName="flex min-h-0 flex-1 flex-col"
            actions={
              <div role="group" aria-label="Time range" className="inline-flex rounded-sm border border-line-strong bg-card p-0.5">
                {TIME_RANGES.map((range) => (
                  <button
                    key={range}
                    type="button"
                    aria-pressed={timeRange === range}
                    onClick={() => setTimeRange(range)}
                    className={cn(
                      'h-7 min-w-9 rounded-sm px-2 font-mono text-[11px] uppercase transition-colors duration-150',
                      timeRange === range
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    {range}
                  </button>
                ))}
              </div>
            }
          >
            {summary ? (
              <OpenFindingsChart history={summary.history} range={timeRange} />
            ) : (
              <EmptySheet icon={LineChart} title={loadFailed ? 'Could not load findings.' : 'Loading…'} className="py-12" />
            )}
          </Panel>

          <div className="space-y-5">
            <Panel title="Manual scan" description="Checks web pages, certificates, DNS, email protection and storage buckets.">
              <div className="space-y-3">
                <div>
                  <Caps>Target</Caps>
                  <Popover open={targetOpen} onOpenChange={setTargetOpen}>
                    <PopoverTrigger asChild>
                      <Button variant="outline" aria-label="Choose a domain to scan" className="mt-1.5 w-full justify-between font-mono text-[13px]">
                        <span className="flex min-w-0 items-center gap-2">
                          <Globe className="text-muted-foreground" />
                          <span className="truncate">{selectedTarget || 'Choose a domain'}</span>
                        </span>
                        <ChevronDown className={cn('text-muted-foreground transition-transform', targetOpen && 'rotate-180')} />
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-1.5">
                      <div className="max-h-48 overflow-y-auto">
                        {domains.length === 0 && (
                          <p className="px-2 py-2 text-[13px] text-muted-foreground">No monitored domains yet. Add one below.</p>
                        )}
                        {domains.map((domain) => (
                          <div key={domain} className="flex items-center gap-1">
                            <button
                              type="button"
                              aria-current={domain === selectedTarget || undefined}
                              onClick={() => {
                                setSelectedTarget(domain);
                                setTargetOpen(false);
                              }}
                              className={cn(
                                'block min-w-0 flex-1 truncate rounded-sm px-2 py-1.5 text-left font-mono text-[12px] transition-colors duration-150 hover:bg-accent',
                                domain === selectedTarget && 'bg-accent',
                              )}
                            >
                              {domain}
                            </button>
                            <button
                              type="button"
                              aria-label={`Stop watching ${domain}`}
                              onClick={() => handleRemoveDomain(domain)}
                              className="grid h-7 w-7 shrink-0 place-items-center rounded-sm text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                      <form onSubmit={handleAddDomain} className="mt-1.5 flex gap-1.5 border-t pt-1.5">
                        <Input
                          value={newDomain}
                          onChange={(e) => setNewDomain(e.target.value)}
                          placeholder="yourcompany.com"
                          aria-label="Domain to scan"
                          className="h-8 min-w-0 flex-1 font-mono text-[12px]"
                        />
                        <Button type="submit" size="sm">Use</Button>
                      </form>
                    </PopoverContent>
                  </Popover>
                </div>
                <Button onClick={handleRunScan} disabled={scanning || !selectedTarget} className="w-full">
                  {scanning && <RefreshCw className="animate-spin" />}
                  {scanning ? 'Scanning…' : 'Run full scan'}
                </Button>
                <Button variant="outline" onClick={() => navigate('/settings')} className="w-full">
                  <Wallet className="text-muted-foreground" />
                  Connect integration
                </Button>
              </div>
            </Panel>

            {/* Category health (live, from the real score breakdown) */}
            <Panel
              title="Attack surface health"
              description={scanned ? `${summary?.score.score}% overall` : summary ? 'Not scanned yet' : loadFailed ? 'Could not load.' : 'Loading…'}
              bodyClassName="p-0"
            >
              <ul>
                {healthRows.map(({ cat, val, checked, tone }) => (
                  <li key={cat} className="border-b px-4 py-2.5 last:border-b-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-sm">{CATEGORY_LABEL[cat]}</span>
                      <span className={cn('font-mono text-[12px]', checked ? (tone === 'approved' ? 'text-approved' : tone === 'hold' ? 'text-hold' : 'text-redline') : 'text-muted-foreground')}>
                        {checked ? `${val}%` : scanned ? 'Not checked' : '–'}
                      </span>
                    </div>
                    <div
                      className={cn('mt-1.5 h-2 border', checked ? 'border-line-strong' : 'border-dashed border-line-strong')}
                      aria-hidden
                    >
                      {checked && (
                        <div
                          className={cn('h-full', tone === 'approved' ? 'bg-approved' : tone === 'hold' ? 'bg-hold-mark' : 'bg-redline')}
                          style={{ width: `${Math.max(0, Math.min(100, val))}%` }}
                        />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>
        </div>

        {/* ─── Exposed assets: ruled schedule ────────────────────────────── */}
        <Panel
          title="Top exposed assets"
          description="Open findings, worst first. Score impact is what each one takes off the score of its asset."
          bodyClassName="p-0"
        >
          <Tabs
            value={filter}
            onValueChange={(v) => {
              setFilter(v as Filter);
              setShowAll(false);
              setExpandedId(null);
            }}
          >
            <div className="overflow-x-auto">
              <TabsList className="h-10 w-full justify-start px-3">
                {FILTERS.map((f) => (
                  <TabsTrigger key={f} value={f} aria-controls={undefined /* a filter: no panel to point at */}>
                    {f === 'all' ? 'All' : SEVERITY_STYLES[f].label}
                    <span className="font-mono text-[11px] text-muted-foreground">{filterCounts[f]}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
          </Tabs>

          {!loading && !loadFailed && filtered.length === 0 ? (
            <div className="p-4">
              <EmptySheet icon={ShieldCheck} title={scanned ? (filter === 'all' ? 'No open findings.' : `No ${SEVERITY_STYLES[filter].label.toLowerCase()} findings.`) : 'Nothing scanned yet.'}>
                {scanned ? null : 'Run a scan to discover exposed assets.'}
              </EmptySheet>
            </div>
          ) : (
            <Table className="min-w-[760px]">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-4">Asset</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Severity</TableHead>
                  <TableHead className="whitespace-nowrap">Score impact</TableHead>
                  <TableHead>Detected</TableHead>
                  <TableHead className="px-4 text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleFindings.map((finding) => {
                  const status = SEVERITY_STYLES[finding.severity];
                  const Icon = CATEGORY_ICON[finding.category] ?? ShieldAlert;
                  const expanded = expandedId === finding.id;
                  const weight = SEVERITY_WEIGHT[finding.severity];
                  return (
                    <React.Fragment key={finding.id}>
                      <TableRow data-state={expanded ? 'selected' : undefined}>
                        <TableCell className="px-4 py-2.5">
                          <div className="flex items-center gap-3">
                            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border bg-background text-muted-foreground">
                              <Icon className="h-4 w-4" />
                            </span>
                            <div className="min-w-0">
                              <p className="truncate font-mono text-[12px] font-medium">{finding.asset_value}</p>
                              <p className="truncate text-[13px] text-muted-foreground">{finding.title}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap py-2.5 text-[13px] text-muted-foreground">{CATEGORY_LABEL[finding.category] ?? finding.category}</TableCell>
                        <TableCell className="py-2.5">
                          <Status tone={status.tone}>{status.label}</Status>
                        </TableCell>
                        <TableCell className="py-2.5">
                          <span className={cn('font-mono text-[13px] font-semibold tabular-nums', weightTone(weight))}>
                            {weight ? `-${weight}` : '0'}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap py-2.5 font-mono text-[12px] text-muted-foreground">
                          {timeAgo(finding.created_at)}
                        </TableCell>
                        <TableCell className="px-4 py-2.5 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setExpandedId(expanded ? null : finding.id)}
                            aria-expanded={expanded}
                          >
                            {expanded ? 'Hide fix' : 'How to fix'}
                            <ChevronDown className={cn('transition-transform duration-150', expanded && 'rotate-180')} />
                          </Button>
                        </TableCell>
                      </TableRow>
                      {expanded && (
                        <TableRow className="bg-secondary/50 hover:bg-secondary/50">
                          <TableCell colSpan={6} className="px-4 py-4">
                            {/* Sticky so the text stays on screen when a phone scrolls the wide table sideways */}
                            <div className="sticky left-4 grid w-[min(calc(100vw-4.5rem),44rem)] gap-4 md:w-[min(calc(100vw-20rem),44rem)] md:grid-cols-2">
                              <div>
                                <Caps>Description</Caps>
                                <p className="mt-1.5 text-sm">{finding.description || 'No description recorded.'}</p>
                              </div>
                              {finding.remediation && (
                                <div>
                                  <Caps>How to fix</Caps>
                                  <p className="mt-1.5 border-l-2 border-foreground pl-3 text-sm">{finding.remediation}</p>
                                </div>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </React.Fragment>
                  );
                })}
              </TableBody>
            </Table>
          )}

          {filtered.length > TOP_N && (
            <div className="flex items-center justify-between gap-3 border-t px-4 py-2.5">
              <span className="font-mono text-[12px] text-muted-foreground">
                {visibleFindings.length} of {filtered.length}
              </span>
              <Button variant="outline" size="sm" onClick={() => setShowAll((v) => !v)}>
                {showAll ? `Show top ${TOP_N}` : `Show all ${filtered.length}`}
              </Button>
            </div>
          )}
        </Panel>
      </div>
    </PageLayout>
  );
};

export default ExposureAnalysis;
