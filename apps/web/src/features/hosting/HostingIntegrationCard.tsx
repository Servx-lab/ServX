import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { Loader2, ServerCrash } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import apiClient from '@/lib/apiClient';
import { useLocalCache } from '@/hooks/useLocalCache';
import { useConnections } from '@/features/databases/hooks';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { EmptySheet, Panel } from '@/components/drawing';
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
  const [status, setStatus] = useState<'idle' | 'loading' | 'connecting' | 'connected' | 'error' | 'unreachable'>('loading');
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
  
  const latestFetch = useRef(0);
  const { data: cachedData, updateCache } = useLocalCache();
  const navigate = useNavigate();
  const { connections: globalConnections, refetch: refetchGlobalConnections } = useConnections();

  useEffect(() => {
    const handleUpdate = () => {
      refetchGlobalConnections();
    };
    window.addEventListener('servx-connection-updated', handleUpdate);
    return () => window.removeEventListener('servx-connection-updated', handleUpdate);
  }, [refetchGlobalConnections]);

  const config = useMemo(() => PROVIDER_CONFIGS[provider] || PROVIDER_CONFIGS.Render, [provider]);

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

  const showAccount = (accountId: string, account: any) => {
    setSelectedAccountId(accountId);
    setProviderUser(account.user);
    setServices(account.services || []);
    setDeployments(account.deployments || []);
    setActiveAccountError(account.error || null);
  };

  const cachedStatuses = useRef(cachedData?.hostingStatuses);
  cachedStatuses.current = cachedData?.hostingStatuses;

  /**
   * Lists the accounts of this provider, then loads the one on screen.
   * The server is always asked: the browser's copy can be missing or old.
   */
  const fetchData = useCallback(async (forceRefresh = false) => {
    if (connectionId === 'new') {
      setStatus('idle');
      return;
    }
    const fetchId = ++latestFetch.current;
    const outdated = () => fetchId !== latestFetch.current;

    try {
      const { data: list } = await apiClient.get(`/connections/hosting/${config.key}/list`);
      if (outdated()) return;
      if (!list.connected || !list.accounts?.length) {
        setAccounts([]);
        setStatus('idle');
        return;
      }
      setAccounts(list.accounts);

      const targetId: string = connectionId || list.accounts[0].connectionId;
      const { data: detail } = await apiClient.get(`/connections/hosting/${config.key}/status`, {
        params: { connectionId: targetId, ...(forceRefresh && { refresh: true }) },
      });
      if (outdated()) return;
      const account = detail.accounts?.[0];
      if (!detail.connected || !account) {
        setStatus('idle');
        return;
      }

      showAccount(targetId, account);
      setStatus('connected');
      updateCache({
        hostingStatuses: {
          ...cachedStatuses.current,
          [config.key]: { accounts: list.accounts, activeAccountCache: { [targetId]: account } },
        },
      });
    } catch (err: any) {
      if (outdated()) return;
      if (err.response?.status === 404) {
        setStatus('idle');
      } else {
        // Keep what is on screen when a refresh fails
        setStatus((shown) => (shown === 'connected' ? shown : 'unreachable'));
        setErrorMsg(err.response?.data?.message || 'The server did not answer.');
        if (forceRefresh) toast.error(`Could not refresh ${config.label}. Try again.`);
      }
    } finally {
      if (!outdated()) setRefreshing(false);
    }
  }, [config.key, config.label, connectionId, updateCache]);

  useEffect(() => {
    setStatus('loading');
    void fetchData();
    // Ignore an answer that arrives after leaving
    return () => void latestFetch.current++;
  }, [fetchData]);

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
        
        setStatus('loading');
        
        if (res.data.connection && res.data.connection._id) {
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
      // Only the account on screen; others of this provider stay connected
      await apiClient.delete(`/connections/${selectedAccountId}`);
      const { [config.key]: _removed, ...others } = cachedStatuses.current ?? {};
      updateCache({ hostingStatuses: others });
      window.dispatchEvent(new Event('servx-connection-updated'));
      setStatus('loading');
      if (connectionId) navigate(`/hosting/${config.key}`);
      else await fetchData();
    } catch (err) {
      toast.error(`Could not disconnect ${config.label}. Try again.`);
    } finally {
      setDisconnecting(false);
    }
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchData(true);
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

  if (status === 'unreachable') {
    return (
      <Panel>
        <EmptySheet
          icon={ServerCrash}
          title={`Could not load ${config.label}`}
          action={
            <Button variant="outline" onClick={() => { setStatus('loading'); void fetchData(); }}>
              Try again
            </Button>
          }
        >
          {errorMsg} Your connected accounts are still saved.
        </EmptySheet>
      </Panel>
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
