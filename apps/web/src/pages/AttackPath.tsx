import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  ClipboardCopy,
  Copy,
  Crosshair,
  FileWarning,
  Github,
  Loader2,
  Route,
  Scan,
  Search,
  Shield,
  ShieldCheck,
  X,
} from "lucide-react";
import apiClient from "@/lib/apiClient";
import { supabase } from "@/lib/supabase";
import { getDeviceUUID } from "@/lib/deviceUtils";
import { cn } from "@/lib/utils";
import { useAuth } from "@/features/auth/AuthContext";
import { PageLayout } from "@/components/layout/PageLayout";
import { Caps, EmptySheet, Panel, Status, toneFor, toneText } from "@/components/drawing";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

/* ─── Interfaces ─── */

interface RepoSummary {
  id: number;
  name: string;
  full_name: string;
  language: string | null;
}

interface Vulnerability {
  id: string;
  severity: "critical" | "high" | "medium" | "low";
  title: string;
  detail: string;
  file?: string;
  source?: string;
}

interface ToolStatus {
  tool: string;
  status: "ran" | "skipped" | "failed";
  findingsCount: number;
  error?: string | null;
}

interface AttackPathCandidate {
  id: string;
  route: string;
  routeFile: string;
  authBoundary: "present" | "not_detected";
  findingId: string;
  findingTitle: string;
  findingFile?: string;
  severity: Vulnerability["severity"];
  confidence: "partial";
  note: string;
}

type ScanLifecycle = "idle" | "warming" | "queued" | "running" | "completed" | "cancelled" | "failed";

interface ScanJob {
  jobId: string;
  repoFullName: string;
  status: string;
  progressPct: number;
  phaseMessage: string;
  queuePosition: number;
  queueReason: string;
  lastError: string;
  quotaRemaining?: number;
  toolStatuses: ToolStatus[];
  scanMetrics?: Record<string, unknown>;
  createdAt?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  updatedAt?: string | null;
}

interface ScanAllowance {
  limit: number;
  used: number;
  remaining: number;
  resetAt: string | null;
}

/** Findings grouped by rule title */
interface FindingGroup {
  ruleTitle: string;
  severity: Vulnerability["severity"];
  source?: string;
  instances: Vulnerability[];
}

/* ─── Constants ─── */

const ACTIVE_JOB_STORAGE_KEY = "servx_attack_paths_active_job";
const LAST_JOB_STORAGE_KEY = "servx_attack_paths_last_job";

const STAGES = [
  { id: "queued", label: "Queue", detail: "Waiting for the shared executor" },
  { id: "repository", label: "Repository", detail: "Preparing the authorized source" },
  { id: "secrets", label: "Secrets", detail: "Checking source and history" },
  { id: "code", label: "Code", detail: "Applying source-security rules" },
  { id: "dependencies", label: "Dependencies & IaC", detail: "Checking packages and configuration" },
  { id: "inventory", label: "Inventory", detail: "Building the software inventory" },
  { id: "report", label: "Report", detail: "Normalizing evidence for review" },
] as const;

// The scanner behind each stage, so a finished scan does not tick a check that was skipped
const STAGE_TOOL: Record<string, string> = { secrets: "gitleaks", code: "semgrep", dependencies: "trivy", inventory: "syft" };

// Live-site scanners are always skipped in a repository scan, so only a failure or a missing stage is a gap
function hasGaps(tools: ToolStatus[] = []): boolean {
  return tools.some((t) => t.status === "failed" || (t.status !== "ran" && Object.values(STAGE_TOOL).includes(t.tool)));
}

/* ─── Normalizers ─── */

function normalizeSeverity(value: unknown): Vulnerability["severity"] {
  const upper = String(value || "").toUpperCase();
  if (upper === "CRITICAL") return "critical";
  if (upper === "HIGH") return "high";
  if (upper === "MODERATE" || upper === "MEDIUM") return "medium";
  return "low";
}

function normalizeFindings(input: unknown): Vulnerability[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((item, index) => {
      const row = item as Record<string, unknown>;
      return {
        id: String(row.id || row.findingId || `finding-${index + 1}`),
        severity: normalizeSeverity(row.severity),
        title: String(row.title || row.packageName || `Finding ${index + 1}`).trim(),
        detail: String(row.detail || row.summary || row.advisorySummary || "Security issue detected during scan.").trim(),
        file: typeof row.file === "string" ? row.file : undefined,
        source: typeof row.source === "string" ? row.source : undefined,
      } satisfies Vulnerability;
    })
    .filter((finding) => finding.title.length > 0);
}

function normalizeToolStatuses(input: unknown): ToolStatus[] {
  if (!Array.isArray(input)) return [];
  return input.map((item) => {
    const row = item as Record<string, unknown>;
    const rawStatus = String(row.status || "skipped");
    return {
      tool: String(row.tool || "unknown"),
      status: rawStatus === "ran" || rawStatus === "failed" ? rawStatus : "skipped",
      findingsCount: Number(row.findingsCount || 0),
      error: row.error ? String(row.error) : null,
    } satisfies ToolStatus;
  });
}

function normalizeAttackPathCandidates(input: unknown): AttackPathCandidate[] {
  if (!Array.isArray(input)) return [];
  return input.map((item, index) => {
    const row = item as Record<string, unknown>;
    return {
      id: String(row.id || `candidate-${index + 1}`),
      route: String(row.route || "unknown route"),
      routeFile: String(row.routeFile || "repository source"),
      authBoundary: row.authBoundary === "present" ? "present" : "not_detected",
      findingId: String(row.findingId || ""),
      findingTitle: String(row.findingTitle || "Source finding"),
      findingFile: typeof row.findingFile === "string" ? row.findingFile : undefined,
      severity: normalizeSeverity(row.severity),
      confidence: "partial",
      note: String(row.note || "Source-local candidate; reachability and deployment exposure are not verified."),
    } satisfies AttackPathCandidate;
  });
}

function normalizeScanAllowance(input: unknown): ScanAllowance | null {
  if (!input || typeof input !== "object") return null;
  const row = input as Record<string, unknown>;
  const remaining = Number(row.remaining);
  if (!Number.isFinite(remaining)) return null;
  const limit = Number(row.limit);
  const used = Number(row.used);
  return {
    limit: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 3,
    used: Number.isFinite(used) && used >= 0 ? Math.floor(used) : 0,
    remaining: Math.max(0, Math.floor(remaining)),
    resetAt: typeof row.resetAt === "string" ? row.resetAt : null,
  };
}

/* ─── Lifecycle helpers ─── */

function lifecycleForStatus(status: string): ScanLifecycle {
  if (status === "completed") return "completed";
  if (status === "cancelled") return "cancelled";
  if (status === "failed") return "failed";
  if (status === "warming" || status === "retrying") return "warming";
  if (status === "queued") return "queued";
  return "running";
}

function isTerminal(status: string): boolean {
  return ["completed", "cancelled", "failed"].includes(status);
}

function activeStageIndex(job: ScanJob | null): number {
  if (!job) return -1;
  if (job.status === "completed") return STAGES.length - 1;
  if (["warming", "queued", "retrying"].includes(job.status)) return 0;
  const message = job.phaseMessage.toLowerCase();
  if (message.includes("secret")) return 2;
  if (message.includes("semgrep") || message.includes("source code")) return 3;
  if (message.includes("dependenc") || message.includes("infrastructure") || message.includes("configuration")) return 4;
  if (message.includes("inventory") || message.includes("sbom")) return 5;
  if (message.includes("normalizing") || message.includes("report")) return 6;
  if (job.progressPct < 20) return 1;
  if (job.progressPct < 40) return 2;
  if (job.progressPct < 55) return 3;
  if (job.progressPct < 65) return 4;
  if (job.progressPct < 85) return 5;
  return 6;
}

