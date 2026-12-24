import React, { useState, useEffect } from 'react';
import { PageLayout } from '@/components/layout/PageLayout';
import { Mail, Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { EmptySheet, Panel, Status } from "@/components/drawing";
import { useSearchParams } from 'react-router-dom';
import { useGmailStatus, useGmailInbox, useGoogleAuthUrl } from './hooks';
import { connectGmail } from './api';
import { EmailError } from './types';

const OAUTH_STATE_KEY = 'gmail_oauth_state';

const OAUTH_ERRORS: Record<string, string> = {
  oauth_failed: 'Google sign-in was cancelled or refused.',
  missing_code_or_state: 'Google did not return a complete response. Please try again.',
};

/** Google "G" in its brand colours (third-party logo, keeps its own palette). */
const GoogleMark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
);

const Emails = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<EmailError>(null);

  // Hooks
  const { 
    data: statusData, 
    isLoading: isLoadingStatus, 
    isError: statusFailed,
    refetch: refetchStatus 
  } = useGmailStatus();
  
  const isConnected = statusData?.connected || false;

  const { 
    data: emails = [], 
    isLoading: isLoadingEmails, 
    error: inboxError,
    refetch: refetchEmails 
  } = useGmailInbox(isConnected);

  const { refetch: fetchAuthUrl } = useGoogleAuthUrl();

  useEffect(() => {
    const oauthError = searchParams.get('gmail_error');
    const code = searchParams.get('google_code');
    const state = searchParams.get('google_state');
    if (!oauthError && !code) return;

    const expectedState = sessionStorage.getItem(OAUTH_STATE_KEY);
    sessionStorage.removeItem(OAUTH_STATE_KEY);
    setSearchParams({}, { replace: true });

    if (oauthError || !code) {
      setError(OAUTH_ERRORS[oauthError ?? ''] ?? 'Connecting Gmail failed. Please try again.');
      return;
    }
    // Someone else's link must not connect their inbox to this account
    if (!state || state !== expectedState) {
      setError('This Gmail connection was not started in this tab. Please try again.');
      return;
    }

    setIsConnecting(true);
    connectGmail(code)
      .then(() => {
        refetchStatus();
        refetchEmails();
      })
      .catch((err) => setError(err.response?.data?.message || 'Connecting Gmail failed. Please try again.'))
      .finally(() => setIsConnecting(false));
  }, [searchParams, setSearchParams, refetchStatus, refetchEmails]);

  // The API drops the connection when Google has revoked access, so ask again for the status
  useEffect(() => {
    if (inboxError) refetchStatus();
  }, [inboxError, refetchStatus]);

  const inboxErrorMessage = inboxError
    ? (inboxError as any).response?.data?.message || 'Gmail could not be reached. Try refreshing.'
    : null;
  const shownError = error || inboxErrorMessage;

  const handleConnect = async () => {
    setIsConnecting(true);
    setError(null);
    try {
      const { data } = await fetchAuthUrl();
      if (data?.url) {
        sessionStorage.setItem(OAUTH_STATE_KEY, new URL(data.url).searchParams.get('state') ?? '');
        window.location.href = data.url;
      } else {
        throw new Error('No auth URL returned');
      }
    } catch (err) {
      console.error('Failed to get OAuth URL', err);
      setError('Failed to initiate connection. Please try again.');
      setIsConnecting(false);
    }
  };

  const handleRefresh = () => {
    refetchEmails();
  };

  return (
    <PageLayout 
      title="Emails"
      subtitle="Manage your connected inboxes"
      fullWidth={true}
      headerContent={
        isConnected && (
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isLoadingEmails}
          >
            <RefreshCw className={`h-4 w-4 ${isLoadingEmails ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        )
      }
    >
      <div className="w-full animate-sheet-in">
        {isLoadingStatus ? (
          <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted-foreground" role="status">
            <Loader2 className="h-4 w-4 animate-spin" />
            Checking your Gmail connection...
          </div>
        ) : statusFailed ? (
          <EmptySheet icon={AlertCircle} title="Could not check your Gmail connection. Please reload the page." className="mx-auto max-w-xl" />
        ) : !isConnected ? (
          /* Connection UI */
          <EmptySheet
            icon={GoogleMark}
            title="Connect Gmail"
            className="mx-auto max-w-xl"
            action={
              <Button variant="outline" onClick={handleConnect} disabled={isConnecting}>
                {isConnecting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <GoogleMark className="h-4 w-4" />
                    Continue with Google
                  </>
                )}
              </Button>
            }
          >
            <p>Link your Google account to read your emails directly inside the ServX dashboard.</p>
            {shownError && (
              <div role="alert" className="mt-4 flex items-start gap-2 rounded-sm border border-redline/50 bg-redline/10 p-3 text-left text-sm text-redline">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{shownError}</span>
              </div>
            )}
          </EmptySheet>
        ) : (
          /* Inbox Viewer */
          <div className="flex flex-col gap-5">
            {shownError && (
              <div role="alert" className="flex flex-wrap items-center gap-3 rounded-sm border border-redline/50 bg-redline/10 p-3 text-redline">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <p className="min-w-0 flex-1 text-sm">{shownError}</p>
                {inboxError && (
                  <Button variant="outline" size="sm" onClick={handleConnect} disabled={isConnecting}>
                    Reconnect Gmail
                  </Button>
                )}
              </div>
            )}

            <Panel
              title="Recent Emails"
              actions={!inboxError && <Status tone="approved">Connected</Status>}
              bodyClassName="p-0"
            >
              {isLoadingEmails ? (
                <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground" role="status">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Fetching your inbox...
                </div>
              ) : inboxError ? (
                <div className="p-4">
                  <EmptySheet icon={Mail} title="Your inbox could not be loaded." />
                </div>
              ) : emails.length === 0 ? (
                <div className="p-4">
                  <EmptySheet icon={Mail} title="No recent emails">
                    New mail to your connected inbox appears here.
                  </EmptySheet>
                </div>
              ) : (
                <ul>
                  {emails.map((email) => {
                    // Extract just the name or email from the 'From' header
                    const fromMatch = email.from.match(/^(.*?)\s*</);
                    const senderName = fromMatch ? fromMatch[1].replace(/"/g, '') : email.from;

                    return (
                      <li key={email.id} className="border-b px-4 py-3 last:border-b-0 hover:bg-accent/60">
                        <div className="flex items-start justify-between gap-4">
                          <h3 className="min-w-0 truncate text-sm font-semibold">{senderName}</h3>
                          <span className="shrink-0 whitespace-nowrap font-mono text-[11px] text-muted-foreground">
                            {new Date(email.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-sm">{email.subject}</p>
                        <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-muted-foreground" dangerouslySetInnerHTML={{ __html: email.snippet }} />
                      </li>
                    );
                  })}
                </ul>
              )}
            </Panel>
          </div>
        )}
      </div>
    </PageLayout>
  );
};

export default Emails;
