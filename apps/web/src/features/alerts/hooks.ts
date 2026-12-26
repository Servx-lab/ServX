import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { addChannel, getChannels, removeChannel, testChannel, updateChannel, type AlertChannel } from './api';

const keyOf = (userId?: string) => ['alerts', 'channels', userId];

export function useAlertChannels() {
  const { user } = useAuth();
  return useQuery({ queryKey: keyOf(user?.id), queryFn: getChannels, enabled: !!user, refetchInterval: 30_000 });
}

export function useAlertActions() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = keyOf(user?.id);
  const change = (edit: (list: AlertChannel[]) => AlertChannel[]) => queryClient.setQueryData<AlertChannel[]>(queryKey, (list) => edit(list ?? []));
  const replace = (changed: AlertChannel) => change((list) => list.map((c) => (c.id === changed.id ? changed : c)));
  // Also after an error: a failed test leaves its reason on the channel
  const onSettled = () => queryClient.invalidateQueries({ queryKey });
  return {
    add: useMutation({ mutationFn: addChannel, onSuccess: (added) => change((list) => [...list, added]), onSettled }),
    update: useMutation({ mutationFn: updateChannel, onSuccess: replace, onSettled }),
    test: useMutation({ mutationFn: testChannel, onSuccess: replace, onSettled }),
    remove: useMutation({ mutationFn: removeChannel, onSuccess: (_answer, id) => change((list) => list.filter((c) => c.id !== id)), onSettled }),
  };
}