/* ─── Format helpers ─── */

function formatDuration(value: unknown): string | null {
  const milliseconds = Number(value);
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return null;
  const seconds = Math.round(milliseconds / 1000);
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes}m ${seconds % 60}s` : `${seconds}s`;
}

function formatTimestamp(value: unknown): string | null {
  if (!value) return null;
  const date = new Date(String(value));
  if (isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatRelativeTime(value: unknown): string | null {
  if (!value) return null;
  const date = new Date(String(value));
  if (isNaN(date.getTime())) return null;
  const diffMs = Date.now() - date.getTime();
  if (diffMs < 0) return "just now";
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return "just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays}d ago`;
}

function formatTimeUntil(value: unknown): string | null {
  if (!value) return null;
  const date = new Date(String(value));
  if (isNaN(date.getTime())) return null;
  const diffMs = date.getTime() - Date.now();
  if (diffMs <= 0) return "shortly";
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `in ${diffMin}m`;
  const diffHours = Math.floor(diffMin / 60);
  const remMin = diffMin % 60;
  return `in ${diffHours}h ${remMin}m`;
}

function streamUrl(jobId: string): string {
  const baseUrl = String(apiClient.defaults.baseURL || "").replace(/\/+$/, "");
  return `${baseUrl}/attack-paths/jobs/${jobId}/stream`;
}

function remediationFor(finding: Vulnerability): string {
  const source = String(finding.source || "").toLowerCase();
  if (source.includes("package") || source.includes("github_security")) return "Upgrade to a patched version, review the advisory, and rerun the scan.";
  if (source.includes("secret")) return "Rotate the credential, remove it from source, and rerun the scan to confirm the finding closes.";
  if (source.includes("sast")) return "Replace the unsafe pattern, validate untrusted input, and add a regression test.";
  if (source.includes("iac")) return "Restrict the configuration, apply least privilege, and rerun the scan.";
  return "Review the evidence in context, apply a targeted fix, and rerun the scan.";
}

type Tone = ReturnType<typeof toneFor>;

const TONE_BG: Record<Tone, string> = {
  redline: "bg-redline",
  hold: "bg-hold",
  approved: "bg-approved",
  note: "bg-note",
  neutral: "bg-muted-foreground",
};

// Stage markers and notices: a markup tone as a frame, never colour alone (each carries a word or icon)
const TONE_MARK: Record<Tone, string> = {
  redline: "border-redline bg-redline/10 text-redline",
  hold: "border-hold bg-hold/10 text-hold",
  approved: "border-approved bg-approved/10 text-approved",
  note: "border-note bg-note/10 text-note",
  neutral: "border-line-strong bg-secondary text-muted-foreground",
};

const TONE_BOX: Record<Tone, string> = {
  redline: "border-redline/50 bg-redline/10",
  hold: "border-hold/50 bg-hold/10",
  approved: "border-approved/50 bg-approved/10",
  note: "border-note/50 bg-note/10",
  neutral: "border-border bg-secondary",
};

function sevTone(severity: Vulnerability["severity"]): Tone {
  return toneFor(severity);
}

function sourceLabel(source?: string): string {
  return source ? source.replace(/_/g, " ") : "repository evidence";
}

/** Derive a domain tab key from the raw finding source string */
function sourceDomain(source?: string): string {
  const s = (source || "").toLowerCase();
  if (s.includes("secret")) return "secrets";
  if (s.includes("sast") || s.includes("semgrep")) return "sast";
  if (s.includes("package") || s.includes("depend") || s.includes("github_security")) return "deps";
  if (s.includes("iac") || s.includes("cspm") || s.includes("trivy") || s.includes("config")) return "cspm";
  return "other";
}

const DOMAIN_LABELS: Record<string, string> = {
  secrets: "Secrets",
  sast: "SAST",
  deps: "Dependencies",
  cspm: "Config & IaC",
  other: "Other",
};

/* ─── Group findings by rule title ─── */

function groupFindingsByRule(findings: Vulnerability[]): FindingGroup[] {
  const map = new Map<string, FindingGroup>();
  for (const f of findings) {
    const key = `${f.title}::${f.severity}::${f.source || ""}`;
    const existing = map.get(key);
    if (existing) {
      existing.instances.push(f);
    } else {
      map.set(key, { ruleTitle: f.title, severity: f.severity, source: f.source, instances: [f] });
    }
  }
  // Sort: critical first, then high, medium, low; within same severity, more instances first
  const order: Record<string, number> = { critical: 0, high: 1, medium: 2, low: 3 };
  return [...map.values()].sort((a, b) => (order[a.severity] ?? 3) - (order[b.severity] ?? 3) || b.instances.length - a.instances.length);
}

/* ═══════════════════════════════════════════════════════════════════
   SUB-COMPONENTS
   ═══════════════════════════════════════════════════════════════════ */

/* ─── RepoSelect ─── */

