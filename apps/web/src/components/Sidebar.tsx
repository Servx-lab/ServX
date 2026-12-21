import { useEffect, useRef, useState } from "react";
import { NavLink } from "react-router-dom";
import {
  LayoutDashboard,
  Search,
  Route,
  PenTool,
  Shield,
  FileText,
  Settings,
  Database,
  Github,
  Server as ServerIcon,
  Stethoscope,
  Activity,
  LogOut,
  Mail,
} from "lucide-react";
import { useConnections } from "@/features/databases/hooks";
import { useAuth } from "@/contexts/AuthContext";
import ServXLogo from "@/components/ServXLogo";
import { ThemeToggle } from "@/components/drawing";
import { Kbd, MOD_KEY, openCommandMenu } from "@/components/CommandMenu";
import { cn } from "@/lib/utils";
import { useFluidHover, useRegisterFluidHoverItem } from "@/components/vendor/fluid/use-fluid-hover";
import { FluidHoverHighlight } from "@/components/vendor/fluid/fluid-hover-highlight";

export type Item = { icon: typeof LayoutDashboard; label: string; to: string; soon?: boolean; needsDeploys?: boolean };

export const groups: { label: string; items: Item[] }[] = [
  { label: "Overview", items: [{ icon: LayoutDashboard, label: "Dashboard", to: "/dashboard" }] },
  {
    label: "Infrastructure",
    items: [
      { icon: ServerIcon, label: "Hosting & Servers", to: "/hosting/render" },
      { icon: Database, label: "Databases", to: "/databases" },
      { icon: Github, label: "GitHub", to: "/github" },
    ],
  },
  {
    label: "Security",
    items: [
      { icon: Search, label: "Exposure Analysis", to: "/exposure" },
      { icon: Route, label: "Attack Paths", to: "/attack" },
    ],
  },
  {
    label: "Control",
    items: [
      { icon: Activity, label: "Global Operations", to: "/operations" },
      { icon: Stethoscope, label: "Auto-Medic Pipeline", to: "/auto-medic", needsDeploys: true },
    ],
  },
  {
    label: "Team",
    items: [
      { icon: Shield, label: "Administration", to: "/admin" },
      { icon: Mail, label: "Emails", to: "/emails" },
    ],
  },
  {
    label: "Coming soon",
    items: [
      { icon: PenTool, label: "Scenario Designer", to: "/scenarios", soon: true },
      { icon: FileText, label: "Governance Center", to: "/reports", soon: true },
    ],
  },
];

type RegisterItem = (index: number, element: HTMLElement | null) => void;

function NavItem({ item, onNavigate, index, registerItem }: { item: Item; onNavigate?: () => void; index?: number; registerItem?: RegisterItem }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useRegisterFluidHoverItem(registerItem, index, ref);
  return (
    <NavLink
      ref={ref}
      to={item.to}
      onClick={onNavigate}
      className={({ isActive }) =>
        cn(
          "group relative z-10 flex h-9 items-center gap-2.5 rounded-sm border px-2.5 text-[13.5px] transition-colors duration-150",
          isActive
            ? "border-line-strong bg-card font-semibold text-foreground shadow-[0_1px_0_hsl(var(--line-strong)/0.4)]"
            : cn("border-transparent text-muted-foreground hover:text-foreground", !registerItem && "hover:bg-sidebar-accent"),
          // The "Coming soon" heading says it; fading the words too dropped them below AA contrast
          item.soon && "[&>svg]:opacity-60",
        )
      }
    >
      {({ isActive }) => (
        <>
          <item.icon className={cn("h-4 w-4 shrink-0", isActive ? "text-foreground" : "text-muted-foreground group-hover:text-foreground")} />
          <span className="truncate">{item.label}</span>
          {isActive && <span aria-hidden className="ml-auto h-1.5 w-1.5 bg-foreground" />}
        </>
      )}
    </NavLink>
  );
}

/** Navigation body shared by the desktop rail and the mobile sheet. */
export function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const { connections } = useConnections();
  const { user, logout } = useAuth();

  // One hover fill glides between rows (Fluid Functionalism) instead of each row blinking on its own.
  const navRef = useRef<HTMLElement>(null);
  const hover = useFluidHover(navRef);
  let row = 0;

  // When the index is taller than the window, a strip of hatch outside the scroll box marks each end with more
  const [more, setMore] = useState({ up: false, down: false });
  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const measure = () =>
      setMore({ up: nav.scrollTop > 1, down: nav.scrollTop + nav.clientHeight < nav.scrollHeight - 1 });
    measure();
    nav.addEventListener("scroll", measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(nav);
    return () => {
      nav.removeEventListener("scroll", measure);
      ro.disconnect();
    };
  }, []);

  const hasDeployments = connections.some(
    (c) => c.provider && ["vercel", "render"].includes(c.provider.toLowerCase()),
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-14 shrink-0 items-center border-b border-sidebar-border px-4">
        <NavLink to="/dashboard" onClick={onNavigate} aria-label="ServX dashboard">
          <ServXLogo size="sm" wordmark className="items-start" />
        </NavLink>
      </div>

      <div className="shrink-0 px-3 pt-3">
        <button
          type="button"
          onClick={() => {
            onNavigate?.();
            openCommandMenu();
          }}
          className="flex h-9 w-full items-center gap-2.5 rounded-sm border border-sidebar-border bg-background/60 px-2.5 text-[13px] text-muted-foreground transition-colors hover:border-line-strong hover:text-foreground"
        >
          <Search className="h-4 w-4" />
          <span className="flex-1 text-left">Jump to…</span>
          <Kbd>{MOD_KEY}K</Kbd>
        </button>
      </div>

      <div aria-hidden className={cn("h-2 shrink-0 text-line-strong", more.up && "hatch")} />
      <nav ref={navRef} aria-label="Console" className="relative flex-1 overflow-y-auto px-3 py-2" {...hover.handlers}>
        <FluidHoverHighlight hover={hover} className="rounded-sm bg-sidebar-accent" />
        {groups.map((group) => {
          const items = group.items.filter((i) => !i.needsDeploys || hasDeployments);
          if (!items.length) return null;
          return (
            <div key={group.label} className="mb-4 last:mb-0">
              <div className="label-caps mb-1.5 px-2.5 text-[10px] text-muted-foreground">{group.label}</div>
              <div className="flex flex-col gap-0.5">
                {items.map((item) => (
                  <NavItem key={item.to} item={item} onNavigate={onNavigate} index={row++} registerItem={hover.registerItem} />
                ))}
              </div>
            </div>
          );
        })}
      </nav>
      <div aria-hidden className={cn("h-2 shrink-0 text-line-strong", more.down && "hatch")} />

      {/* Title block: who is signed in, sheet switch, settings, sign out */}
      <div className="shrink-0 border-t border-sidebar-border p-3">
        <NavItem item={{ icon: Settings, label: "Settings", to: "/settings" }} onNavigate={onNavigate} />
        <div className="mt-3 grid grid-cols-[1fr_auto] items-center gap-2 rounded-sm border border-sidebar-border bg-background/60 p-2">
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold">{user?.displayName || "Signed in"}</div>
            <div className="truncate font-mono text-[10.5px] text-muted-foreground">{user?.email}</div>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="grid h-8 w-8 place-items-center rounded-sm text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-redline"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
          <ThemeToggle className="col-span-2 w-full justify-center" />
        </div>
      </div>
    </div>
  );
}

const Sidebar = () => (
  <aside className="hidden h-full w-60 shrink-0 border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:block">
    <SidebarNav />
  </aside>
);

export default Sidebar;
