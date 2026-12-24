import React, { lazy, Suspense, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { sceneFor } from './pageScenes';

const PageModel = lazy(() => import('@/components/PageModel'));

interface PageLayoutProps {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  headerContent?: React.ReactNode;
  fullWidth?: boolean;
  noPadding?: boolean;
}

/** One console page: a title strip with the page's own model, and a body that owns its own scroll. */
export const PageLayout: React.FC<PageLayoutProps> = ({
  title,
  subtitle,
  children,
  headerContent,
  fullWidth = false,
  noPadding = false,
}) => {
  const { from, model } = sceneFor(useLocation().pathname);
  // Phones need the room for the page itself
  const [wide] = useState(() => window.matchMedia('(min-width: 768px)').matches);
  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden bg-background text-foreground">
      <header className="flex flex-none flex-wrap items-center gap-x-6 gap-y-3 border-b px-5 py-4 md:min-h-[104px] md:px-8">
        <div className="min-w-0 flex-1 basis-64">
          <h1
            style={{ '--from': from } as React.CSSProperties}
            className="origin-left animate-title-in font-display text-[22px] font-extrabold leading-[1.1] tracking-[-0.025em] [font-stretch:115%] md:text-[28px]"
          >
            {title}
          </h1>
          {subtitle && <div className="mt-1.5 max-w-[70ch] text-sm text-muted-foreground">{subtitle}</div>}
        </div>
        {headerContent && <div className="flex flex-none flex-wrap items-center gap-2">{headerContent}</div>}
        {wide && model && (
          <div className="-my-2 h-[88px] w-[88px] flex-none">
            <Suspense fallback={null}>
              <PageModel id={model} />
            </Suspense>
          </div>
        )}
      </header>

      <div className={cn('flex min-h-0 flex-1 animate-page-in flex-col overflow-y-auto', !noPadding && 'px-5 py-6 md:px-8')}>
        <div className={cn('flex min-h-0 flex-1 flex-col', fullWidth ? 'w-full' : 'mx-auto w-full max-w-6xl')}>
          {children}
        </div>
      </div>
    </div>
  );
};