const RepoSelect = ({
  repos,
  selectedRepo,
  disabled,
  onSelect,
}: {
  repos: RepoSummary[];
  selectedRepo: RepoSummary | null;
  disabled: boolean;
  onSelect: (repo: RepoSummary) => void;
}) => {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  useEffect(() => {
    if (open) {
      setTimeout(() => searchInputRef.current?.focus(), 50);
    } else {
      setSearchQuery("");
    }
  }, [open]);

  const filteredRepos = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return repos;
    return repos.filter(
      (repo) =>
        repo.full_name.toLowerCase().includes(query) ||
        repo.name.toLowerCase().includes(query) ||
        (repo.language && repo.language.toLowerCase().includes(query))
    );
  }, [repos, searchQuery]);

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls="attack-paths-repositories"
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        className="flex h-10 w-full items-center justify-between gap-3 rounded-md border border-input bg-card px-3 text-left text-sm transition-colors duration-150 hover:border-foreground disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Github className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className={cn("truncate font-medium", !selectedRepo && "text-muted-foreground")}>{selectedRepo?.full_name || "Select repository"}</span>
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150", open && "rotate-180")} />
      </button>
      {open && (
        <div id="attack-paths-repositories" role="listbox" className="absolute z-30 mt-1 flex max-h-80 w-full min-w-[min(280px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-md border border-line-strong bg-popover text-popover-foreground shadow-float">
          <div className="border-b p-2">
            <div className="relative flex items-center">
              <Search className="absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search repository or language..."
                aria-label="Search repositories"
                className="h-8 w-full rounded-sm border border-input bg-card pl-8 pr-7 text-[13px] outline-none placeholder:text-muted-foreground focus:border-foreground"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-1.5 grid h-5 w-5 place-items-center rounded-sm text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
          <div className="max-h-60 overflow-y-auto p-1">
            {filteredRepos.length === 0 ? (
              <p className="px-3 py-4 text-center text-[13px] text-muted-foreground">
                {repos.length === 0 ? "No connected repositories found." : `No repositories matching "${searchQuery}".`}
              </p>
            ) : (
              filteredRepos.map((repo) => (
                <button
                  key={repo.id}
                  type="button"
                  role="option"
                  aria-selected={selectedRepo?.id === repo.id}
                  onClick={() => { onSelect(repo); setOpen(false); }}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-sm px-2.5 py-2 text-left outline-none transition-colors duration-150 hover:bg-accent focus-visible:bg-accent",
                    selectedRepo?.id === repo.id && "bg-accent",
                  )}
                >
                  <Crosshair className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{repo.full_name}</span>
                    <span className="block truncate font-mono text-[11px] text-muted-foreground">{repo.language || "repository"}</span>
                  </span>
                  {selectedRepo?.id === repo.id && <Check className="h-4 w-4 shrink-0 text-approved" />}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

/* ─── LifecycleBadge ─── */

const LifecycleBadge = ({ lifecycle }: { lifecycle: ScanLifecycle }) => {
  const details = {
    idle: { label: "Ready", tone: "neutral", icon: ShieldCheck },
    warming: { label: "Waking executor", tone: "hold", icon: Loader2 },
    queued: { label: "Queued", tone: "hold", icon: Loader2 },
    running: { label: "Scanning", tone: "hold", icon: Loader2 },
    completed: { label: "Evidence ready", tone: "approved", icon: Check },
    cancelled: { label: "Cancelled", tone: "neutral", icon: X },
    failed: { label: "Needs attention", tone: "redline", icon: AlertTriangle },
  }[lifecycle] as { label: string; tone: Tone; icon: typeof Loader2 };
  const Icon = details.icon;
  return (
    <Status tone={details.tone} dot={false} className="gap-1.5">
      <Icon className={cn("h-3 w-3", ["warming", "queued", "running"].includes(lifecycle) && "animate-spin")} />
      {details.label}
    </Status>
  );
};

/* ─── Notice: a framed message in a markup tone ─── */

const Notice = ({
  tone,
  role,
  children,
  action,
  onDismiss,
}: {
  tone: Tone;
  role?: "alert" | "status";
  children: React.ReactNode;
  action?: React.ReactNode;
  onDismiss?: () => void;
}) => (
  <div role={role} className={cn("mt-3 flex items-start gap-2.5 rounded-sm border p-2.5 text-[13px] leading-snug", TONE_BOX[tone])}>
    <AlertTriangle className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", toneText(tone))} />
    <span className="min-w-0 flex-1 break-words">{children}</span>
    {action}
    {onDismiss && (
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss message"
        className="grid h-5 w-5 shrink-0 place-items-center rounded-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    )}
  </div>
);

/* ─── Scan stepper: full stage list while a scan runs (and when the ribbon is opened) ─── */

const ScanCommandMode = ({
  job,
  lifecycle,
  onCancel,
}: {
  job: ScanJob;
  lifecycle: ScanLifecycle;
  onCancel: () => void;
}) => {
  const current = activeStageIndex(job);
  const canCancel = ["warming", "queued", "running"].includes(lifecycle);
  const pct = Math.max(0, Math.min(100, job.progressPct));

  return (
    <Panel
      title={canCancel ? "Evidence in progress" : lifecycle === "completed" ? "Scan finished" : "Scan stopped"}
      description={<span className="font-mono text-[12px]">{job.repoFullName}</span>}
      actions={<span className="font-mono text-sm font-semibold tabular-nums">{pct}%</span>}
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(260px,0.7fr)] lg:gap-8">
        {/* Stepper */}
        <div className="min-w-0">
          <div
            role="progressbar"
            aria-label="Scan progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            className="mb-5 h-2 border border-line-strong"
          >
            <div className="h-full bg-foreground" style={{ width: `${pct}%` }} />
          </div>
          <ol>
            {STAGES.map((stage, index) => {
              const toolName = STAGE_TOOL[stage.id];
              const tool = lifecycle === "completed" ? job.toolStatuses?.find((t) => t.tool === toolName) : undefined;
              const missed = Boolean(tool && tool.status !== "ran");
              const completed = !missed && (lifecycle === "completed" || index < current);
              const active = index === current && !isTerminal(job.status);
              const stopped = missed || (["cancelled", "failed"].includes(lifecycle) && index === current);
              const state = completed ? "done" : active ? (["warming", "queued"].includes(lifecycle) ? lifecycle : "running") : missed ? tool!.status : stopped ? lifecycle : "pending";
              const tone: Tone = completed ? "approved" : active ? "hold" : stopped ? "redline" : "neutral";
              return (
                <li key={stage.id} className="relative grid grid-cols-[20px_minmax(0,1fr)_auto] gap-x-3 pb-4 last:pb-0">
                  {index < STAGES.length - 1 && (
                    <span
                      aria-hidden
                      className={cn("absolute bottom-0 left-[9.5px] top-6 border-l", completed ? "border-foreground" : "border-dashed border-line-strong")}
                    />
                  )}
                  <span
                    className={cn(
                      "relative z-10 mt-0.5 grid h-5 w-5 place-items-center rounded-sm border",
                      completed || active || stopped ? TONE_MARK[tone] : "border-dashed border-line-strong bg-background text-muted-foreground",
                    )}
                  >
                    {completed ? <Check className="h-3 w-3" /> : active ? <Loader2 className="h-3 w-3 animate-spin" /> : stopped ? <X className="h-3 w-3" /> : null}
                  </span>
                  <div className="min-w-0">
                    <p className={cn("flex flex-wrap items-baseline gap-x-2 text-sm font-medium", !(completed || active || stopped) && "text-muted-foreground")}>
                      {stage.label}
                      {toolName && <span className="font-mono text-[11px] font-normal text-muted-foreground">{toolName}</span>}
                    </p>
                    <p className={cn("mt-0.5 break-words text-[13px]", missed ? "text-redline" : "text-muted-foreground")}>
                      {missed ? tool?.error || "Did not run." : active ? job.phaseMessage || stage.detail : stage.detail}
                    </p>
                  </div>
                  <span className={cn("mt-0.5 font-mono text-[11px] uppercase tracking-[0.06em]", tone === "neutral" ? "text-muted-foreground" : toneText(tone))}>{state}</span>
                </li>
              );
            })}
          </ol>
        </div>

        {/* Current state */}
        <aside className="min-w-0 border-t pt-5 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0" aria-live="polite">
          <Caps>Current state</Caps>
          <p className="mt-2 text-sm font-medium leading-snug">{job.phaseMessage || "Preparing scan evidence."}</p>
          {canCancel && (
            <div className={cn("mt-3 flex items-start gap-2.5 rounded-sm border p-2.5 text-[13px] leading-snug", TONE_BOX.note)}>
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-note" />
              <span>Runs in the background. You can safely leave this page or close your browser — results are saved automatically.</span>
            </div>
          )}
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t pt-3 font-mono text-[11px]">
            {job.createdAt && <><dt className="text-muted-foreground">Queued</dt><dd>{formatTimestamp(job.createdAt)}</dd></>}
            {job.startedAt && <><dt className="text-muted-foreground">Started</dt><dd>{formatTimestamp(job.startedAt)}</dd></>}
            {job.completedAt && <><dt className="text-muted-foreground">Completed</dt><dd>{formatTimestamp(job.completedAt)}</dd></>}
          </dl>
          <div className="mt-4 border-t pt-3">
            <p className="text-[13px] leading-relaxed text-muted-foreground">A full scan tries GitHub alerts, source secrets, Semgrep rules, Trivy dependency and IaC checks, and a software inventory. The scanner evidence lists which of them ran. A clean result is not proof of security.</p>
            {canCancel && (
              <Button type="button" variant="outline" size="sm" onClick={onCancel} className="mt-4 hover:border-redline hover:text-redline">
                <X />Cancel scan
              </Button>
            )}
          </div>
        </aside>
      </div>
    </Panel>
  );
};

/* ─── Collapsed scan ribbon (after completion) ─── */

const CompletedScanRibbon = ({
  job,
  lifecycle,
  expanded,
  onToggle,
}: {
  job: ScanJob;
  lifecycle: ScanLifecycle;
  expanded: boolean;
  onToggle: () => void;
}) => {
  const scanDuration = formatDuration(job.scanMetrics?.durationMs);
  const queueWait = formatDuration(job.scanMetrics?.queueWaitMs);
  const gaps = lifecycle === "completed" && hasGaps(job.toolStatuses);
  const outcome = lifecycle === "completed" ? (gaps ? "Completed with gaps" : "Completed") : lifecycle === "failed" ? "Failed" : "Cancelled";
  const tone: Tone = lifecycle === "completed" ? (gaps ? "hold" : "approved") : lifecycle === "failed" ? "redline" : "neutral";
  const Icon = lifecycle === "completed" && !gaps ? Check : lifecycle === "cancelled" ? X : AlertTriangle;
  const sep = <span className="mx-1.5 text-line-strong">·</span>;

  return (
    <button
      type="button"
      aria-expanded={expanded}
      onClick={onToggle}
      className="flex w-full items-center gap-3 rounded-md border bg-card px-4 py-2.5 text-left transition-colors duration-150 hover:border-line-strong hover:bg-accent/40"
    >
      <Icon className={cn("h-4 w-4 shrink-0", toneText(tone))} />
      <span className="min-w-0 flex-1 break-words font-mono text-xs text-muted-foreground">
        <span className="font-semibold text-foreground">{job.repoFullName}</span>
        {sep}
        <span className={cn("font-semibold", tone === "neutral" ? "" : toneText(tone))}>{outcome}</span>
        {job.completedAt && <> {formatRelativeTime(job.completedAt)}</>}
        {queueWait && <>{sep}Queue {queueWait}</>}
        {scanDuration && <>{sep}Scan {scanDuration}</>}
        {job.scanMetrics?.attemptCount && <>{sep}{String(job.scanMetrics.attemptCount)} attempt{Number(job.scanMetrics.attemptCount) !== 1 ? "s" : ""}</>}
      </span>
      <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150", expanded && "rotate-180")} />
    </button>
  );
};

/* ─── Detail pane: shown when a finding is selected ─── */

const DetailBlock = ({ label, children }: { label: React.ReactNode; children: React.ReactNode }) => (
  <section className="py-4 first:pt-3">
    <h4><Caps>{label}</Caps></h4>
    <div className="mt-2">{children}</div>
  </section>
);

const FindingDetail = ({
  finding,
  candidates,
  copiedFinding,
  onCopy,
  onClose,
}: {
  finding: Vulnerability;
  candidates: AttackPathCandidate[];
  copiedFinding: string | null;
  onCopy: (finding: Vulnerability) => void;
  onClose: () => void;
}) => {
  // Mapped routes for this specific finding
  const mappedRoutes = useMemo(() => {
    return candidates.filter((c) => {
      // Match by findingId or by title+file
      if (c.findingId === finding.id) return true;
      if (c.findingTitle === finding.title && (c.findingFile === finding.file || !finding.file)) return true;
      return false;
    });
  }, [candidates, finding]);

  const uniqueRoutes = useMemo(() => {
    return [...new Map(mappedRoutes.map((r) => [`${r.routeFile}:${r.route}`, r])).values()].sort((a, b) => a.route.localeCompare(b.route));
  }, [mappedRoutes]);

  return (
    <div className="flex min-w-0 flex-col">
      <header className="flex items-start justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <Status tone={sevTone(finding.severity)}>{finding.severity}</Status>
          <h3 className="mt-2 break-words text-[15px] font-semibold leading-snug">{finding.title}</h3>
          <p className="mt-1 font-mono text-[11px] text-muted-foreground">{sourceLabel(finding.source)}</p>
        </div>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={onClose} aria-label="Close finding details">
          <X />
        </Button>
      </header>

      <div className="divide-y px-4">
        {finding.file && (
          <DetailBlock label="Location">
            <p className="break-all font-mono text-[12px]">{finding.file}</p>
          </DetailBlock>
        )}
        <DetailBlock label="Evidence">
          <pre className="whitespace-pre-wrap break-words rounded-sm border bg-secondary p-3 font-mono text-[12px] leading-relaxed">{finding.detail}</pre>
        </DetailBlock>
        {mappedRoutes.length > 0 && mappedRoutes[0].authBoundary && (
          <DetailBlock label="Auth boundary">
            <Status tone={mappedRoutes[0].authBoundary === "present" ? "approved" : "hold"}>
              {mappedRoutes[0].authBoundary === "present" ? "Auth referenced" : "Auth not detected"}
            </Status>
          </DetailBlock>
        )}
        <DetailBlock label={`Mapped routes (${uniqueRoutes.length})`}>
          {uniqueRoutes.length === 0 ? (
            <div className="flex items-start gap-3 rounded-sm border border-dashed border-line-strong p-3">
              <Route className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
              <div>
                <p className="text-sm font-medium">No mapped routes</p>
                <p className="mt-0.5 text-[13px] text-muted-foreground">No source-local route-to-sink candidates detected for this finding.</p>
              </div>
            </div>
          ) : (
            <>
              <p className="mb-2 text-[13px] text-muted-foreground">
                {uniqueRoutes.length} entry route{uniqueRoutes.length !== 1 ? "s" : ""} mapped to this finding
              </p>
              <ul className="rounded-sm border">
                {uniqueRoutes.map((route) => (
                  <li key={`${route.routeFile}:${route.route}`} className="border-b px-3 py-2 last:border-b-0">
                    <p className="break-all font-mono text-[12px] font-medium">{route.route}</p>
                    <p className="mt-0.5 break-all font-mono text-[11px] text-muted-foreground">{route.routeFile}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">Each route connects a detected endpoint to this source-security finding. This is triage evidence, not a claim that an attacker can reach or exploit the sink.</p>
            </>
          )}
        </DetailBlock>
        <DetailBlock label="Remediation">
          <p className="border-l-2 border-foreground pl-3 text-sm leading-relaxed">{remediationFor(finding)}</p>
        </DetailBlock>
      </div>

      <footer className="border-t p-3">
        <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => onCopy(finding)}>
          {copiedFinding === finding.id ? <ClipboardCopy className="text-approved" /> : <Copy />}
          {copiedFinding === finding.id ? "Copied finding" : "Copy finding"}
        </Button>
      </footer>
    </div>
  );
};

/* ─── Scanner coverage: which of the four tools ran ─── */

const ToolMark = ({ status }: { status: ToolStatus["status"] }) => (
  <span
    aria-hidden
    className={cn("h-2 w-2 shrink-0", status === "ran" ? "bg-approved" : status === "failed" ? "bg-redline" : "border border-hold")}
  />
);

const CoverageFooter = ({ tools, scanMetrics }: { tools: ToolStatus[]; scanMetrics?: Record<string, unknown> }) => {
  const [expanded, setExpanded] = useState(false);
  if (tools.length === 0 && !scanMetrics) return null;

  const hasPartial = tools.some((t) => t.status !== "ran");
  const scanDuration = formatDuration(scanMetrics?.durationMs);
  const attempts = scanMetrics?.attemptCount ? String(scanMetrics.attemptCount) : null;

  return (
    <div>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center gap-2 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-accent/40"
      >
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-muted-foreground">
          {tools.map((tool) => (
            <span key={tool.tool} className="inline-flex items-center gap-1.5">
              <ToolMark status={tool.status} />
              <span className="font-semibold text-foreground">{tool.tool}</span>
              <span>{tool.findingsCount}</span>
            </span>
          ))}
          {scanDuration && <><span className="text-line-strong">│</span><span>{scanDuration}</span></>}
          {attempts && <><span className="text-line-strong">│</span><span>{attempts} attempt{attempts !== "1" ? "s" : ""}</span></>}
          {hasPartial && <span className="font-semibold text-hold">Partial coverage</span>}
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150", expanded && "rotate-180")} />
      </button>
      {expanded && (
        <div className="border-t px-4 py-3">
          <h3><Caps>Scanner evidence</Caps></h3>
          <ul className="mt-2 divide-y">
            {tools.map((tool) => (
              <li key={tool.tool} className="grid gap-1 py-2 sm:grid-cols-[120px_90px_minmax(0,1fr)_auto] sm:items-center sm:gap-3">
                <span className="font-mono text-xs font-semibold">{tool.tool}</span>
                <span>
                  <Status tone={tool.status === "ran" ? "approved" : tool.status === "failed" ? "redline" : "hold"}>{tool.status}</Status>
                </span>
                <span className="break-words text-[13px] text-muted-foreground">{tool.error || (tool.status === "ran" ? "Finished." : "Did not run.")}</span>
                <span className="font-mono text-xs text-muted-foreground">{tool.findingsCount} findings</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

/* ─── Findings list rows ─── */

const rowFrame = (selected: boolean) =>
  cn(
    "grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-left outline-none transition-colors duration-150 hover:bg-accent/60 focus-visible:-outline-offset-2",
    selected && "bg-accent ring-1 ring-inset ring-foreground",
  );

const SeveritySquare = ({ severity }: { severity: Vulnerability["severity"] }) => (
  <span aria-hidden className={cn("h-2.5 w-2.5 shrink-0", TONE_BG[sevTone(severity)])} />
);

const SeverityWord = ({ severity }: { severity: Vulnerability["severity"] }) => (
  <span className={cn("font-mono text-[11px] uppercase tracking-[0.06em]", toneText(sevTone(severity)))}>{severity}</span>
);

const FindingRow = ({ finding, selected, onSelect }: { finding: Vulnerability; selected: boolean; onSelect: () => void }) => (
  <button type="button" aria-pressed={selected} onClick={onSelect} className={rowFrame(selected)}>
    <SeveritySquare severity={finding.severity} />
    <span className="min-w-0">
      <span className="block truncate text-sm font-medium">{finding.title}</span>
      <span className="block truncate font-mono text-[11px] text-muted-foreground">
        {sourceLabel(finding.source)}{finding.file ? ` · ${finding.file}` : ""}
      </span>
    </span>
    <span className="flex items-center gap-2">
      <SeverityWord severity={finding.severity} />
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
    </span>
  </button>
);

const GroupedFindingRow = ({
  group,
  selectedFindingId,
  onSelectInstance,
}: {
  group: FindingGroup;
  selectedFindingId: string | null;
  onSelectInstance: (id: string) => void;
}) => {
  const [expanded, setExpanded] = useState(false);
  const hasSelected = group.instances.some((i) => i.id === selectedFindingId);

  return (
    <div>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className={cn(rowFrame(false), "grid-cols-[auto_minmax(0,1fr)_auto_auto]", hasSelected && "bg-accent/60")}
      >
        <SeveritySquare severity={group.severity} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-medium">{group.ruleTitle}</span>
          <span className="block truncate font-mono text-[11px] text-muted-foreground">
            {sourceLabel(group.source)} · {group.instances.length} instance{group.instances.length !== 1 ? "s" : ""}
          </span>
        </span>
        <span className="flex items-center gap-2">
          <SeverityWord severity={group.severity} />
          <span className="rounded-sm border px-1.5 font-mono text-[11px] font-semibold leading-5">{group.instances.length}</span>
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-150", expanded && "rotate-180")} />
      </button>
      {expanded && (
        <div className="border-t bg-secondary/40">
          {group.instances.map((instance) => (
            <button
              key={instance.id}
              type="button"
              aria-pressed={selectedFindingId === instance.id}
              onClick={() => onSelectInstance(instance.id)}
              className={cn(rowFrame(selectedFindingId === instance.id), "grid-cols-[minmax(0,1fr)_auto] border-b py-2 pl-9 last:border-b-0")}
            >
              <span className="truncate font-mono text-[12px]">{instance.file || "Repository-wide"}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/* ═══════════════════════════════════════════════════════════════════
   MAIN COMPONENT
   ═══════════════════════════════════════════════════════════════════ */

const AttackPath = () => {
  const { user } = useAuth();

  /* ─── Core state ─── */
  const [repos, setRepos] = useState<RepoSummary[]>([]);
  const [selectedRepo, setSelectedRepo] = useState<RepoSummary | null>(null);
  const [repoLoading, setRepoLoading] = useState(false);
  const [repoError, setRepoError] = useState("");
  const [job, setJob] = useState<ScanJob | null>(null);
  const [lifecycle, setLifecycle] = useState<ScanLifecycle>("idle");
  const [findings, setFindings] = useState<Vulnerability[]>([]);
  const [tools, setTools] = useState<ToolStatus[]>([]);
  const [attackPathCandidates, setAttackPathCandidates] = useState<AttackPathCandidate[]>([]);
  const [selectedFindingId, setSelectedFindingId] = useState<string | null>(null);
  const [severityFilter, setSeverityFilter] = useState<"all" | Vulnerability["severity"]>("all");
  const [domainTab, setDomainTab] = useState("all");
  const [copiedFinding, setCopiedFinding] = useState<string | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [actionError, setActionError] = useState("");
  const [quota, setQuota] = useState<ScanAllowance | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(true);
  const [ribbonExpanded, setRibbonExpanded] = useState(false);
  const [groupByRule, setGroupByRule] = useState(true);
  const streamRef = useRef<AbortController | null>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const deviceId = useMemo(() => {
    const existing = localStorage.getItem("servx_device_uuid");
    if (existing) return existing;
    const next = crypto.randomUUID();
    localStorage.setItem("servx_device_uuid", next);
    return next;
  }, []);

  /* ─── Derived state ─── */
  const activeScan = ["warming", "queued", "running"].includes(lifecycle);
  const allowanceExhausted = quota?.remaining === 0;
  const isEvidenceMode = lifecycle === "completed" && findings.length > 0;

  const domainCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const f of findings) {
      const d = sourceDomain(f.source);
      counts[d] = (counts[d] || 0) + 1;
    }
    return counts;
  }, [findings]);

  const domainTabs = useMemo(() => {
    const tabs: { id: string; label: string; count: number }[] = [
      { id: "all", label: "All", count: findings.length },
    ];
    for (const [key, count] of Object.entries(domainCounts)) {
      tabs.push({ id: key, label: DOMAIN_LABELS[key] || key, count });
    }
    return tabs;
  }, [domainCounts, findings.length]);

  const filteredFindings = useMemo(() => {
    return findings.filter((f) => {
      if (severityFilter !== "all" && f.severity !== severityFilter) return false;
      if (domainTab !== "all" && sourceDomain(f.source) !== domainTab) return false;
      return true;
    });
  }, [findings, severityFilter, domainTab]);

  const findingGroups = useMemo(() => groupFindingsByRule(filteredFindings), [filteredFindings]);

  const severityTotals = useMemo(() => ({
    critical: findings.filter((f) => f.severity === "critical").length,
    high: findings.filter((f) => f.severity === "high").length,
    medium: findings.filter((f) => f.severity === "medium").length,
    low: findings.filter((f) => f.severity === "low").length,
  }), [findings]);

  const selectedFinding = findings.find((f) => f.id === selectedFindingId) || null;

  // On a phone the detail pane sits below the list, so bring it into view when a finding is chosen
  useEffect(() => {
    if (selectedFindingId && window.matchMedia("(max-width: 1023px)").matches) detailRef.current?.scrollIntoView({ block: "start" });
  }, [selectedFindingId]);

  /* ─── API callbacks ─── */

  const loadQuota = useCallback(async () => {
    setQuotaLoading(true);
    try {
      const response = await apiClient.get("/attack-paths/quota");
      setQuota(normalizeScanAllowance(response.data));
    } finally {
      setQuotaLoading(false);
    }
  }, []);

  const applyJobPayload = useCallback((payload: any) => {
    const nextJob: ScanJob = {
      jobId: String(payload.jobId || ""),
      repoFullName: String(payload.repoFullName || ""),
      status: String(payload.status || "queued"),
      progressPct: Number(payload.progressPct || 0),
      phaseMessage: String(payload.phaseMessage || ""),
      queuePosition: Number(payload.queuePosition || 0),
      queueReason: String(payload.queueReason || ""),
      lastError: String(payload.lastError || ""),
      quotaRemaining: typeof payload.quotaRemaining === "number" ? payload.quotaRemaining : undefined,
      toolStatuses: normalizeToolStatuses(payload.toolStatuses),
      scanMetrics: payload.scanMetrics && typeof payload.scanMetrics === "object" ? payload.scanMetrics : undefined,
      createdAt: payload.createdAt ? String(payload.createdAt) : null,
      startedAt: payload.startedAt ? String(payload.startedAt) : null,
      completedAt: payload.completedAt ? String(payload.completedAt) : null,
      updatedAt: payload.updatedAt ? String(payload.updatedAt) : null,
    };
    const nextQuota = normalizeScanAllowance(payload.quota);
    if (nextQuota) {
      setQuota(nextQuota);
      setQuotaLoading(false);
    } else if (typeof payload.quotaRemaining === "number") {
      setQuota((current) => current ? { ...current, remaining: Math.max(0, payload.quotaRemaining), used: Math.max(0, current.limit - Math.max(0, payload.quotaRemaining)) } : current);
    }
    setJob(nextJob);
    setLifecycle(lifecycleForStatus(nextJob.status));
    if (Array.isArray(payload.findings) || Array.isArray(payload.results)) setFindings(normalizeFindings(payload.findings || payload.results));
    if (Array.isArray(payload.toolStatuses)) setTools(normalizeToolStatuses(payload.toolStatuses));
    if (Object.prototype.hasOwnProperty.call(payload, "graphArtifact")) {
      const graph = payload.graphArtifact as Record<string, unknown> | null;
      setAttackPathCandidates(normalizeAttackPathCandidates(graph?.candidates));
    }
    return nextJob;
  }, []);

  const loadJob = useCallback(async (jobId: string) => {
    const response = await apiClient.get(`/attack-paths/jobs/${jobId}`);
    return applyJobPayload(response.data);
  }, [applyJobPayload]);

  const startStream = useCallback(async (jobId: string) => {
    streamRef.current?.abort();
    const controller = new AbortController();
    streamRef.current = controller;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Your session expired. Sign in again to follow this scan.");
      const response = await fetch(streamUrl(jobId), { headers: { Accept: "text/event-stream", Authorization: `Bearer ${session.access_token}`, "x-device-uuid": await getDeviceUUID() }, signal: controller.signal });
      if (!response.ok || !response.body) throw new Error(`Unable to follow scan progress (${response.status}).`);
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (!controller.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";
        for (const rawEvent of events) {
          const lines = rawEvent.split("\n");
          const event = lines.find((line) => line.startsWith("event:"))?.slice(6).trim() || "progress";
          const dataLine = lines.find((line) => line.startsWith("data:"));
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine.slice(5).trim());
          setJob((current) => current ? {
            ...current,
            status: String(payload.status || current.status),
            progressPct: Number(payload.progressPct ?? current.progressPct),
            phaseMessage: String(payload.statusMessage || current.phaseMessage),
            queuePosition: Number(payload.queuePosition || 0),
            queueReason: String(payload.queueReason || ""),
            lastError: String(payload.lastError || ""),
            createdAt: payload.createdAt ? String(payload.createdAt) : current.createdAt,
            startedAt: payload.startedAt ? String(payload.startedAt) : current.startedAt,
            completedAt: payload.completedAt ? String(payload.completedAt) : current.completedAt,
            updatedAt: payload.updatedAt ? String(payload.updatedAt) : current.updatedAt,
          } : current);
          const nextStatus = String(payload.status || "");
          if (nextStatus) setLifecycle(lifecycleForStatus(nextStatus));
          if (event === "completed" || event === "failed" || event === "cancelled" || isTerminal(nextStatus)) {
            await loadJob(jobId);
            sessionStorage.setItem(LAST_JOB_STORAGE_KEY, jobId);
            sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
            return;
          }
        }
      }
      if (!controller.signal.aborted) {
        const latest = await loadJob(jobId);
        if (!isTerminal(latest.status)) reconnectTimerRef.current = setTimeout(() => void startStream(jobId), 2_500);
      }
    } catch (error: any) {
      if (controller.signal.aborted) return;
      setActionError(error?.message || "Connection to scan progress was interrupted.");
      reconnectTimerRef.current = setTimeout(() => void startStream(jobId), 3_000);
    }
  }, [loadJob]);

  /* ─── Effects ─── */

  useEffect(() => {
    if (!user) return;
    const loadRepos = async () => {
      setRepoLoading(true); setRepoError("");
      try { const response = await apiClient.get("/github/repos"); setRepos(Array.isArray(response.data) ? response.data : []); }
      catch { setRepoError("Repository loading failed. Refresh or reconnect GitHub, then try again."); }
      finally { setRepoLoading(false); }
    };
    void loadRepos();
  }, [user]);

  useEffect(() => {
    if (!user) return;
    void loadQuota().catch(() => setQuota(null));
  }, [loadQuota, user]);

  useEffect(() => {
    if (!user) return;
    const activeJobId = sessionStorage.getItem(ACTIVE_JOB_STORAGE_KEY);
    const lastJobId = sessionStorage.getItem(LAST_JOB_STORAGE_KEY);
    const restore = async () => {
      try {
        if (activeJobId || lastJobId) {
          const restored = await loadJob(activeJobId || lastJobId || "");
          sessionStorage.setItem(LAST_JOB_STORAGE_KEY, restored.jobId);
          if (isTerminal(restored.status)) {
            sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
            return;
          }
          sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, restored.jobId);
          void startStream(restored.jobId);
        } else {
          const response = await apiClient.get("/attack-paths/jobs/latest");
          if (response.data && response.data.found !== false && response.data.jobId) {
            const restored = applyJobPayload(response.data);
            sessionStorage.setItem(LAST_JOB_STORAGE_KEY, restored.jobId);
            if (isTerminal(restored.status)) {
              sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
              return;
            }
            sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, restored.jobId);
            void startStream(restored.jobId);
          }
        }
      } catch (error: any) {
        if (activeJobId) sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
        if (error?.response?.status !== 404) setActionError("Unable to restore the most recent scan result.");
      }
    };
    void restore();
  }, [loadJob, startStream, user]);

  useEffect(() => {
    if (!job?.repoFullName || repos.length === 0 || selectedRepo) return;
    const matching = repos.find((repo) => repo.full_name === job.repoFullName);
    if (matching) setSelectedRepo(matching);
  }, [job?.repoFullName, repos, selectedRepo]);

  useEffect(() => () => { streamRef.current?.abort(); if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current); }, []);

  const loadJobForRepo = useCallback(async (repoFullName: string) => {
    setActionError("");
    setSelectedFindingId(null);
    streamRef.current?.abort();
    try {
      const response = await apiClient.get(`/attack-paths/jobs/latest?repoFullName=${encodeURIComponent(repoFullName)}`);
      if (response.data && (response.data.found === false || !response.data.jobId)) {
        setJob(null);
        setFindings([]);
        setTools([]);
        setAttackPathCandidates([]);
        setLifecycle("idle");
        sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
        return;
      }
      const restored = applyJobPayload(response.data);
      sessionStorage.setItem(LAST_JOB_STORAGE_KEY, restored.jobId);
      if (isTerminal(restored.status)) {
        sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
      } else {
        sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, restored.jobId);
        void startStream(restored.jobId);
      }
    } catch (error: any) {
      if (error?.response?.status === 404) {
        setJob(null);
        setFindings([]);
        setTools([]);
        setAttackPathCandidates([]);
        setLifecycle("idle");
        sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
      } else {
        setActionError("Unable to load scan results for this repository.");
      }
    }
  }, [applyJobPayload, startStream]);

  /* ─── Actions ─── */

  const queueScan = useCallback(async () => {
    if (!selectedRepo || ["warming", "queued", "running"].includes(lifecycle)) return;
    setActionError("");
    setFindings([]); setTools([]); setAttackPathCandidates([]); setSelectedFindingId(null); setLifecycle("warming");
    try {
      const response = await apiClient.post("/attack-paths/jobs", {
        repoId: String(selectedRepo.id), repoFullName: selectedRepo.full_name, scanTypes: ["supply_chain"], analysisDepth: 2, deviceId, idempotencyKey: crypto.randomUUID(),
      });
      const payload = { ...response.data, repoFullName: selectedRepo.full_name, phaseMessage: response.data.message || "Starting scan executor...", queueReason: response.data.queuePosition > 1 ? "Waiting for earlier repository scans." : "" };
      const next = applyJobPayload(payload);
      sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, next.jobId);
      sessionStorage.setItem(LAST_JOB_STORAGE_KEY, next.jobId);
      void startStream(next.jobId);
    } catch (error: any) {
      setLifecycle("idle");
      setActionError(error?.response?.data?.message || error?.message || "Unable to queue this scan.");
      void loadQuota().catch(() => setQuota(null));
    }
  }, [applyJobPayload, deviceId, lifecycle, loadQuota, selectedRepo, startStream]);

  const confirmCancel = useCallback(async () => {
    if (!job) return;
    try {
      await apiClient.post(`/attack-paths/jobs/${job.jobId}/cancel`);
      streamRef.current?.abort();
      sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
      sessionStorage.setItem(LAST_JOB_STORAGE_KEY, job.jobId);
      setCancelOpen(false);
      await loadJob(job.jobId);
    } catch (error: any) {
      setCancelOpen(false);
      setActionError(error?.response?.data?.message || "Unable to cancel this scan.");
    }
  }, [job, loadJob]);

  const copyFinding = async (finding: Vulnerability) => {
    const text = [
      `### [${finding.severity.toUpperCase()}] ${finding.title}`,
      `- **Repository**: ${job?.repoFullName || selectedRepo?.full_name || "Repository"}`,
      `- **Source**: ${sourceLabel(finding.source)}`,
      finding.file ? `- **Location**: \`${finding.file}\`` : null,
      `- **Evidence**: ${finding.detail}`,
      `- **General Advice**: ${remediationFor(finding)}`,
    ].filter(Boolean).join("\n");
    await navigator.clipboard.writeText(text);
    setCopiedFinding(finding.id);
    setTimeout(() => setCopiedFinding(null), 1_500);
  };

  const copyReport = async () => {
    const repoName = selectedRepo?.full_name || job?.repoFullName || "Repository";
    const timestamp = formatTimestamp(job?.completedAt || job?.updatedAt) || "Latest scan";
    const reportLines = [
      `# ServX Security Audit Report`,
      `**Repository**: ${repoName}`,
      `**Scan Date**: ${timestamp}`,
      `**Total Findings**: ${findings.length} (Critical: ${severityTotals.critical}, High: ${severityTotals.high}, Medium: ${severityTotals.medium}, Low: ${severityTotals.low})`,
      ``,
      `---`,
      ``,
      ...findings.map((finding, index) => {
        return [
          `## ${index + 1}. [${finding.severity.toUpperCase()}] ${finding.title}`,
          `- **Source**: ${sourceLabel(finding.source)}`,
          `- **Location**: \`${finding.file || "Repository-wide"}\``,
          `- **Evidence**: ${finding.detail}`,
          `- **General Advice**: ${remediationFor(finding)}`,
          ``,
        ].join("\n");
      }),
    ];
    await navigator.clipboard.writeText(reportLines.join("\n"));
    setCopiedReport(true);
    setTimeout(() => setCopiedReport(false), 1_500);
  };

  /* ═══════════════════════════════════════════════════════════════════
     RENDER
     ═══════════════════════════════════════════════════════════════════ */

  const repoMismatch = Boolean(selectedRepo && job?.repoFullName && selectedRepo.full_name !== job.repoFullName);

  return (
    <PageLayout
      title="Attack Paths"
      subtitle="Scan a connected GitHub repository for leaked secrets, risky code and vulnerable dependencies."
      fullWidth
      headerContent={<LifecycleBadge lifecycle={lifecycle} />}
    >
      <div className="animate-sheet-in space-y-5">

        {/* ─── Repository, quota and scan button ─── */}
        <Panel
          title="Scan a repository"
          description="Pick one of your GitHub repositories and queue a scan."
          actions={
            <div className="text-right font-mono text-[12px] text-muted-foreground">
              <span className="font-semibold text-foreground">
                {quotaLoading ? "…" : quota ? `${quota.remaining}/${quota.limit} scans` : "—"}
              </span>
              {quota?.resetAt && <span className="ml-2">Resets {formatTimeUntil(quota.resetAt)}</span>}
            </div>
          }
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="min-w-0 sm:w-full sm:max-w-sm">
              <RepoSelect
                repos={repos}
                selectedRepo={selectedRepo}
                disabled={activeScan}
                onSelect={(repo) => {
                  setSelectedRepo(repo);
                  void loadJobForRepo(repo.full_name);
                }}
              />
            </div>
            <Button type="button" onClick={() => void queueScan()} disabled={!selectedRepo || activeScan || allowanceExhausted}>
              <Scan />
              {activeScan ? "Scanning" : allowanceExhausted ? "Limit reached" : "Queue scan"}
            </Button>
          </div>

          {repoLoading && <p className="mt-3 text-[13px] text-muted-foreground">Loading connected repositories.</p>}
          {repoError && (
            <Notice
              tone="hold"
              action={
                <Link to="/github" className="shrink-0 text-[13px] font-medium underline decoration-line-strong underline-offset-4 hover:decoration-foreground">
                  Open GitHub
                </Link>
              }
            >
              {repoError}
            </Notice>
          )}
          {actionError && (
            <Notice tone="redline" role="alert" onDismiss={() => setActionError("")}>
              {actionError}
            </Notice>
          )}
          {repoMismatch && selectedRepo && (
            <Notice
              tone="hold"
              role="status"
              action={
                <button
                  type="button"
                  onClick={() => void queueScan()}
                  disabled={activeScan || allowanceExhausted}
                  className="shrink-0 text-[13px] font-medium underline decoration-line-strong underline-offset-4 hover:decoration-foreground disabled:opacity-50"
                >
                  Scan {selectedRepo.name}
                </button>
              }
            >
              Showing evidence for <strong className="font-mono text-[12px]">{job?.repoFullName}</strong>.
            </Notice>
          )}
        </Panel>

        {/* ─── Active scan: full stepper ─── */}
        {activeScan && job && <ScanCommandMode job={job} lifecycle={lifecycle} onCancel={() => setCancelOpen(true)} />}

        {/* ─── Completed / failed / cancelled scan ribbon ─── */}
        {!activeScan && job && lifecycle !== "idle" && (
          <div className="space-y-3">
            <CompletedScanRibbon
              job={job}
              lifecycle={lifecycle}
              expanded={ribbonExpanded}
              onToggle={() => setRibbonExpanded(!ribbonExpanded)}
            />
            {ribbonExpanded && <ScanCommandMode job={job} lifecycle={lifecycle} onCancel={() => {}} />}
          </div>
        )}

        {/* ─── Evidence workspace: master-detail ─── */}
        {isEvidenceMode ? (
          <Panel
            title="Findings"
            description={<span className="font-mono text-[12px]">{job?.repoFullName}</span>}
            actions={
              <Button type="button" variant="outline" size="sm" onClick={() => void copyReport()}>
                {copiedReport ? <ClipboardCopy className="text-approved" /> : <Copy />}
                {copiedReport ? "Copied" : "Copy report"}
              </Button>
            }
            bodyClassName="p-0"
          >
            {/* Severity totals */}
            <dl className="grid grid-cols-2 border-b sm:grid-cols-4">
              {(["critical", "high", "medium", "low"] as const).map((sev) => (
                <div key={sev} className="min-w-0 border-r px-4 py-3 last:border-r-0 max-sm:even:border-r-0 max-sm:[&:nth-child(-n+2)]:border-b">
                  <dt className="flex items-center gap-1.5">
                    <span aria-hidden className={cn("h-2 w-2 shrink-0", TONE_BG[sevTone(sev)])} />
                    <Caps className="truncate">{sev}</Caps>
                  </dt>
                  <dd className={cn("mt-1 font-mono text-xl font-semibold tabular-nums", severityTotals[sev] > 0 ? toneText(sevTone(sev)) : "text-muted-foreground")}>
                    {severityTotals[sev]}
                  </dd>
                </div>
              ))}
            </dl>

            {/* Domain tabs */}
            <Tabs
              value={domainTab}
              onValueChange={(value) => { setDomainTab(value); setSelectedFindingId(null); }}
            >
              <div className="overflow-x-auto">
                <TabsList className="w-full justify-start px-3">
                  {domainTabs.map((tab) => (
                    <TabsTrigger key={tab.id} value={tab.id}>
                      {tab.label}
                      <span className="font-mono text-[11px] text-muted-foreground">{tab.count}</span>
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>
            </Tabs>

            {/* Filter row */}
            <div className="flex flex-wrap items-center gap-2 border-b px-4 py-2.5">
              <Select
                value={severityFilter}
                onValueChange={(value) => { setSeverityFilter(value as typeof severityFilter); setSelectedFindingId(null); }}
              >
                <SelectTrigger aria-label="Filter by severity" className="h-8 w-[160px] text-[13px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All severities</SelectItem>
                  <SelectItem value="critical">Critical</SelectItem>
                  <SelectItem value="high">High</SelectItem>
                  <SelectItem value="medium">Medium</SelectItem>
                  <SelectItem value="low">Low</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-pressed={groupByRule}
                onClick={() => setGroupByRule(!groupByRule)}
                className={cn(groupByRule && "border-foreground bg-accent")}
              >
                Group by rule
              </Button>
              <span className="ml-auto font-mono text-[12px] text-muted-foreground">
                {filteredFindings.length} finding{filteredFindings.length !== 1 ? "s" : ""}
              </span>
            </div>

            {/* Master list and detail pane */}
            <div className={cn("grid", selectedFinding && "lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]")}>
              <div className={cn("max-h-[60vh] min-w-0 overflow-y-auto lg:max-h-[70vh]", selectedFinding && "lg:border-r")}>
                {filteredFindings.length === 0 ? (
                  <div className="p-4">
                    <EmptySheet
                      icon={FileWarning}
                      title="No findings match filters"
                      action={
                        <Button type="button" variant="outline" size="sm" onClick={() => { setSeverityFilter("all"); setDomainTab("all"); }}>
                          Reset filters
                        </Button>
                      }
                    />
                  </div>
                ) : groupByRule ? (
                  findingGroups.map((group) => (
                    <div key={`${group.ruleTitle}::${group.severity}::${group.source}`} className="border-b last:border-b-0">
                      {group.instances.length === 1 ? (
                        <FindingRow
                          finding={group.instances[0]}
                          selected={selectedFindingId === group.instances[0].id}
                          onSelect={() => setSelectedFindingId((c) => (c === group.instances[0].id ? null : group.instances[0].id))}
                        />
                      ) : (
                        <GroupedFindingRow
                          group={group}
                          selectedFindingId={selectedFindingId}
                          onSelectInstance={(id) => setSelectedFindingId((c) => (c === id ? null : id))}
                        />
                      )}
                    </div>
                  ))
                ) : (
                  filteredFindings.map((finding) => (
                    <div key={finding.id} className="border-b last:border-b-0">
                      <FindingRow
                        finding={finding}
                        selected={selectedFindingId === finding.id}
                        onSelect={() => setSelectedFindingId((c) => (c === finding.id ? null : finding.id))}
                      />
                    </div>
                  ))
                )}
              </div>

              {selectedFinding && (
                <div ref={detailRef} className="min-w-0 scroll-mt-2 border-t bg-card lg:max-h-[70vh] lg:overflow-y-auto lg:border-t-0">
                  <FindingDetail
                    finding={selectedFinding}
                    candidates={attackPathCandidates}
                    copiedFinding={copiedFinding}
                    onCopy={copyFinding}
                    onClose={() => setSelectedFindingId(null)}
                  />
                </div>
              )}
            </div>

            {/* Scanner coverage */}
            <div className="border-t">
              <CoverageFooter tools={tools} scanMetrics={job?.scanMetrics} />
            </div>
          </Panel>
        ) : (
          /* No evidence yet: honest empty state */
          !activeScan && (
            <>
              <EmptySheet
                icon={Shield}
                title={lifecycle === "completed" ? "No findings returned" : lifecycle === "failed" ? "Scan failed" : lifecycle === "cancelled" ? "Scan cancelled" : "No scan evidence yet"}
              >
                {lifecycle === "completed"
                  ? `${hasGaps(tools) || job?.lastError ? `Some checks did not finish, so this scan is incomplete. ${job?.lastError || ""}` : "The completed scan returned no findings."} This does not prove the repository is secure.`
                  : lifecycle === "failed"
                  ? `The scan encountered an error. ${job?.lastError || "Check the scan record for details."}`
                  : lifecycle === "cancelled"
                  ? "The scan was cancelled before completion."
                  : "Select an owned repository and queue one deep scan to begin collecting evidence."}
              </EmptySheet>

              {lifecycle !== "idle" && tools.length > 0 && (
                <div className="rounded-md border bg-card">
                  <CoverageFooter tools={tools} scanMetrics={job?.scanMetrics} />
                </div>
              )}

              {lifecycle === "idle" && (
                <ul className="grid divide-y rounded-md border border-dashed border-line-strong bg-card/60 sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
                  {STAGES.filter((stage) => STAGE_TOOL[stage.id]).map((stage) => (
                    <li key={stage.id} className="px-4 py-3">
                      <p className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-medium">{stage.label}</span>
                        <span className="font-mono text-[11px] text-muted-foreground">{STAGE_TOOL[stage.id]}</span>
                      </p>
                      <p className="mt-0.5 text-[13px] text-muted-foreground">{stage.detail}</p>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )
        )}
      </div>

      {/* ─── Cancel dialog ─── */}
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader className="pr-6">
            <DialogTitle>Stop this repository scan?</DialogTitle>
            <DialogDescription>
              ServX will stop the queued or active scan and remove the worker's temporary files. Existing completed findings are not changed.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0 sm:space-x-2">
            <Button type="button" variant="outline" onClick={() => setCancelOpen(false)}>Keep scanning</Button>
            <Button type="button" variant="destructive" onClick={() => void confirmCancel()}>Cancel scan</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
};

export default AttackPath;
