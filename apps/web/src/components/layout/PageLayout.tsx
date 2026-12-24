import React from 'react';

interface PageLayoutProps {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  headerContent?: React.ReactNode;
}

/**
 * One console page: the landing page's headline, one line under it, and the work below.
 * The page owns its scroll, so the headline gives way to the work as you go down.
 */
export const PageLayout: React.FC<PageLayoutProps> = ({ title, subtitle, children, headerContent }) => (
  <PageScroll>
    <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 pb-8 md:pb-10">
      <div className="min-w-0">
        <h1 className="display text-[clamp(2rem,3.6vw,3.25rem)]">{title}</h1>
        {subtitle && <div className="mt-4 max-w-[62ch] text-[15px] leading-relaxed text-muted-foreground md:text-base">{subtitle}</div>}
      </div>
      {headerContent && <div className="flex flex-none flex-wrap items-center gap-2">{headerContent}</div>}
    </header>
    {children}
  </PageScroll>
);

/** The scrolling page area by itself. The bottom space on phones clears the floating dock. */
export const PageScroll = ({ children }: { children: React.ReactNode }) => (
  <div className="h-full min-h-0 w-full overflow-y-auto overflow-x-clip">
    <div className="mx-auto w-full max-w-[1320px] px-4 pb-32 pt-8 sm:px-6 md:pb-16 md:pl-6 md:pr-10 md:pt-12">{children}</div>
  </div>
);
