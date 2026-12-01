import type { ComponentType, SVGProps } from 'react';
import {
  AttackPathIcon, AutoMedicIcon, DatabaseIcon, ExposureIcon, GitHubIcon,
  GlobalOpsIcon, HostingIcon, KillSwitchIcon, VSCodeIcon,
} from './FeatureIcons';

export interface Feature {
  id: string;
  title: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** Element id of the section on the landing page that this box opens. */
  section: string;
}

const autoMedic: Feature = {
  id: 'auto-medic', title: 'Auto-Medic', Icon: AutoMedicIcon,
  section: 'showcase-automedic',
};

/** Grid order, left to right, top to bottom. */
export const GRID: Feature[] = [
  {
    id: 'database', title: 'Databases', Icon: DatabaseIcon,
    section: 'showcase-database',
  },
  {
    id: 'hosting', title: 'Hosting Bridge', Icon: HostingIcon,
    section: 'showcase-hosting',
  },
  {
    id: 'global-ops', title: 'Global Ops', Icon: GlobalOpsIcon,
    section: 'showcase-globalops',
  },
  {
    id: 'vscode', title: 'VS Code Sync', Icon: VSCodeIcon,
    section: 'showcase-vscode',
  },
  autoMedic,
  {
    id: 'github', title: 'GitHub Analytics', Icon: GitHubIcon,
    section: 'showcase-github',
  },
  {
    id: 'attack-path', title: 'Attack Paths', Icon: AttackPathIcon,
    section: 'showcase-attackpath',
  },
  {
    id: 'exposure', title: 'Exposure', Icon: ExposureIcon,
    section: 'showcase-attackpath',
  },
  {
    id: 'kill-switch', title: 'Kill Switch', Icon: KillSwitchIcon,
    section: 'showcase-vscode',
  },
];
