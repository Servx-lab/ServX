import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { addWatch, checkNow, getPackages, hideFinding, removeWatch, type Packages } from './api';

const keyOf = (userId?: string) => ['packages', userId];

export function usePackages() {
  const { user } = useAuth();
  return useQuery({
    queryKey: keyOf(user?.id),
    queryFn: getPackages,
    enabled: !!user,
    refetchInterval: ({ state }) => (state.data?.watches.some((w) => w.checking) ? 2_500 : 60_000),
  });
}

export function usePackageActions() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = keyOf(user?.id);
  const change = (edit: (list: Packages['watches']) => Packages['watches']) =>
    queryClient.setQueryData<Packages>(queryKey, (data) => data && { ...data, watches: edit(data.watches) });
  const onSettled = () => queryClient.invalidateQueries({ queryKey });
  return {
    add: useMutation({ mutationFn: addWatch, onSuccess: (added) => change((list) => [...list, added]), onSettled }),
    check: useMutation({ mutationFn: checkNow, onSuccess: (_answer, id) => change((list) => list.map((w) => (w.id === id ? { ...w, checking: true, error: null } : w))), onSettled }),
    remove: useMutation({ mutationFn: removeWatch, onSuccess: (_answer, id) => change((list) => list.filter((w) => w.id !== id)), onSettled }),
    hide: useMutation({
      mutationFn: hideFinding,
      onSuccess: (_answer, { id, hidden }) => change((list) => list.map((w) => ({ ...w, findings: w.findings.map((f) => (f.id === id ? { ...f, hidden } : f)) }))),
      onSettled,
    }),
  };
}
