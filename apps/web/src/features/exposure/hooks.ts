import { useQuery } from '@tanstack/react-query';
import { getExposureSummary } from './api';

export function useExposureSummary() {
  return useQuery({
    queryKey: ['exposure', 'summary'],
    queryFn: getExposureSummary,
    refetchInterval: 30000,
  });
}
