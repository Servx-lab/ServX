export type ExposureSeverity = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | 'INFO';
export type ExposureCategory = 'network' | 'cloud_storage' | 'dns' | 'iam' | 'web_headers';
export type ExposureAssetType = 'DOMAIN' | 'SUBDOMAIN' | 'IP' | 'BUCKET';

export interface DiscoveredAsset {
  asset_type: ExposureAssetType;
  value: string;
  source: string;
  parent_domain?: string;
  metadata?: Record<string, unknown>;
}

export interface Finding {
  asset_value: string;
  category: ExposureCategory;
  severity: ExposureSeverity;
  title: string;
  description?: string;
  remediation?: string;
  /** `<check>:<asset>:<problem>`; the same problem keeps its key, so a new scan updates it instead of adding another. */
  dedupe_key: string;
  metadata?: Record<string, unknown>;
}

export type CheckName = 'header' | 'dns' | 'takeover' | 'bucket' | 'port';

/** `findings: null` means the check could not run, which is not the same as "nothing wrong". */
export interface CheckResult {
  check: CheckName;
  target: string;
  findings: Finding[] | null;
}
