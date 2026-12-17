import React, { useState, useEffect } from 'react';
import { PageLayout } from '@/components/layout/PageLayout';
import { motion } from 'framer-motion';
import { Mail, Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useSearchParams } from 'react-router-dom';
import { useGmailStatus, useGmailInbox, useGoogleAuthUrl } from './hooks';
import { connectGmail } from './api';
import { EmailError } from './types';

const OAUTH_STATE_KEY = 'gmail_oauth_state';

const OAUTH_ERRORS: Record<string, string> = {
  oauth_failed: 'Google sign-in was cancelled or refused.',
  missing_code_or_state: 'Google did not return a complete response. Please try again.',
};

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
      title="Communications Hub" 
      subtitle="Manage your connected inboxes"
      fullWidth={true}
      headerContent={
        isConnected && (
          <div className="flex items-center gap-4">
             <Button 
                variant="ghost" 
                size="sm" 
                onClick={handleRefresh} 
                disabled={isLoadingEmails}
                className="text-gray-500 hover:text-black hover:bg-gray-100 bg-white rounded-xl"
              >
                <RefreshCw className={`w-4 h-4 mr-2 ${isLoadingEmails ? 'animate-spin' : ''}`} />
                Refresh
              </Button>
          </div>
        )
      }
    >
        <div className="w-full">
            {isLoadingStatus ? (
              <div className="flex items-center justify-center h-64">
                <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
              </div>
            ) : statusFailed ? (
              <p className="py-24 text-center text-sm text-gray-500">Could not check your Gmail connection. Please reload the page.</p>
            ) : !isConnected ? (
              /* Connection UI */
              <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white p-10 rounded-2xl border border-gray-200 shadow-sm max-w-md mx-auto mt-12 text-center relative overflow-hidden"
              >
                <div className="absolute -top-32 -right-32 h-64 w-64 rounded-full bg-blue-100 blur-[100px]" />
                <div className="absolute -bottom-32 -left-32 h-64 w-64 rounded-full bg-blue-50 blur-[100px]" />
                
                <div className="relative z-10">
                  <div className="w-16 h-16 bg-white rounded-2xl flex items-center justify-center mx-auto mb-6 border border-gray-200 shadow-sm">
                    <svg viewBox="0 0 24 24" className="w-8 h-8" xmlns="http://www.w3.org/2000/svg">
                      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                    </svg>
                  </div>
                  
                  <h2 className="text-2xl font-bold text-black mb-2">Connect Gmail</h2>
                  <p className="text-gray-500 text-sm mb-8">
                    Link your Google account to read your emails directly inside the ServX dashboard.
                  </p>

                  {shownError && (
                    <div className="mb-6 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-red-600 text-sm text-left">
                      <AlertCircle className="w-4 h-4 flex-shrink-0" />
                      <span>{shownError}</span>
                    </div>
                  )}

                  <Button
                    onClick={handleConnect}
                    disabled={isConnecting}
                    className="w-full h-12 bg-black hover:bg-gray-900 text-white font-medium text-sm rounded-xl"
                  >
                    {isConnecting ? (
                      <Loader2 className="w-5 h-5 animate-spin text-white" />
                    ) : (
                      <>
                        <svg className="w-5 h-5 mr-3" viewBox="0 0 24 24">
                          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                        </svg>
                        Continue with Google
                      </>
                    )}
                  </Button>
                </div>
              </motion.div>
            ) : (
              /* Inbox Viewer */
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="flex flex-col gap-6"
              >
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-semibold text-black">Recent Emails</h2>
                  {!inboxError && <Badge variant="outline" className="border-blue-200 bg-blue-50 text-blue-600">
                    <span className="relative flex h-1.5 w-1.5 mr-1.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-500 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-blue-500"></span>
                    </span>
                    Connected
                  </Badge>}
                </div>

                {shownError && (
                  <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex items-center gap-3 text-red-600">
                    <AlertCircle className="w-5 h-5 flex-shrink-0" />
                    <p className="text-sm flex-1">{shownError}</p>
                    {inboxError && (
                      <Button variant="outline" size="sm" onClick={handleConnect} disabled={isConnecting} className="rounded-xl">
                        Reconnect Gmail
                      </Button>
                    )}
                  </div>
                )}

                <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                  {isLoadingEmails ? (
                    <div className="flex flex-col items-center justify-center h-64 text-gray-500">
                      <Loader2 className="w-8 h-8 animate-spin text-blue-500 mb-4" />
                      <p className="text-sm">Fetching your inbox...</p>
                    </div>
                  ) : inboxError ? (
                    <div className="flex flex-col items-center justify-center h-64 text-gray-500">
                      <Mail className="w-12 h-12 mb-4 opacity-20" />
                      <p>Your inbox could not be loaded.</p>
                    </div>
                  ) : emails.length === 0 ? (
                    <div className="flex flex-col items-center justify-center h-64 text-gray-500">
                      <Mail className="w-12 h-12 mb-4 opacity-20" />
                      <p>No recent emails found.</p>
                    </div>
                  ) : (
                    <div className="divide-y divide-gray-100">
                      {emails.map((email) => {
                        // Extract just the name or email from the 'From' header
                        const fromMatch = email.from.match(/^(.*?)\s*</);
                        const senderName = fromMatch ? fromMatch[1].replace(/"/g, '') : email.from;
                        
                        return (
                          <div key={email.id} className="p-4">
                            <div className="flex items-start justify-between gap-4 mb-1">
                              <h4 className="font-medium text-black truncate pr-4">{senderName}</h4>
                              <span className="text-xs text-gray-500 whitespace-nowrap flex-shrink-0">
                                {new Date(email.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <h5 className="text-sm text-gray-900 font-medium mb-1 truncate">{email.subject}</h5>
                            <p className="text-xs text-gray-500 line-clamp-2 leading-relaxed" dangerouslySetInnerHTML={{ __html: email.snippet }} />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </motion.div>
            )}
          </div>
    </PageLayout>
  );
};

export default Emails;
