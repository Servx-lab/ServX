import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  SiDigitalocean,
  SiFlydotio,
  SiRailway,
  SiRender,
  SiVercel,
} from 'react-icons/si';
import type { IconType } from 'react-icons';
import { Panel } from '@/components/drawing';
import { cn } from '@/lib/utils';

/** Brand colour only where the mark has one; the black marks follow the ink colour so they show in both themes. */
const providers: {
  name: string;
  path: string;
  Icon: IconType;
  brandColor?: string;
}[] = [
    { name: 'Render', path: '/hosting/render/new', Icon: SiRender },
    { name: 'Vercel', path: '/hosting/vercel/new', Icon: SiVercel },
    { name: 'Railway', path: '/hosting/railway/new', Icon: SiRailway },
    { name: 'DigitalOcean', path: '/hosting/digitalocean/new', Icon: SiDigitalocean, brandColor: '#0080FF' },
    { name: 'Fly.io', path: '/hosting/fly/new', Icon: SiFlydotio, brandColor: '#7B36ED' },
  ];

const HostingSidebar = () => {
  return (
    <Panel title="Providers" bodyClassName="p-0">
      <nav>
        {providers.map(({ name, path, Icon, brandColor }) => (
          <NavLink
            key={name}
            to={path}
            aria-label={`${name} hosting`}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-3 border-b border-l-2 px-4 py-2.5 text-sm transition-colors duration-150 last:border-b-0',
                isActive
                  ? 'border-l-foreground bg-accent font-medium text-foreground'
                  : 'border-l-transparent text-muted-foreground hover:bg-accent/60 hover:text-foreground',
              )
            }
          >
            <span
              className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border bg-background text-foreground"
              aria-hidden
            >
              <Icon className="h-4 w-4" style={brandColor ? { color: brandColor } : undefined} />
            </span>
            <span>{name}</span>
          </NavLink>
        ))}
      </nav>
    </Panel>
  );
};

export default HostingSidebar;
