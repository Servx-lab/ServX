import apiClient from '@/lib/apiClient';

export interface ExposureScore {
  score: number;
  grade: string;
  status: string;
  breakdown: {
    network: number;
    cloud_storage: number;
    dns: number;
    iam: number;
    web_headers: number;
  };
}

export interface ExposureSummary {
  score: ExposureScore;
  assets: {
    total: number;
    domains: number;
    ips: number;
    buckets: number;
  };
  criticalFindings: number;
  openFindings: {
    total: number;
    bySeverity: Partial<Record<'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO', number>>;
    byCategory: Record<string, number>;
  };
  resolvedFindings: number;
  checkedCategories: string[];
}

export async function getExposureSummary(): Promise<ExposureSummary> {
  const { data } = await apiClient.get<ExposureSummary>('/exposure/summary');
  return data;
}
