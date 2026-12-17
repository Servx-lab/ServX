import React, { useEffect, useMemo, useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PageLayout } from '@/components/layout/PageLayout';
import { openFindingsTrend, type FindingSpan } from '@/features/exposure/trend';
import apiClient from '@/lib/apiClient';
import {
  ShieldAlert,
  Globe,
  Server,
  Cloud,
  ChevronDown,
  ArrowDownUp,
  Lock,
  KeyRound,
  Wallet,
  RefreshCw,
} from 'lucide-react';

// ─── Types ──────────────────────────────────────────────────────────────────

type TimeRange = '1h' | '24h' | '1w' | '1m' | '6m' | '1y';
type AssetStatus = 'critical' | 'warning' | 'info';
type ExposureCategory = 'network' | 'cloud_storage' | 'dns' | 'iam' | 'web_headers';
type ExposureSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';

/** Real shape returned by GET /api/exposure/summary */
interface ExposureSummary {
  score: { score: number; grade: string; status: string; breakdown: Record<ExposureCategory, number> };
  assets: { total: number; domains: number; ips: number; buckets: number };
  criticalFindings: number;
  openFindings: { total: number; bySeverity: Partial<Record<ExposureSeverity, number>> };
  checkedCategories: ExposureCategory[];
  history: FindingSpan[];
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

// Mirrors the server-side SEVERITY_WEIGHT scale in apps/api/.../exposure/service.ts
// so the "Score Impact" column reflects the same weights actually used to compute the score.
const SEVERITY_WEIGHT: Record<ExposureSeverity, number> = {
  CRITICAL: 30, HIGH: 18, MEDIUM: 8, LOW: 3, INFO: 0,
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
  dns: 'DNS',
  iam: 'IAM',
  web_headers: 'Web Headers',
};

function severityToStatus(severity: ExposureSeverity): AssetStatus {
  if (severity === 'CRITICAL' || severity === 'HIGH') return 'critical';
  if (severity === 'MEDIUM' || severity === 'LOW') return 'warning';
  return 'info';
}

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

const STATUS_STYLES: Record<AssetStatus, { badge: string; dot: string; label: string }> = {
  critical: { badge: 'bg-red-50 text-[#EF4444] border-red-100', dot: 'bg-[#EF4444]', label: 'Critical' },
  warning: { badge: 'bg-amber-50 text-[#B45309] border-amber-100', dot: 'bg-[#F59E0B]', label: 'Warning' },
  info: { badge: 'bg-cyan-50 text-[#00C2CB] border-cyan-100', dot: 'bg-[#00C2CB]', label: 'Info' },
};

// ─── Open findings over time ─────────────────────────────────────────────────

const OpenFindingsChart: React.FC<{ history: FindingSpan[]; range: TimeRange }> = ({ history, range }) => {
  const points = useMemo(() => openFindingsTrend(history, RANGE_MS[range], Date.now()), [history, range]);

  if (!points.length) {
    return (
      <div className="flex h-[280px] items-center justify-center text-sm font-medium text-slate-400">
        No findings recorded yet.
      </div>
    );
  }

  const spansDays = points[points.length - 1].time - points[0].time > 2 * DAY_MS;
  const tick = (time: number) =>
    new Date(time).toLocaleString('en-US', spansDays ? { month: 'short', day: 'numeric' } : { hour: 'numeric', minute: '2-digit' });

  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={points} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <CartesianGrid stroke="#e2e8f0" vertical={false} />
          <XAxis
            dataKey="time"
            type="number"
            domain={['dataMin', 'dataMax']}
            tickFormatter={tick}
            minTickGap={48}
            stroke="#64748b"
            fontSize={11}
            tickLine={false}
            axisLine={false}
          />
          <YAxis allowDecimals={false} stroke="#64748b" fontSize={11} tickLine={false} axisLine={false} />
          <Tooltip
            labelFormatter={(time) =>
              new Date(Number(time)).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
            }
            contentStyle={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px' }}
            itemStyle={{ color: '#0f172a' }}
          />
          <Area
            type="stepAfter"
            dataKey="open"
            name="Open findings"
            stroke="#00A5AD"
            strokeWidth={2}
            fill="#00C2CB"
            fillOpacity={0.12}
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
  const [targetOpen, setTargetOpen] = useState(false);
  const [domains, setDomains] = useState<string[]>([]);
  const [selectedTarget, setSelectedTarget] = useState('');
  const [newDomain, setNewDomain] = useState('');

  const [summary, setSummary] = useState<ExposureSummary | null>(null);
  const [findings, setFindings] = useState<FindingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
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

  const handleRunScan = async () => {
    setScanning(true);
    try {
      await apiClient.post('/exposure/scan', { domain: selectedTarget });
      await fetchLiveData(true);
    } catch (err: any) {
      console.error('[ExposureAnalysis] Scan failed:', err);
      toast.error(err.response?.data?.message || 'Scan failed. Please try again.');
    } finally {
      setScanning(false);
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
  const criticalCount = (bySeverity.CRITICAL ?? 0) + (bySeverity.HIGH ?? 0);
  const warningCount = (bySeverity.MEDIUM ?? 0) + (bySeverity.LOW ?? 0);
  const infoCount = bySeverity.INFO ?? 0;

  const topFindings = useMemo(
    () =>
      [...findings]
        .sort((a, b) => SEVERITY_WEIGHT[b.severity] - SEVERITY_WEIGHT[a.severity])
        .slice(0, 8),
    [findings]
  );

  return (
    <PageLayout
      title="Exposure Analysis"
      subtitle="Discovery and risk scoring for the domains and servers you expose to the internet."
      fullWidth
      headerContent={
        <div className="flex items-center gap-2 px-3 py-1 bg-white border border-slate-200 rounded-full shadow-sm w-fit">
          <span className={`h-1.5 w-1.5 rounded-full ${loadFailed ? 'bg-[#EF4444]' : 'bg-[#00C2CB] animate-pulse'}`} />
          <span className="text-[10px] font-black uppercase tracking-widest text-slate-500">
            {loadFailed
              ? 'Could not load the latest data'
              : lastUpdated
                ? `Updated ${timeAgo(lastUpdated.toISOString())}`
                : 'Loading…'}
          </span>
        </div>
      }
    >
      <div className="space-y-8">
        {/* ─── Hero Section: Chart + Action Panel ───────────────────────── */}
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 items-start">
          {/* Left: Score + Chart */}
          <div className="rounded-3xl border border-slate-100 bg-white p-6 shadow-md">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              {/* Target selector */}
              <div className="relative">
                <button
                  onClick={() => setTargetOpen(!targetOpen)}
                  className="flex items-center gap-2 px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl hover:border-[#00C2CB]/50 transition-all"
                >
                  <Globe className="h-3.5 w-3.5 text-[#00C2CB]" />
                  <span className="text-xs font-bold text-slate-700">{selectedTarget || 'Choose a domain'}</span>
                  <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform ${targetOpen ? 'rotate-180' : ''}`} />
                </button>
                {targetOpen && (
                  <div className="absolute top-[calc(100%+8px)] left-0 w-56 bg-white border border-slate-200 rounded-xl shadow-xl p-1.5 z-30">
                    <div className="max-h-48 overflow-y-auto">
                      {domains.map((domain) => (
                        <button
                          key={domain}
                          onClick={() => {
                            setSelectedTarget(domain);
                            setTargetOpen(false);
                          }}
                          className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 transition-colors text-xs font-bold text-slate-800 truncate"
                        >
                          {domain}
                        </button>
                      ))}
                    </div>
                    <form onSubmit={handleAddDomain} className="flex gap-1.5 p-1.5">
                      <input
                        value={newDomain}
                        onChange={(e) => setNewDomain(e.target.value)}
                        placeholder="yourcompany.com"
                        aria-label="Domain to scan"
                        className="min-w-0 flex-1 px-2 py-1.5 text-xs text-slate-800 border border-slate-200 rounded-lg focus:outline-none focus:border-[#00C2CB]"
                      />
                      <button type="submit" className="px-2.5 py-1.5 text-xs font-bold text-white bg-slate-900 rounded-lg">
                        Use
                      </button>
                    </form>
                  </div>
                )}
              </div>

              {/* Time range tabs */}
              <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-xl p-1">
                {TIME_RANGES.map((range) => (
                  <button
                    key={range}
                    onClick={() => setTimeRange(range)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold uppercase transition-all ${
                      timeRange === range
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-400 hover:text-slate-600'
                    }`}
                  >
                    {range}
                  </button>
                ))}
              </div>
            </div>

            {/* Score + change (live) */}
            <div className="flex items-end gap-3 mb-2">
              <span className="text-5xl font-black text-slate-900 leading-none tabular-nums">
                {scanned ? summary?.score.score : '—'}
              </span>
              {scanned && summary && (
                <span
                  className={`text-sm font-bold mb-1.5 px-2 py-0.5 rounded-lg ${
                    summary.score.score >= 70 ? 'text-emerald-600 bg-emerald-50' : 'text-[#EF4444] bg-red-50'
                  }`}
                >
                  {summary.score.grade} · {summary.score.status}
                </span>
              )}
            </div>
            <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wide mb-6">
              {summary && !scanned ? 'Not scanned yet · Run a scan to get a score' : 'Global Exposure Score · All monitored assets'}
            </p>

            <h2 className="text-xs font-bold text-slate-600 mb-3">Open findings over time</h2>
            {summary ? (
              <OpenFindingsChart history={summary.history} range={timeRange} />
            ) : (
              <div className="flex h-[280px] items-center justify-center text-sm font-medium text-slate-400">
                {loadFailed ? 'Could not load findings.' : 'Loading…'}
              </div>
            )}
          </div>

          {/* Right: Action Panel */}
          <div className="flex flex-col gap-4">
            {/* Assets Monitored card (live) */}
            <div className="relative rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-full bg-cyan-50 flex items-center justify-center">
                    <Globe className="h-4 w-4 text-[#00C2CB]" />
                  </div>
                  <span className="text-sm font-bold text-slate-800">Assets</span>
                </div>
                <span className="text-[10px] font-bold text-slate-400 uppercase">You Monitor</span>
              </div>
              <div className="flex items-end justify-between">
                <span className="text-3xl font-black text-slate-900 tabular-nums">
                  {summary?.assets.total ?? '—'}
                </span>
                <div className="text-right">
                  <p className="text-[9px] font-bold text-slate-400 uppercase">Breakdown</p>
                  <p className="text-[10px] font-medium text-slate-500">
                    {summary ? `${summary.assets.domains} Domains · ${summary.assets.ips} IPs · ${summary.assets.buckets} Buckets` : '—'}
                  </p>
                </div>
              </div>
            </div>

            {/* Swap divider */}
            <div className="flex justify-center -my-6 z-10">
              <div className="h-8 w-8 rounded-full bg-white border border-slate-200 shadow-sm flex items-center justify-center">
                <ArrowDownUp className="h-3.5 w-3.5 text-slate-400" />
              </div>
            </div>

            {/* Open Findings card (live) */}
            <div className="relative rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2.5">
                  <div className="h-8 w-8 rounded-full bg-red-50 flex items-center justify-center">
                    <ShieldAlert className="h-4 w-4 text-[#EF4444]" />
                  </div>
                  <span className="text-sm font-bold text-slate-800">Findings</span>
                </div>
                <span className="text-[10px] font-bold text-slate-400 uppercase">You Remediate</span>
              </div>
              <div className="flex items-end justify-between">
                <span className="text-3xl font-black text-slate-900 tabular-nums">{summary?.openFindings.total ?? '—'}</span>
                <div className="text-right">
                  <p className="text-[9px] font-bold text-slate-400 uppercase">Breakdown</p>
                  <p className="text-[10px] font-medium text-slate-500">
                    {summary ? `${criticalCount} Critical · ${warningCount} Warning · ${infoCount} Info` : '—'}
                  </p>
                </div>
              </div>
            </div>

            {/* CTAs */}
            <button
              onClick={handleRunScan}
              disabled={scanning || !selectedTarget}
              className="w-full py-3.5 rounded-xl bg-[#00C2CB] text-white text-sm font-black uppercase tracking-wide shadow-md hover:shadow-lg hover:brightness-105 transition-all duration-300 flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {scanning && <RefreshCw className="h-4 w-4 animate-spin" />}
              {scanning ? 'Scanning…' : 'Run Full Scan'}
            </button>
            <button
              onClick={() => navigate('/settings')}
              className="w-full py-3.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-bold uppercase tracking-wide hover:border-[#00C2CB]/50 transition-all duration-300 flex items-center justify-center gap-2"
            >
              <Wallet className="h-4 w-4 text-slate-400" />
              Connect Integration
            </button>

            {/* Category health panel (live, from real score breakdown) */}
            <div className="rounded-2xl bg-gradient-to-br from-[#00C2CB]/10 via-[#6C63FF]/10 to-white border border-slate-100 p-5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mb-1">
                Attack Surface Health
              </p>
              <p className="text-2xl font-black text-slate-900 mb-4">
                {scanned ? `${summary?.score.score}%` : '—'} <span className="text-xs font-bold text-slate-400">overall</span>
              </p>
              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-slate-200/70">
                {(['network', 'cloud_storage', 'web_headers'] as ExposureCategory[]).map((cat) => {
                  const val = summary?.score.breakdown[cat] ?? 0;
                  const checked = scanned && summary?.checkedCategories.includes(cat);
                  const color = !checked ? '#94A3B8' : val >= 80 ? '#10B981' : val >= 50 ? '#F59E0B' : '#EF4444';
                  return (
                    <div key={cat}>
                      <p className="text-[9px] font-bold text-slate-400 uppercase tracking-wide">{CATEGORY_LABEL[cat]}</p>
                      <p className="text-sm font-black" style={{ color }}>
                        {checked ? `${val}%` : scanned ? 'Not checked' : '—'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* ─── Bottom Section: Top Exposed Assets Table ─────────────────── */}
        <div className="rounded-3xl border border-slate-100 bg-white overflow-hidden shadow-md">
          <div className="px-6 py-5 border-b border-slate-100">
            <h2 className="text-xs font-black uppercase tracking-[0.2em] text-slate-900">
              Top Exposed Assets
            </h2>
          </div>
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50">
                <th className="px-6 py-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Asset</th>
                <th className="px-6 py-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Category</th>
                <th className="px-6 py-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Status</th>
                <th className="px-6 py-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Score Impact</th>
                <th className="px-6 py-3 text-[10px] font-black text-slate-400 uppercase tracking-widest">Detected</th>
                <th className="px-6 py-3 text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {!loading && !loadFailed && topFindings.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-sm font-medium text-slate-300">
                    {scanned ? 'No open findings.' : 'Nothing scanned yet. Run a scan to discover exposed assets.'}
                  </td>
                </tr>
              )}
              {topFindings.map((finding) => {
                const status = severityToStatus(finding.severity);
                const style = STATUS_STYLES[status];
                const Icon = CATEGORY_ICON[finding.category];
                const expanded = expandedId === finding.id;
                return (
                  <React.Fragment key={finding.id}>
                  <motion.tr
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="hover:bg-slate-50 transition-colors group"
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="h-8 w-8 rounded-lg bg-slate-50 border border-slate-100 flex items-center justify-center shrink-0">
                          <Icon className="h-3.5 w-3.5 text-slate-500" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900 font-mono">{finding.asset_value}</p>
                          <p className="text-[10px] text-slate-400">{finding.title}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 text-xs font-medium text-slate-500">{CATEGORY_LABEL[finding.category]}</td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[9px] font-black uppercase tracking-wider ${style.badge}`}>
                        <span className={`h-1 w-1 rounded-full ${style.dot}`} />
                        {style.label}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <span
                        className="text-sm font-black tabular-nums"
                        style={{ color: SEVERITY_WEIGHT[finding.severity] >= 18 ? '#EF4444' : SEVERITY_WEIGHT[finding.severity] >= 8 ? '#F59E0B' : '#10B981' }}
                      >
                        -{SEVERITY_WEIGHT[finding.severity]}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-xs font-medium text-slate-400">{timeAgo(finding.created_at)}</td>
                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => setExpandedId(expanded ? null : finding.id)}
                        aria-expanded={expanded}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-600 text-[10px] font-bold uppercase tracking-wide hover:border-[#00C2CB]/50 transition-all"
                      >
                        {expanded ? 'Hide fix' : 'How to fix'}
                        <ChevronDown className={`h-3 w-3 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                      </button>
                    </td>
                  </motion.tr>
                  {expanded && (
                    <tr className="bg-slate-50/60">
                      <td colSpan={6} className="px-6 py-4 text-sm text-slate-600 space-y-2">
                        <p>{finding.description || 'No description recorded.'}</p>
                        {finding.remediation && (
                          <p>
                            <span className="font-bold text-slate-800">How to fix: </span>
                            {finding.remediation}
                          </p>
                        )}
                      </td>
                    </tr>
                  )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </PageLayout>
  );
};

export default ExposureAnalysis;
