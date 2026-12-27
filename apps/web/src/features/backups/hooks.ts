import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/contexts/AuthContext';
import { addPlan, addStore, backUpNow, changeKeys, changePlan, getBackups, linkToRun, removePlan, removeStore, type Backups } from './api';

const keyOf = (userId?: string) => ['backups', userId];

export function useBackups() {
  const { user } = useAuth();
  return useQuery({
    queryKey: keyOf(user?.id),
    queryFn: getBackups,
    enabled: !!user,
    refetchInterval: ({ state }) => (state.data?.plans.some((p) => p.running || p.waiting) ? 2_500 : 60_000),
  });
}

export function useBackupActions() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = keyOf(user?.id);
  const change = (edit: (data: Backups) => Partial<Backups>) =>
    queryClient.setQueryData<Backups>(queryKey, (data) => data && { ...data, ...edit(data) });
  const onSettled = () => queryClient.invalidateQueries({ queryKey });
  return {
    addStore: useMutation({ mutationFn: addStore, onSuccess: (store) => change(({ stores }) => ({ stores: [...stores, store] })), onSettled }),
    changeKeys: useMutation({ mutationFn: changeKeys, onSuccess: (store) => change(({ stores }) => ({ stores: stores.map((s) => (s.id === store.id ? store : s)) })), onSettled }),
    removeStore: useMutation({
      mutationFn: removeStore,
      onSuccess: (_answer, id) => change(({ stores, plans }) => ({ stores: stores.filter((s) => s.id !== id), plans: plans.filter((p) => p.storeId !== id) })),
      onSettled,
    }),
    addPlan: useMutation({ mutationFn: addPlan, onSuccess: (plan) => change(({ plans }) => ({ plans: [...plans, plan] })), onSettled }),
    changePlan: useMutation({ mutationFn: changePlan, onSuccess: (_answer, { id, ...set }) => change(({ plans }) => ({ plans: plans.map((p) => (p.id === id ? { ...p, ...set } : p)) })), onSettled }),
    backUpNow: useMutation({ mutationFn: backUpNow, onSuccess: (_answer, id) => change(({ plans }) => ({ plans: plans.map((p) => (p.id === id ? { ...p, waiting: true } : p)) })), onSettled }),
    removePlan: useMutation({ mutationFn: removePlan, onSuccess: (_answer, id) => change(({ plans }) => ({ plans: plans.filter((p) => p.id !== id) })), onSettled }),
    link: useMutation({ mutationFn: linkToRun }),
  };
}
