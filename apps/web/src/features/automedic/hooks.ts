import { useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { useAuth } from '@/contexts/AuthContext';
import { checkNow, getIncidents, getWatchStatus, readLogAgain, setIncidentStatus } from './api';
import { isBeingRead, nameOf, newFailures } from './incidents';
import type { Incident } from './types';

const PAGE = '/auto-medic';

export function useIncidents() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  return useQuery({
    queryKey: ['automedic', 'incidents', user?.id],
    queryFn: getIncidents,
    enabled: !!user,
    // An answer takes a few seconds to arrive once a failure is found
    refetchInterval: ({ state }) => (state.data?.some(isBeingRead) ? 3_000 : pathname === PAGE ? 5_000 : 15_000),
  });
}

export function useWatchStatus() {
  const { user } = useAuth();
  return useQuery({ queryKey: ['automedic', 'status', user?.id], queryFn: getWatchStatus, enabled: !!user, refetchInterval: 30_000 });
}

export function useIncidentActions() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ['automedic', 'incidents', user?.id];
  const replace = async (changed: Incident) => {
    await queryClient.cancelQueries({ queryKey });
    queryClient.setQueryData<Incident[]>(queryKey, (list) => list?.map((i) => (i.id === changed.id ? changed : i)));
  };
  return {
    check: useMutation({
      mutationFn: checkNow,
      onSuccess: (list) => queryClient.setQueryData(queryKey, list),
      onSettled: () => queryClient.invalidateQueries({ queryKey: ['automedic', 'status'] }),
    }),
    setStatus: useMutation({ mutationFn: setIncidentStatus, onSuccess: replace }),
    readAgain: useMutation({ mutationFn: readLogAgain, onSuccess: replace }),
  };
}

/** Says on any page that a deployment or pipeline failed. */
export function useFailureAlerts() {
  const { data } = useIncidents();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const known = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!data) return;
    const found = newFailures(data, known.current);
    known.current = new Set(data.map((i) => i.id));
    // The page itself shows them already
    if (!found.length || pathname === PAGE) return;
    toast.error(found.length === 1 ? `${nameOf(found[0])} failed` : `${found.length} deployments or pipelines failed`, {
      description: found.length === 1 ? found[0].metadata.branch && `Branch ${found[0].metadata.branch}` : undefined,
      action: { label: 'Open', onClick: () => navigate(`${PAGE}?deploymentId=${encodeURIComponent(found[0].id)}`) },
      duration: 10_000,
    });
  }, [data, navigate, pathname]);
}
