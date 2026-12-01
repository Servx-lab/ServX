import React from 'react';

type P = React.SVGProps<SVGSVGElement>;

// Hand-drawn 48x48 icons. They inherit `currentColor`; the translucent fills give depth on coloured tiles.
const Icon = ({ children, ...props }: P) => (
  <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth={2.5}
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
    {children}
  </svg>
);

const soft = { fill: 'currentColor', fillOpacity: 0.22 } as const;
const solid = { fill: 'currentColor', stroke: 'none' } as const;

export const AutoMedicIcon = (p: P) => (
  <Icon {...p}>
    <path {...soft} d="M24 42S6 31.5 6 18.5C6 12.7 10.4 8 16 8c3.4 0 6.3 1.7 8 4.4C25.7 9.7 28.6 8 32 8c5.6 0 10 4.7 10 10.5C42 31.5 24 42 24 42Z" />
    <path d="M7 24h10l3-7 6 14 4-9 2 2h9" />
  </Icon>
);

export const DatabaseIcon = (p: P) => (
  <Icon {...p}>
    <ellipse {...soft} cx="24" cy="11" rx="15" ry="5.5" />
    <path d="M9 11v26c0 3 6.7 5.5 15 5.5S39 40 39 37V11" />
    <path d="M9 20c0 3 6.7 5.5 15 5.5S39 23 39 20M9 29c0 3 6.7 5.5 15 5.5S39 32 39 29" />
  </Icon>
);

export const HostingIcon = (p: P) => (
  <Icon {...p}>
    <path {...soft} d="M14 28a8 8 0 0 1-.8-15.96A11 11 0 0 1 34.4 13 7.5 7.5 0 0 1 34 28Z" />
    <path d="M24 28v11M12 39v-3a3 3 0 0 1 3-3h18a3 3 0 0 1 3 3v3" />
    <circle {...solid} cx="12" cy="41" r="3" />
    <circle {...solid} cx="24" cy="41" r="3" />
    <circle {...solid} cx="36" cy="41" r="3" />
  </Icon>
);

export const GlobalOpsIcon = (p: P) => (
  <Icon {...p}>
    <circle {...soft} cx="24" cy="24" r="17" />
    <path d="M7 24h34M24 7c5 5 7 10.5 7 17s-2 12-7 17c-5-5-7-10.5-7-17s2-12 7-17Z" />
  </Icon>
);

export const VSCodeIcon = (p: P) => (
  <Icon {...p}>
    <rect {...soft} x="5" y="9" width="38" height="30" rx="5" />
    <path d="m17 18-6 6 6 6M31 18l6 6-6 6M27 16l-6 16" />
  </Icon>
);

export const GitHubIcon = (p: P) => (
  <Icon {...p}>
    <path d="M12 15v18M12 28c0-7 23-4 23-13" />
    <circle {...soft} cx="12" cy="10" r="5" />
    <circle {...soft} cx="12" cy="38" r="5" />
    <circle {...soft} cx="35" cy="10" r="5" />
    <path d="M28 42v-6M35 42V29M42 42v-9" />
  </Icon>
);

export const AttackPathIcon = (p: P) => (
  <Icon {...p}>
    <path {...soft} d="M24 5 40 11v11c0 10-6.5 17.5-16 21C14.5 39.5 8 32 8 22V11Z" />
    <path d="m17 29 6-11 9 9" />
    <circle {...solid} cx="17" cy="29" r="3.5" />
    <circle {...solid} cx="23" cy="18" r="3.5" />
    <circle {...solid} cx="32" cy="27" r="3.5" />
  </Icon>
);

export const ExposureIcon = (p: P) => (
  <Icon {...p}>
    <circle {...soft} cx="24" cy="24" r="18" />
    <circle cx="24" cy="24" r="9" />
    <path d="M24 24 37 11" />
    <circle {...solid} cx="24" cy="24" r="3" />
    <circle {...solid} cx="14" cy="33" r="2.5" />
  </Icon>
);

export const KillSwitchIcon = (p: P) => (
  <Icon {...p}>
    <rect {...soft} x="9" y="21" width="30" height="21" rx="5" />
    <path d="M15 21v-6a9 9 0 0 1 18 0v6M24 29v6" />
    <circle {...solid} cx="24" cy="29" r="3.5" />
  </Icon>
);
