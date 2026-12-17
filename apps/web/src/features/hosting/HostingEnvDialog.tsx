import React, { useEffect, useState, useCallback } from 'react';
import { Brackets, Copy, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';

import { fetchHostingEnvVariables } from './api';
import type { HostingEnvVariable } from './types';

function maskValue(v: string): string {
  if (!v) return '—';
  if (v.length <= 8) return '••••••••';
  return `${v.slice(0, 2)}${'•'.repeat(Math.min(12, v.length - 4))}${v.slice(-2)}`;
}

function formatEnvFile(vars: HostingEnvVariable[]): string {
  return vars
    .filter((x) => x.key)
    .map((x) => {
      const val = x.value ?? '';
      if (/[\r\n]/.test(val)) {
        return `${x.key}="${val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
      }
      if (/[#\s"'=]/.test(val)) {
        return `${x.key}="${val.replace(/"/g, '\\"')}"`;
      }
      return `${x.key}=${val}`;
    })
    .join('\n');
}

function formatLine(v: HostingEnvVariable): string {
  const val = v.value ?? '';
  if (/[\r\n]/.test(val)) {
    return `${v.key}="${val.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  if (/[#\s"'=]/.test(val)) {
    return `${v.key}="${val.replace(/"/g, '\\"')}"`;
  }
  return `${v.key}=${val}`;
}

export function HostingEnvDialog({
  providerKey,
  serviceId,
  serviceName,
}: {
  providerKey: string;
  serviceId: string;
  serviceName: string;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [variables, setVariables] = useState<HostingEnvVariable[]>([]);
  const [showValues, setShowValues] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchHostingEnvVariables(providerKey, serviceId);
      setVariables(rows);
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { message?: string } } };
      const msg = ax.response?.data?.message;
      setError(msg || 'Failed to load environment variables.');
      setVariables([]);
    } finally {
      setLoading(false);
    }
  }, [providerKey, serviceId]);

  useEffect(() => {
    if (open) {
      void load();
      setShowValues(false);
    }
  }, [open, load]);

  const copyAll = async () => {
    const text = formatEnvFile(variables);
    await navigator.clipboard.writeText(text);
    toast.success('Copied environment block');
  };

  const copyLine = async (v: HostingEnvVariable) => {
    await navigator.clipboard.writeText(formatLine(v));
    toast.success(`Copied ${v.key}`);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 shrink-0 gap-1.5 px-2 text-[12px]"
        onClick={() => setOpen(true)}
      >
        <Brackets className="h-3.5 w-3.5" aria-hidden />
        Env
      </Button>
      <DialogContent className="flex max-h-[85vh] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl">
        <DialogHeader className="px-6 pb-3 pt-6">
          <DialogTitle className="text-left">Environment variables</DialogTitle>
          <DialogDescription className="text-left font-mono text-[12px]">
            {serviceName}
            <span> · {providerKey}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-3 border-y px-6 py-3">
          <div className="flex items-center gap-2">
            <Checkbox
              id="show-env-values"
              checked={showValues}
              onCheckedChange={(c) => setShowValues(c === true)}
            />
            <Label htmlFor="show-env-values" className="cursor-pointer text-sm font-normal">
              Show values
            </Label>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ml-auto"
            disabled={loading || variables.length === 0}
            onClick={() => void copyAll()}
          >
            <Copy className="h-3.5 w-3.5" />
            Copy app
          </Button>
        </div>

        <p className="px-6 pt-3 text-[12px] text-muted-foreground">
          Fetched with your encrypted API token. ServX does not store these values.
        </p>

        <div className="flex-1 overflow-auto px-6 py-4">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-12 text-muted-foreground" role="status">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">Loading…</span>
            </div>
          )}
          {!loading && error && <p className="py-4 text-sm text-redline" role="alert">{error}</p>}
          {!loading && !error && variables.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">No variables returned by the provider.</p>
          )}
          {!loading && !error && variables.length > 0 && (
            <ul className="rounded-sm border font-mono text-[12px]">
              {variables.map((v, i) => (
                <li
                  key={`${v.key}-${i}`}
                  className="group flex items-start gap-2 border-b px-3 py-2 last:border-b-0"
                >
                  <div className="min-w-0 flex-1">
                    <div className="break-all font-semibold">{v.key}</div>
                    {v.target ? <div className="mt-0.5 text-[11px] text-muted-foreground">{v.target}</div> : null}
                    <div className="mt-1 whitespace-pre-wrap break-all text-muted-foreground">
                      {showValues ? v.value || '—' : maskValue(v.value)}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 shrink-0"
                    title="Copy line"
                    aria-label={`Copy ${v.key}`}
                    onClick={() => void copyLine(v)}
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
