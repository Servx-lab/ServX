import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { addMonitor, getSuggestions, getUptime, removeMonitor, updateMonitor, type Uptime } from './api';

const keyOf = (userId?: string) => ['uptime', userId];

export function useUptime() {
  const { user } = useAuth();
  return useQuery({
    queryKey: keyOf(user?.id),
    queryFn: getUptime,
    enabled: !!user,
    // The first answer of a new address arrives within seconds
    refetchInterval: ({ state }) => (state.data?.monitors.some((m) => m.enabled && m.state === 'waiting') ? 3_000 : 15_000),
  });
}

export function useSuggestions() {
  const { user } = useAuth();
  return useQuery({ queryKey: [...keyOf(user?.id), 'suggestions'], queryFn: getSuggestions, enabled: !!user });
}

export function useUptimeActions() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = keyOf(user?.id);
  const change = (edit: (list: Uptime['monitors']) => Uptime['monitors']) =>
    queryClient.setQueryData<Uptime>(queryKey, (data) => data && { ...data, monitors: edit(data.monitors) });
  const onSettled = () => queryClient.invalidateQueries({ queryKey });
  return {
    add: useMutation({ mutationFn: addMonitor, onSuccess: (added) => change((list) => [...list, added]), onSettled }),
    // The answer has no history; what is shown stays
    update: useMutation({
      mutationFn: updateMonitor,
      onSuccess: (changed) => change((list) => list.map((m) => (m.id === changed.id ? { ...changed, hours: m.hours, days: m.days } : m))),
      onSettled,
    }),
    remove: useMutation({ mutationFn: removeMonitor, onSuccess: (_answer, id) => change((list) => list.filter((m) => m.id !== id)), onSettled }),
  };
}
