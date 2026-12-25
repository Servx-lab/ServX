import React, { useEffect, useState, ReactNode } from 'react';
import { ServXContext } from './useServX';

export interface ServXProviderProps {
  /**
   * The unique PIN generated from the ServX Operations Dashboard.
   */
  projectKey: string;
  
  /**
   * Your application components.
   */
  children: ReactNode;

  /**
   * If true, it bypasses the default full-screen maintenance takeover UI, 
   * allowing you to use `useServX()` to build your own custom fallback.
   */
  customFallback?: boolean;

  /**
   * Optional base API URL. Defaults to the official ServX production API.
   */
  baseUrl?: string;
  
  /**
   * Interval to poll the backend for changes in milliseconds. Defaults to 15000 (15 seconds).
   */
  pollingIntervalMs?: number;
}

/**
 * The core ServX Provider wrapper.
 * Places a protective shell around your application to listen for Remote Kill Switch toggles.
 */
export function ServXProvider({ 
  projectKey, 
  children, 
  customFallback = false,
  baseUrl = 'https://servx-ofak.onrender.com',
  pollingIntervalMs = 15000
}: ServXProviderProps) {
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [isChecking, setIsChecking] = useState(true);

  useEffect(() => {
    if (!projectKey) {
      console.warn('[ServX] Warning: No projectKey provided to ServXProvider. Maintenance checks are disabled.');
      setIsChecking(false);
      return;
    }

    // The last known state, so a reload during maintenance does not show the app first, or for as long as ServX is away
    const storageKey = `servx:${projectKey}`;
    const show = (on: boolean) => {
      setIsMaintenance(on);
      try {
        if (on) localStorage.setItem(storageKey, '1');
        else localStorage.removeItem(storageKey);
      } catch {
        // Storage is blocked: the state then lives as long as the page
      }
    };
    try {
      setIsMaintenance(localStorage.getItem(storageKey) === '1');
    } catch {
      // Same
    }

    let warned = false;
    const warnOnce = (message: string) => {
      if (!warned) console.warn(`[ServX] ${message}`);
      warned = true;
    };

    let running: AbortController | undefined;
    const checkStatus = async () => {
      // A new check replaces a slow one, so an old answer never arrives last
      running?.abort();
      const check = new AbortController();
      running = check;
      const timeout = setTimeout(() => check.abort(), 10_000);
      try {
        // No custom headers: they would need a CORS preflight for every check
        const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/api/repositories/sdk/${encodeURIComponent(projectKey)}/status`, {
          cache: 'no-store',
          signal: check.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (typeof data.isMaintenance !== 'boolean') throw new Error('unexpected answer');
        if (running !== check) return;
        show(data.isMaintenance);
        if (data.known === false) warnOnce('ServX does not know this projectKey, so its maintenance switch does nothing. Copy the PIN again from Global Operations.');
        else warned = false;
      } catch (err: any) {
        // ServX being away must never change the app, nor stop the checks
        if (running === check) warnOnce(`Could not check for maintenance mode; keeping the current state and trying again. ${err?.message ?? ''}`);
      } finally {
        clearTimeout(timeout);
        if (running === check) setIsChecking(false);
      }
    };

    // No checks while the tab is hidden, and one right away when it comes back
    let interval: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      clearInterval(interval);
      if (document.visibilityState === 'hidden') return;
      checkStatus();
      interval = setInterval(checkStatus, pollingIntervalMs);
    };
    // A page that opens in the background still needs its first answer
    if (document.visibilityState === 'hidden') checkStatus();
    start();
    document.addEventListener('visibilitychange', start);

    return () => {
      document.removeEventListener('visibilitychange', start);
      clearInterval(interval);
      const last = running;
      running = undefined;
      last?.abort();
    };
  }, [projectKey, baseUrl, pollingIntervalMs]);

  // If the user opted to handle the UI themselves, we just provide the state context
  if (customFallback) {
    return (
      <ServXContext.Provider value={{ isMaintenance, isChecking }}>
        {children}
      </ServXContext.Provider>
    );
  }

  // If maintenance is triggered and we use default fallback, render the hard block UI
  if (isMaintenance) {
    return (
      <div role="status" style={{
        position: 'fixed',
        top: 0, left: 0, right: 0, bottom: 0,
        backgroundColor: '#0f172a', // Tailwind slate-900
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'white',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        zIndex: 9999999,
        padding: '2rem',
        textAlign: 'center'
      }}>
        <div style={{
          background: 'rgba(255, 255, 255, 0.05)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          padding: '3rem 2rem',
          borderRadius: '1.5rem',
          maxWidth: '500px',
          width: '100%',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)'
        }}>
          {/* Animated pulsing icon effect */}
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '4rem',
            height: '4rem',
            borderRadius: '9999px',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            marginBottom: '1.5rem',
            border: '1px solid rgba(239, 68, 68, 0.2)'
          }}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18.36 6.64a9 9 0 1 1-12.73 0"></path>
              <line x1="12" y1="2" x2="12" y2="12"></line>
            </svg>
          </div>
          <h1 style={{ margin: '0 0 1rem 0', fontSize: '1.5rem', fontWeight: 800, letterSpacing: '-0.025em' }}>
            Down for maintenance
          </h1>
          <p style={{ margin: 0, color: '#94a3b8', fontSize: '0.875rem', lineHeight: 1.6 }}>
            This site is closed for a moment. It comes back on its own, so there is no need to reload the page.
          </p>
        </div>
      </div>
    );
  }

  // Normal rendering
  return (
    <ServXContext.Provider value={{ isMaintenance, isChecking }}>
      {children}
    </ServXContext.Provider>
  );
}
