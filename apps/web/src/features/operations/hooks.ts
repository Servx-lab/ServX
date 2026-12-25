import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { createSwitch, getLatestIncident, getSwitches, removeSwitch, setMaintenance } from './api';
import type { MaintenanceSwitch } from './types';

/** The maintenance switches the user can flip. Read again often: teammates flip them too, and sites report in. */
export function useSwitches() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ['switches', user?.id],
    queryFn: getSwitches,
    enabled: !!user,
    refetchInterval: 15_000,
  });
}

export function useSwitchActions() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const queryKey = ['switches', user?.id];
  const refresh = () => queryClient.invalidateQueries({ queryKey });

  return {
    create: useMutation({ mutationFn: createSwitch, onSettled: refresh }),
    remove: useMutation({ mutationFn: removeSwitch, onSettled: refresh }),
    flip: useMutation({
      mutationFn: ({ pin, on }: { pin: string; on: boolean }) => setMaintenance(pin, on),
      onSuccess: async (changed) => {
        // A list that is on its way was read before the change
        await queryClient.cancelQueries({ queryKey });
        queryClient.setQueryData<MaintenanceSwitch[]>(queryKey, (list) => list?.map((s) => (s.servx_pin === changed.servx_pin ? changed : s)));
      },
      onError: refresh,
    }),
  };
}

export function useLatestIncident(deploymentId?: string | null) {
  return useQuery({
    queryKey: ['operations', 'incident', 'latest', deploymentId],
    queryFn: () => getLatestIncident(deploymentId),
    refetchInterval: 5000,
  });
}
