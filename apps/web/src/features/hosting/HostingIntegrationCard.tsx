import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import apiClient from '@/lib/apiClient';
import { useLocalCache } from '@/hooks/useLocalCache';
import { useConnections } from '@/features/databases/hooks';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, Panel } from '@/components/kit';
import { Button } from '@/components/ui/button';
import type { StateTone } from './components/HostingCharts';

import { 
  ServiceItem, 
  DeploymentItem, 
  ProviderUser 
} from './types';
import { PROVIDER_CONFIGS } from './constants/providerConfigs';
import { ConnectionForm } from './views/ConnectionForm';
import { ConnectedDashboard } from './views/ConnectedDashboard';

interface HostingIntegrationCardProps {
  provider?: 'Render' | 'Vercel' | 'AWS' | 'Railway' | 'DigitalOcean' | 'Fly.io' | 'Coolify';
  connectionId?: string;
}

const HostingIntegrationCard: React.FC<HostingIntegrationCardProps> = ({
  provider = 'Render',
  connectionId,
}) => {
  const [status, setStatus] = useState<'idle' | 'loading' | 'connecting' | 'connected' | 'error'>('loading');
  const [tokenInput, setTokenInput] = useState('');
  const [urlInput, setUrlInput] = useState('');
  const [aliasInput, setAliasInput] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [providerUser, setProviderUser] = useState<ProviderUser | null>(null);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [deployments, setDeployments] = useState<DeploymentItem[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [activeAccountError, setActiveAccountError] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  
  const loadingTimeoutRef = React.useRef<NodeJS.Timeout|null>(null);
  const statusRef = React.useRef(status);
  React.useEffect(() => { statusRef.current = status; }, [status]);
  const { data: cachedData, updateCache } = useLocalCache();
  const navigate = useNavigate();
  const { connections: globalConnections, loading: loadingConnections, failed: connectionsFailed, refetch: refetchGlobalConnections } = useConnections();

  useEffect(() => {
    const handleUpdate = () => {
      refetchGlobalConnections();
    };
    window.addEventListener('servx-connection-updated', handleUpdate);
    return () => window.removeEventListener('servx-connection-updated', handleUpdate);
  }, [refetchGlobalConnections]);

  const config = useMemo(() => PROVIDER_CONFIGS[provider] || PROVIDER_CONFIGS.Render, [provider]);

  const isKnownConnected = useMemo(() => {
    const dbName = {
      'vercel': 'Vercel',
      'render': 'Render',
      'railway': 'Railway',
      'digitalocean': 'DigitalOcean',
      'fly': 'Fly.io',
      'aws': 'AWS',
      'coolify': 'Coolify'
    }[config.key];
    // The browser cache is empty on a first visit, so the live list counts too
    return [...(cachedData?.connections ?? []), ...globalConnections].some((c: any) => c.provider === dbName);
  }, [cachedData, globalConnections, config.key]);
  const stillUnknown = !isKnownConnected && loadingConnections && globalConnections.length === 0;

  const accountsWithAvatars = useMemo(() => {
    return accounts.map(acc => {
      const globalConn = globalConnections?.find(c => c._id === (acc.connectionId || acc._id));
      if (globalConn) {
        return {
          ...acc,
          avatarUrl: globalConn.avatarUrl || acc.avatarUrl,
          alias: globalConn.alias || acc.alias,
        };
      }
      return acc;
    });
  }, [accounts, globalConnections]);

  /**
   * Fetches the latest status and data for the current hosting provider.
   * @param isSilent - If true, prevents showing a full-screen loading state or error message.
   */
  const fetchData = useCallback(async (isSilent = false, forceRefresh = false) => {
    let cancelled = false;
    if (!isSilent) setErrorMsg('');

    if (connectionId === 'new') {
        setStatus('idle');
        return () => { cancelled = true; };
    }

    try {
      // Phase 1: Granular Discovery - get lightweight list of all connections for this provider
      const listResponse = await apiClient.get(`/connections/hosting/${config.key}/list`);
      if (cancelled) return;

      if (listResponse.data.connected && listResponse.data.accounts && listResponse.data.accounts.length > 0) {
        const fullAccountsList = listResponse.data.accounts;
        setAccounts(fullAccountsList);
        
        const targetId = connectionId || selectedAccountId || fullAccountsList[0].connectionId;
        
        // Phase 2: Granular Fetch - only pull heavy external API data for the specific active connection
        const queryStr = forceRefresh ? `&refresh=true` : '';
        const response = await apiClient.get(`/connections/hosting/${config.key}/status?connectionId=${encodeURIComponent(targetId)}${queryStr}`);
        if (cancelled) return;

        if (response.data.connected && response.data.accounts && response.data.accounts.length > 0) {
            // The backend returns an array, but with our granular fetch it only contains the 1 targeted account
            const activeAccount = response.data.accounts[0];
            
            setSelectedAccountId(targetId);
            setProviderUser(activeAccount.user);
            setServices(activeAccount.services || []);
            setDeployments(activeAccount.deployments || []);
            setActiveAccountError(activeAccount.error || null);
            setStatus('connected');
            
            // SWR Caching - we cache the list, and we can cache the specific account data separately if needed.
            // For now, we just cache what we have to prevent loading spinners.
            if (updateCache) {
                const updatedStatuses = { 
                    ...(cachedData?.hostingStatuses || {}),
                    [config.key]: {
                        accounts: fullAccountsList,
                        activeAccountCache: {
                           [targetId]: activeAccount
                        }
                    }
                };
                updateCache({ hostingStatuses: updatedStatuses });
            }
        } else {
            setStatus('idle');
        }
      } else {
        if (listResponse.data.error && !isSilent) {
            setStatus('error');
            setErrorMsg(listResponse.data.error);
        } else {
            setStatus('idle');
        }
      }
    } catch (err: any) {
      if (cancelled) return;
      if (err.response?.status === 404) {
        setStatus('idle');
      } else {
        if (!isSilent) {
          setStatus('error');
          setErrorMsg(err.response?.data?.message || 'Failed to fetch status');
        }
      }
    } finally {
        setRefreshing(false);
        if (loadingTimeoutRef.current) clearTimeout(loadingTimeoutRef.current);
    }

    return () => { cancelled = true; };
  }, [config.key, connectionId, selectedAccountId, updateCache]);

  /**
   * Effect to handle provider switching and initial data loading with SWR pattern.
   */
  useEffect(() => {
    let cancelled = false;
    if (loadingTimeoutRef.current) clearTimeout(loadingTimeoutRef.current);

    // Initial state reset for new provider or connection switch
    setProviderUser(null);
    setServices([]);
    setDeployments([]);
    setActiveAccountError(null);
    setDisconnecting(false);
    setRefreshing(false);
    
    if (connectionId === 'new') {
        setStatus('idle');
        return;
    }
    
    if (!config) { 
        setStatus('idle'); 
        return; 
    }

    // 1. Check for cached data (SWR Pattern)
    const cachedProviderData = cachedData?.hostingStatuses?.[config.key];
    const knownConnected = isKnownConnected;

    // Artificial brief delay to allow entry animations to trigger (the "vibe" the user wants)
    const MIN_LOADING_MS = 500;
    const startTime = Date.now();

    const handleDataFetch = async (isSilent: boolean) => {
        await fetchData(isSilent);
        const elapsed = Date.now() - startTime;
        if (elapsed < MIN_LOADING_MS) {
            await new Promise(resolve => setTimeout(resolve, MIN_LOADING_MS - elapsed));
        }
        // Do NOT override status here — let fetchData be the sole authority
    };

    if (cachedProviderData?.accounts && cachedProviderData?.accounts.length > 0) {
        // We have data! Show it but stay in loading state briefly for animations
        setAccounts(cachedProviderData.accounts);
        
        const targetId = connectionId || selectedAccountId || cachedProviderData.accounts[0].connectionId;
        
        // If we have granular cache for this specific connection, load it immediately
        const activeAccount = cachedProviderData.activeAccountCache?.[targetId];
        
        if (activeAccount) {
            setSelectedAccountId(targetId);
            setProviderUser(activeAccount.user);
            setServices(activeAccount.services || []);
            setDeployments(activeAccount.deployments || []);
            setActiveAccountError(activeAccount.error || null);
        }
        
        setStatus('loading'); // Stay in loading to show skeleton
        
        handleDataFetch(true); // Revalidate in background
        return;
    }

    if (!knownConnected) {
        // Wait for the live list before offering the connect form
        setStatus(stillUnknown ? 'loading' : 'idle');
        return;
    }

    // Known connected but no data yet
    setStatus('loading');
    
    // Safety timeout
    loadingTimeoutRef.current = setTimeout(() => {
       if (!cancelled && statusRef.current === 'loading') setStatus('idle');
    }, 8000);

    handleDataFetch(false);

    return () => { 
      cancelled = true; 
      if (loadingTimeoutRef.current) clearTimeout(loadingTimeoutRef.current);
    };
  }, [provider, config.key, isKnownConnected, stillUnknown, fetchData]);

  useEffect(() => {
    if (accounts.length > 0 && selectedAccountId) {
        const activeAccount = accounts.find((a: any) => a.connectionId === selectedAccountId);
        if (activeAccount) {
            setProviderUser(activeAccount.user);
            setServices(activeAccount.services || []);
            setDeployments(activeAccount.deployments || []);
            setActiveAccountError(activeAccount.error || null);
        }
    }
  }, [selectedAccountId, accounts]);

  const handleConnect = async () => {
    if (!tokenInput.trim()) return;
    setStatus('connecting');
    setErrorMsg('');

    try {
      // For Coolify, we might need to send the instance URL
      const payload: any = { provider: config.key, token: tokenInput, name: config.label, alias: aliasInput };
      if (config.key === 'coolify' && urlInput) {
          payload.instanceUrl = urlInput;
      }

      const res = await apiClient.post(`/connections/hosting/${config.key}`, payload);

      if (res.data.message.includes('successfully')) {
        setTokenInput('');
        setUrlInput('');
        
        // Refresh the sidebar immediately
        await refetchGlobalConnections();
        window.dispatchEvent(new Event('servx-connection-updated'));
        
        // Optimistically update the cache so `isKnownConnected` becomes true instantly
        if (cachedData && updateCache) {
            const newConn = {
                id: res.data.connection._id,
                name: res.data.connection.name,
                provider: res.data.connection.provider,
                createdAt: res.data.connection.createdAt || new Date().toISOString()
            };
            
            updateCache({
                ...cachedData,
                connections: [newConn, ...(cachedData.connections || [])]
            });
        }
        
        // Now force the dashboard into loading state and fetch live data
        setStatus('loading');
        
        if (res.data.connection && res.data.connection._id) {
            // Because isKnownConnected is now true, navigate won't cause it to fall back to 'idle'
            navigate(`/hosting/${config.key}/${res.data.connection._id}`);
        } else {
            await fetchData();
        }
      }
    } catch (err: any) {
      setStatus('error');
      setErrorMsg(err.response?.data?.message || 'Could not connect. Verify your API token.');
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      await apiClient.delete(`/connections/hosting/${config.key}`);
      setStatus('idle');
      setServices([]);
      setDeployments([]);
      
      // Update local cache manually
      if (cachedData && updateCache) {
          updateCache({
              ...cachedData,
              connections: cachedData.connections.filter((c: any) => c.provider !== config.label)
          });
      }
      
      window.dispatchEvent(new Event('servx-connection-updated'));
    } catch (err) {
      toast.error(`Could not disconnect ${config.label}. Try again.`);
    } finally {
      setDisconnecting(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchData(true, true);
  };

  const timeAgo = (timestamp: number) => {
    const seconds = Math.floor((Date.now() - timestamp) / 1000);
    if (seconds < 60) return 'Just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    return `${Math.floor(hours / 24)}d ago`;
  };

  const getStateTone = (state: string): StateTone => {
    const s = (state || '').toUpperCase();
    if (['READY', 'ACTIVE', 'RUNNING', 'LIVE', 'DEPLOYED', 'HEALTHY', 'SUCCESS'].includes(s) || s.includes('SUCC')) return 'approved';
    if (['BUILDING', 'INITIALIZING', 'CONNECTING', 'WAITING', 'PENDING'].includes(s) || s.includes('PROG')) return 'hold';
    if (['ERROR', 'FAILED', 'CRASHED', 'DOWN', 'UNHEALTHY'].includes(s) || s.includes('FAIL') || s.includes('ERR')) return 'redline';
    return 'neutral';
  };

  // --- Main Render States ---
  if (status === 'loading') {
    // If we have cached data, show a skeleton that matches the dashboard layout
    if (cachedData?.hostingStatuses?.[config.key]) {
        return (
            <div className="space-y-5" aria-busy="true" aria-label={`Loading ${config.label}`}>
                <Panel>
                    <div className="flex items-center gap-4">
                        <Skeleton className="h-10 w-10" />
                        <div className="space-y-2">
                            <Skeleton className="h-5 w-32" />
                            <Skeleton className="h-3 w-48" />
                        </div>
                    </div>
                </Panel>
                <div className="grid grid-cols-2 gap-5 md:grid-cols-4">
                    {[1,2,3,4].map(i => <Skeleton key={i} className="h-20" />)}
                </div>
                <div className="grid gap-5 xl:grid-cols-3">
                    <Skeleton className="h-52" />
                    <Skeleton className="h-52" />
                    <Skeleton className="h-52" />
                </div>
                <Skeleton className="h-40 w-full" />
            </div>
        );
    }

    return (
      <Panel>
        <div className="flex flex-col items-center justify-center gap-3 py-12" role="status">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          <p className="text-sm text-muted-foreground">Communicating with {config.label}…</p>
        </div>
      </Panel>
    );
  }

  if (status === 'connected') {
    return (
        <ConnectedDashboard 
            config={config}
            providerUser={providerUser}
            services={services}
            deployments={deployments}
            accounts={accountsWithAvatars}
            selectedAccountId={selectedAccountId}
            activeAccountError={activeAccountError}
            refreshing={refreshing}
            disconnecting={disconnecting}
            onRefresh={handleRefresh}
            onDisconnect={handleDisconnect}
            timeAgo={timeAgo}
            getStateTone={getStateTone}
        />
    );
  }

  // An account was asked for by id, but the list it is on did not load
  if (connectionsFailed && !isKnownConnected && connectionId && connectionId !== 'new') {
    return (
      <EmptyState
        icon={AlertTriangle}
        title="Could not load this account"
        action={<Button variant="outline" onClick={() => refetchGlobalConnections()}>Try again</Button>}
      >
        Your connection is safe. ServX could not reach its own server.
      </EmptyState>
    );
  }

  // --- Setup Form ---
  return (
    <ConnectionForm 
        config={config}
        tokenInput={tokenInput}
        setTokenInput={setTokenInput}
        urlInput={urlInput}
        setUrlInput={setUrlInput}
        aliasInput={aliasInput}
        setAliasInput={setAliasInput}
        showToken={showToken}
        setShowToken={setShowToken}
        status={status}
        setStatus={setStatus}
        errorMsg={errorMsg}
        handleConnect={handleConnect}
    />
  );
};

export default HostingIntegrationCard;
