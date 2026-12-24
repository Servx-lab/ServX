import React, { useState } from 'react';
import { Globe, Key, Loader2, Shield, AlertCircle, ChevronRight, ArrowLeft, Eye, EyeOff, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Panel, Status } from '@/components/kit';
import { cn } from '@/lib/utils';
import { ProviderConfig } from '../types';
import { CopyButton } from "@/components/vendor/arc/copy-button";

interface ConnectionFormProps {
  config: ProviderConfig;
  tokenInput: string;
  setTokenInput: (val: string) => void;
  urlInput: string;
  setUrlInput: (val: string) => void;
  aliasInput: string;
  setAliasInput: (val: string) => void;
  showToken: boolean;
  setShowToken: (val: boolean) => void;
  status: string;
  setStatus: (val: any) => void;
  errorMsg: string;
  handleConnect: () => Promise<void>;
}

export const ConnectionForm: React.FC<ConnectionFormProps> = ({
  config,
  tokenInput,
  setTokenInput,
  urlInput,
  setUrlInput,
  aliasInput,
  setAliasInput,
  showToken,
  setShowToken,
  status,
  setStatus,
  errorMsg,
  handleConnect
}) => {
  const [activeStep, setActiveStep] = useState<1 | 2>(1);

  const handleNextStep = () => {
    setActiveStep(2);
  };

  const handlePrevStep = () => {
    setActiveStep(1);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    await handleConnect();
  };

  const stepButton = (step: 1 | 2, label: string, disabled = false, onClick: () => void = () => setActiveStep(step)) => (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-current={activeStep === step ? 'step' : undefined}
      className={cn(
        'flex h-8 items-center gap-2 rounded-full px-1 pr-3.5 text-[13px] font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50',
        activeStep === step
          ? 'bg-brand text-brand-foreground'
          : 'bg-secondary text-muted-foreground hover:text-foreground',
      )}
    >
      <span className="grid h-6 w-6 place-items-center rounded-full bg-card text-xs font-semibold text-foreground">{step}</span>
      {label}
    </button>
  );

  return (
    <Panel
      title={`Connect ${config.label}`}
      description="Two steps: get a key from the provider, then paste it here."
      actions={
        <div className="flex items-center gap-2">
          {stepButton(1, 'Get a key')}
          <ChevronRight className="h-3 w-3 text-muted-foreground" aria-hidden />
          {stepButton(2, 'Paste it', !tokenInput.trim() && activeStep === 1, () => { if (tokenInput.trim() || activeStep === 2) setActiveStep(2); })}
        </div>
      }
      flush
    >
      <div className="w-full px-5 pb-8 pt-4 md:px-6">
        {activeStep === 1 ? (
          <div className="space-y-5">
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-secondary [&>svg]:h-5 [&>svg]:w-5">{config.logoSmall}</div>
              <div className="min-w-0">
                <h3 className="font-display text-lg font-bold leading-tight tracking-tight">{config.guideTitle}</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{config.guideSubtitle}</p>
              </div>
            </div>

            {/* Direct link & copy key name */}
            <div className="flex flex-wrap items-center gap-3">
              {config.tokenPageUrl && (
                <Button asChild variant="outline" size="sm">
                  <a href={config.tokenPageUrl} target="_blank" rel="noopener noreferrer">
                    {config.tokenPageLabel || 'Get API Key'}
                    <ExternalLink />
                  </a>
                </Button>
              )}

              {config.defaultKeyName && (
                <div className="flex items-center gap-2 rounded-full bg-secondary py-1 pl-4 pr-1">
                  <span className="label">Recommended key name</span>
                  <code className="font-mono text-[12.5px] font-semibold">{config.defaultKeyName}</code>
                  <CopyButton value={config.defaultKeyName} label="Copy name" variant="plain" className="ml-auto" />
                </div>
              )}
            </div>

            {/* Guide steps */}
            <ol className="space-y-2">
              {config.steps.map((step, i) => (
                <li key={i} className="flex items-start gap-3 rounded-2xl bg-secondary/60 p-4">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand/15 text-[13px] text-brand font-semibold">{i + 1}</span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{step.title}</p>
                    <p className="mt-0.5 text-[13px] leading-normal text-muted-foreground">{step.detail}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="flex justify-end">
              <Button type="button" onClick={handleNextStep}>
                I have my API Key
                <ChevronRight />
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div>
              <h3 className="font-display text-lg font-bold leading-tight tracking-tight">Paste the key and connect</h3>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                Enter the generated token or key details below to establish a secure, AES-256 encrypted link with your {config.label} account.
              </p>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-4">
              {config.key === 'coolify' && (
                <div className="space-y-2">
                  <Label htmlFor="hosting-instance-url">Instance URL</Label>
                  <div className="relative">
                    <Globe className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="hosting-instance-url"
                      type="url"
                      placeholder="https://app.coolify.io"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      className="pl-11 font-mono text-[13px]"
                      required
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="hosting-token">{config.tokenLabel}</Label>
                <div className="relative">
                  <Key className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="hosting-token"
                    type={showToken ? 'text' : 'password'}
                    placeholder={config.placeholder}
                    value={tokenInput}
                    onChange={(e) => { setTokenInput(e.target.value); if (status === 'error') setStatus('idle'); }}
                    className="pl-11 pr-11 font-mono text-[13px]"
                    autoComplete="off"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken(!showToken)}
                    aria-label={showToken ? 'Hide token' : 'Show token'}
                    className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-xl text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground"
                  >
                    {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {errorMsg && status === 'error' && (
                <div role="alert" className="flex items-start gap-2.5 rounded-2xl bg-redline/10 p-4 text-[13px] text-redline">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex items-center justify-between gap-4 border-t pt-4">
                <Button
                  type="button"
                  variant="outline"
                  onClick={handlePrevStep}
                  disabled={status === 'connecting'}
                >
                  <ArrowLeft />
                  Back
                </Button>

                <Button
                  type="submit"
                  disabled={status === 'connecting' || !tokenInput.trim()}
                >
                  {status === 'connecting' ? (
                    <>
                      <Loader2 className="animate-spin" />
                      Saving Token...
                    </>
                  ) : (
                    <>
                      Connect Account
                      <ChevronRight />
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        )}
      </div>

      {/* Security note and state */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4 md:px-6">
        <p className="flex items-center gap-2 text-[12px] text-muted-foreground">
          <Shield className="h-3 w-3 shrink-0" aria-hidden />
          All connection credentials are AES-256 encrypted before secure storage
        </p>

        {status === 'error' && (
          <Status tone="redline">
            <AlertCircle className="h-3 w-3" aria-hidden /> Connection Failed
          </Status>
        )}
        {status === 'connecting' && (
          <Status tone="hold" dot={false}>
            <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> In Progress...
          </Status>
        )}
      </div>
    </Panel>
  );
};
