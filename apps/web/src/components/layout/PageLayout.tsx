import React from 'react';
import { cn } from '@/lib/utils';

interface PageLayoutProps {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  headerContent?: React.ReactNode;
  fullWidth?: boolean;
  noPadding?: boolean;
}

/**
 * One console sheet: a title strip on the drafting grid, closed by a double rule,
 * and a body that owns its own scroll.
 */
export const PageLayout: React.FC<PageLayoutProps> = ({
  title,
  subtitle,
  children,
  headerContent,
  fullWidth = false,
  noPadding = false,
}) => (
  <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-background text-foreground">
    <header className="sheet-grid relative flex flex-none flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b border-line-strong px-5 pb-4 pt-5 md:px-8 md:pt-7">
      <div className="min-w-0">
        <h1 className="font-display text-[22px] font-bold leading-[1.1] tracking-[-0.02em] [font-stretch:108%] md:text-[26px]">
          {title}
        </h1>
        {subtitle && <div className="mt-1.5 max-w-[70ch] text-sm text-muted-foreground">{subtitle}</div>}
      </div>
      {headerContent && <div className="flex flex-none flex-wrap items-center gap-2">{headerContent}</div>}
      {/* Second rule of the double border */}
      <span aria-hidden className="pointer-events-none absolute inset-x-0 -bottom-[4px] h-px bg-border" />
    </header>

    <div
      className={cn(
        'mt-[4px] flex min-h-0 flex-1 flex-col overflow-y-auto',
        !noPadding && 'px-5 py-6 md:px-8',
      )}
    >
      <div className={cn('flex min-h-0 flex-1 flex-col', fullWidth ? 'w-full' : 'mx-auto w-full max-w-6xl')}>
        {children}
      </div>
    </div>
  </div>
);
