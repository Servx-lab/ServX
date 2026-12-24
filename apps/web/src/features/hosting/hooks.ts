import { useQuery } from '@tanstack/react-query';
import { getGlobalFailureHistory } from './api';

/**
 * Hook to poll the global failure history across all connected hosting providers.
 */
export function useGlobalFailures() {
  return useQuery({
    queryKey: ['hosting', 'failures', 'history'],
    queryFn: getGlobalFailureHistory,
    refetchInterval: 30_000,
    staleTime: 5000,
  });
}
