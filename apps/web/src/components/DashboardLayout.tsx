import { Outlet } from "react-router-dom";
import { Suspense } from "react";
import { WifiOff } from "lucide-react";
import { CommandMenu } from "@/components/CommandMenu";
import { Dock, PhoneDock, useNavGroups } from "@/components/Sidebar";
import AttackPathsWarmup from "@/features/attack-paths/AttackPathsWarmup";
import { useOnlineStatus } from "@/components/vendor/devsloka/use-online-status";

export const InnerLoader = ({ label = "Loading" }: { label?: string }) => (
  <div className="flex h-full w-full items-center justify-center" role="status" aria-live="polite">
    <div className="flex flex-col items-center gap-4">
      <span aria-hidden className="h-1 w-16 overflow-hidden rounded-full bg-muted">
        <span className="block h-full w-1/2 animate-loader rounded-full bg-brand" />
      </span>
      <span className="label">{label}</span>
    </div>
  </div>
);

/**
 * Console shell: the landing page's floating dock on the left (at the bottom on phones) and the page beside it.
 * The dock stays mounted across navigations so it never blinks.
 */
const DashboardLayout = () => {
  const online = useOnlineStatus();
  const visible = useNavGroups();

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden">
      <a
        href="#main"
        className="sr-only z-50 rounded-full bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      <AttackPathsWarmup />
      <CommandMenu />
      <Dock visible={visible} />

      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Panels keep their last data when the network drops; say so, rather than let them look current */}
        {!online && (
          <div role="status" className="mx-4 mt-4 flex shrink-0 items-center gap-2.5 rounded-2xl bg-hold-mark/10 px-4 py-3 text-sm text-hold">
            <WifiOff className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden />
            <span>
              <span className="font-semibold">Offline.</span> What you see may be out of date until the connection returns.
            </span>
          </div>
        )}

        <main id="main" tabIndex={-1} className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden outline-none">
          <Suspense fallback={<InnerLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      <PhoneDock visible={visible} />
    </div>
  );
};

export default DashboardLayout;
