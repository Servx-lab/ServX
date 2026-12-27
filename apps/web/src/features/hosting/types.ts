import React from 'react';

export type {
  ConnectionListItem,
  ConnectionResponse,
  HostingDeployment,
  HostingEnvVariable,
  HostingService,
  HostingStatusResponse,
  HostingUser,
  HostingVariables,
  HostingVersion,
  HostingVersions,
  RollbackProgress,
  SettingNote,
  SettingRow,
  SettingsComparison,
  SettingsPlace,
  SettingsPlaceInfo,
  SettingsSide,
} from '@servx/types';

export interface ConnectHostingBody {
  token: string;
  name?: string;
  alias?: string;
  edgeConfigId?: string;
}

export interface ProviderConfig {
  key: string;
  label: string;
  tokenLabel: string;
  placeholder: string;
  tokenPageUrl: string;
  tokenPageLabel: string;
  guideTitle: string;
  guideSubtitle: string;
  steps: { title: string; detail: string }[];
  defaultKeyName?: string;
  consoleUrl?: string;
  /** What the provider lets ServX read besides services and deployments. */
  supports: ('variables' | 'logs' | 'buildLogs')[];
  logoSmall: React.ReactNode;
}
