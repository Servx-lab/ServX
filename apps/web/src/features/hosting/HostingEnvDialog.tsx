import React, { useEffect, useState, useCallback } from 'react';
import { Brackets, Loader2 } from 'lucide-react';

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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

import { fetchHostingEnvVariables } from './api';
import { SettingsCompare } from './components/SettingsCompare';
import type { HostingEnvVariable, ProviderConfig } from './types';
import { CopyButton } from "@/components/vendor/arc/copy-button";

function maskValue(v: string): string {
  if (!v) return '—';
  if (v.length <= 8) return '••••••••';
  return `${v.slice(0, 2)}${'•'.repeat(Math.min(12, v.length - 4))}${v.slice(-2)}`;
}

/** One line of a .env file. */
export function formatLine({ key, value, hidden }: HostingEnvVariable): string {
  if (hidden) return `# ${key}: ${hidden}`;
  if (!/[\s#"'=\\$`]/.test(value)) return `${key}=${value}`;
  if (!/['\r\n]/.test(value)) return `${key}='${value}'`; // taken as it is
  return `${key}="${value.replace(/["\\$`]/g, '\\$&').replace(/\r?\n/g, '\\n')}"`;
}

export function HostingEnvDialog({
  provider,
  serviceId,
  serviceName,
  connectionId,
}: {
  provider: ProviderConfig;
  connectionId: string;
  serviceId: string;
  serviceName: string;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [variables, setVariables] = useState<HostingEnvVariable[]>([]);
  const [notice, setNotice] = useState<string>();
  const [tab, setTab] = useState('variables');
  const [showValues, setShowValues] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const answer = await fetchHostingEnvVariables(provider.key, serviceId, connectionId);
      setVariables(answer.variables);
      setNotice(answer.notice);
    } catch (e: unknown) {
      const ax = e as { response?: { data?: { message?: string } } };
      const msg = ax.response?.data?.message;
      setError(msg || 'Failed to load environment variables.');
      setVariables([]);
    } finally {
      setLoading(false);
    }
  }, [provider.key, serviceId, connectionId]);

  useEffect(() => {
    if (open) {
      void load();
      setShowValues(false);
      setTab('variables');
    }
  }, [open, load]);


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
            <span> · {provider.label}</span>
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="h-10 w-full border-t px-4">
            <TabsTrigger value="variables" className="h-10">Variables</TabsTrigger>
            <TabsTrigger value="compare" className="h-10">Compare</TabsTrigger>
          </TabsList>
        </Tabs>

        {tab === 'compare' ? <SettingsCompare connectionId={connectionId} serviceId={serviceId} /> : <>
        <div className="flex flex-wrap items-center gap-3 border-b px-6 py-3">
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
          <CopyButton
            value={variables.map(formatLine).join('\n')}
            label="Copy all"
            className="ml-auto"
            disabled={loading || variables.length === 0}
          />
        </div>

        <p className="px-6 pt-3 text-[12px] text-muted-foreground">
          Fetched with your encrypted API token. ServX does not store these values.
        </p>

        {!loading && notice && <p className="px-6 pt-2 text-[12px] text-hold" role="status">{notice}</p>}

        <div className="flex-1 overflow-auto px-6 py-4">
          {loading && (
            <div className="flex items-center justify-center gap-2 py-12 text-muted-foreground" role="status">
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-sm">Loading…</span>
            </div>
          )}
          {!loading && error && <p className="py-4 text-sm text-redline" role="alert">{error}</p>}
          {!loading && !error && variables.length === 0 && (
            <p className="py-8 text-center text-sm text-muted-foreground">This service has no environment variables.</p>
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
                    {v.target || v.from ? <div className="mt-0.5 text-[11px] text-muted-foreground">{[v.target, v.from].filter(Boolean).join(' · ')}</div> : null}
                    <div className="mt-1 whitespace-pre-wrap break-all text-muted-foreground">
                      {v.hidden ?? (showValues ? v.value || '—' : maskValue(v.value))}
                    </div>
                  </div>
                  {!v.hidden && <CopyButton value={formatLine(v)} label={`Copy ${v.key}`} iconOnly variant="plain" className="shrink-0" />}
                </li>
              ))}
            </ul>
          )}
        </div>
        </>}
      </DialogContent>
    </Dialog>
  );
}
