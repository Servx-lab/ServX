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
import { Panel } from '@/components/kit';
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
    <Panel title="Providers" flush>
      <nav aria-label="Hosting providers" className="space-y-0.5 px-2 pb-3 md:px-3">
        {providers.map(({ name, path, Icon, brandColor }) => (
          <NavLink
            key={name}
            to={path}
            aria-label={`${name} hosting`}
            className={({ isActive }) =>
              cn('row text-[15px]', isActive ? 'bg-secondary font-semibold' : 'text-muted-foreground hover:text-foreground')
            }
          >
            <span
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-secondary text-foreground"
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
