import { Outlet, useLocation } from "react-router-dom";
import { Suspense, useEffect, useState } from "react";
import { Loader2, Menu, ServerCrash, WifiOff } from "lucide-react";
import { CommandMenu } from "@/components/CommandMenu";
import Sidebar, { SidebarNav } from "@/components/Sidebar";
import ServXLogo from "@/components/ServXLogo";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import AttackPathsWarmup from "@/features/attack-paths/AttackPathsWarmup";
import { useFailureAlerts } from "@/features/automedic/hooks";
import { useServerState } from "@/lib/serverWake";
import { useOnlineStatus } from "@/components/vendor/devsloka/use-online-status";

export const InnerLoader = ({ label = "Loading" }: { label?: string }) => (
  <div className="flex h-full w-full items-center justify-center" role="status" aria-live="polite">
    <div className="flex flex-col items-center gap-3">
      <svg viewBox="0 0 48 12" className="h-3 w-12 text-foreground" aria-hidden>
        <line x1="0" y1="6" x2="48" y2="6" stroke="currentColor" strokeWidth="1.5" strokeDasharray="48" className="animate-[draw-line_1.1s_cubic-bezier(0.16,1,0.3,1)_infinite]" style={{ ["--len" as string]: 48 }} />
      </svg>
      <span className="label-caps text-muted-foreground">{label}</span>
    </div>
  </div>
);

/**
 * Console shell: a drawing index on the left (a sheet on phones) and the working sheet on the right.
 * The sidebar stays mounted across navigations so it never blinks.
 */
const DashboardLayout = () => {
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  const online = useOnlineStatus();
  const server = useServerState();
  useFailureAlerts();

  useEffect(() => setOpen(false), [pathname]);

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-background">
      <a
        href="#main"
        className="sr-only z-50 rounded-sm border border-foreground bg-card px-3 py-2 text-[13px] font-medium focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        Skip to content
      </a>
      <AttackPathsWarmup />
      <CommandMenu />
      <Sidebar />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Phone top bar */}
        <div data-sheet="sidebar" className="flex h-12 shrink-0 items-center justify-between border-b bg-sidebar px-3 text-foreground md:hidden">
          <ServXLogo size="sm" wordmark className="items-start" />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="grid h-9 w-9 place-items-center rounded-sm border border-border text-foreground"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Panels keep their last data when the network drops; say so, rather than let them look current */}
        {!online && (
          <div role="status" className="flex shrink-0 items-center gap-2 border-b border-hold-mark/60 bg-hold-mark/10 px-4 py-2 text-[13px] text-hold">
            <WifiOff className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden />
            <span>
              <span className="font-medium">Offline.</span> What you see may be out of date until the connection returns.
            </span>
          </div>
        )}

        {online && server === "waking" && (
          <div role="status" className="flex shrink-0 items-center gap-2 border-b bg-card px-4 py-2 text-[13px] text-muted-foreground">
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" strokeWidth={1.75} aria-hidden />
            <span>
              <span className="font-medium text-foreground">Starting the server.</span> It sleeps when nobody uses it. This can take up to two minutes.
            </span>
          </div>
        )}
        {online && server === "down" && (
          <div role="alert" className="flex shrink-0 items-center gap-2 border-b border-redline/50 bg-redline/10 px-4 py-2 text-[13px] text-redline">
            <ServerCrash className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden />
            <span className="flex-1">
              <span className="font-medium">The ServX server is not answering.</span> Nothing you saved is lost.
            </span>
            <button type="button" onClick={() => window.location.reload()} className="shrink-0 font-medium underline underline-offset-4">
              Try again
            </button>
          </div>
        )}

        <main id="main" tabIndex={-1} className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden outline-none">
          <Suspense fallback={<InnerLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent data-sheet="sidebar" side="left" className="w-[280px] border-r border-sidebar-border bg-sidebar p-0 text-foreground">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarNav onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </div>
  );
};

export default DashboardLayout;
