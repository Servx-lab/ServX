import { useEffect, useRef, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Route,
  PenTool,
  Shield,
  FileText,
  Settings,
  Database,
  Github,
  Menu,
  Radar,
  Server as ServerIcon,
  Stethoscope,
  Activity,
  LogOut,
  Mail,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { useConnections } from "@/features/databases/hooks";
import { useAuth } from "@/contexts/AuthContext";
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { ThemeToggle } from "@/components/kit";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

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
      { icon: Radar, label: "Exposure Analysis", to: "/exposure" },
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

/** Groups with only the pages this account can use */
export function useNavGroups() {
  const { connections } = useConnections();
  const hasDeployments = connections.some((c) => c.provider && ["vercel", "render"].includes(c.provider.toLowerCase()));
  return groups
    .map((group) => ({ ...group, items: group.items.filter((i) => !i.needsDeploys || hasDeployments) }))
    .filter((group) => group.items.length);
}

/** Every hosting provider lives under one entry, so match the first part of the path */
const isCurrent = (item: Item, pathname: string) => pathname.split("/")[1] === item.to.split("/")[1];

// The dock is dark in both themes, as on the landing page, so its colours are its own
const ROW = "flex h-10 shrink-0 items-center gap-3 whitespace-nowrap rounded-full px-[12px] text-[15px] font-medium transition-colors";
const IDLE = "text-[#b6c3d3] hover:bg-white/10 hover:text-white";
const CURRENT = "bg-[#24d5de] font-semibold text-[#04161a]";
/** Words fade with the dock: visible when it is pinned open, hovered or reached by keyboard */
const WORDS =
  "min-w-0 flex-1 truncate opacity-0 transition-opacity duration-200 group-data-[open=true]/dock:opacity-100 group-hover/dock:opacity-100 group-has-[:focus-visible]/dock:opacity-100";

const OPEN_KEY = "servx-dock";

/** The landing page's floating dock: a slim dark rail of icons that opens over the page on hover or focus. It can be kept open. */
export function Dock({ visible }: { visible: typeof groups }) {
  const { pathname } = useLocation();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN_KEY) === "open");
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    nav.current?.querySelector("[aria-current=page]")?.scrollIntoView({ block: "nearest" });
  }, [pathname]);

  const toggle = () => {
    localStorage.setItem(OPEN_KEY, open ? "closed" : "open");
    setOpen(!open);
  };

  const row = (item: Item) => {
    const current = isCurrent(item, pathname);
    return (
      <NavLink key={item.to} to={item.to} aria-current={current ? "page" : undefined} className={cn(ROW, current ? CURRENT : IDLE)}>
        <item.icon aria-hidden className="h-5 w-5 shrink-0" />
        <span className={WORDS}>{item.label}</span>
        {item.soon && <span className={cn(WORDS, "flex-none text-xs font-normal opacity-0")}>Soon</span>}
      </NavLink>
    );
  };

  return (
    <aside className={cn("relative z-40 hidden shrink-0 transition-[width] duration-300 ease-out md:block", open ? "w-[288px]" : "w-[88px]")}>
      <div
        data-open={open}
        className="group/dock absolute inset-y-4 left-4 flex w-16 flex-col overflow-hidden rounded-[32px] border border-white/15 bg-[#101215] p-[9px] text-white shadow-[0_24px_60px_-20px_rgb(0_0_0/0.6)] transition-[width] duration-300 ease-out hover:w-[264px] has-[:focus-visible]:w-[264px] data-[open=true]:w-[264px]"
      >
        <div className="relative mb-1.5 flex h-11 shrink-0 items-center">
          <NavLink to="/dashboard" aria-label="ServX dashboard" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-full pl-[6px]">
            <img src="/Servx.webp" alt="" className="h-8 w-8 shrink-0 rounded-full object-contain ring-1 ring-white/25" />
            <span className={cn(WORDS, "font-display text-[17px] font-extrabold tracking-[-0.02em] [font-stretch:112%]")}>ServX</span>
          </NavLink>
          <button
            type="button"
            onClick={toggle}
            aria-label={open ? "Close the menu to icons" : "Keep the menu open"}
            title={open ? "Close to icons" : "Keep open"}
            className={cn(WORDS, "absolute left-[208px] grid h-9 w-9 place-items-center rounded-full text-[#b6c3d3] hover:bg-white/10 hover:text-white")}
          >
            {open ? <PanelLeftClose className="h-[18px] w-[18px]" /> : <PanelLeftOpen className="h-[18px] w-[18px]" />}
          </button>
        </div>

        <nav ref={nav} aria-label="Console" className="no-scrollbar min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          {visible.map((group) => (
            <div key={group.label} role="group" aria-label={group.label} className="flex flex-col gap-0.5 border-t border-white/10 py-1.5 first:border-t-0">
              {group.items.map(row)}
            </div>
          ))}
        </nav>

        <div className="mt-1.5 flex shrink-0 flex-col gap-1 border-t border-white/10 pt-1.5">
          {row({ icon: Settings, label: "Settings", to: "/settings" })}
          <div className="flex h-11 items-center gap-1">
            <ProfilePhoto src={user?.photoURL} alt="" label={user?.displayName || user?.email} className="ml-[4px] h-9 w-9 rounded-full" fallbackClassName="bg-white/10 text-white" />
            <span className={cn(WORDS, "ml-1.5 text-[13px] leading-tight")} title={user?.email}>
              <span className="block truncate font-semibold">{user?.displayName || "Signed in"}</span>
              <span className="block truncate text-xs text-[#a9b2bd]">{user?.email}</span>
            </span>
            <span className={cn(WORDS, "flex flex-none")}>
              <ThemeToggle className="border-0 text-[#b6c3d3] hover:bg-white/10 hover:text-white" />
              <button
                type="button"
                onClick={() => void logout()}
                className="grid h-9 w-9 place-items-center rounded-full text-[#b6c3d3] transition-colors hover:bg-white/10 hover:text-[#ff8078]"
                aria-label="Sign out"
                title="Sign out"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
}

/** The four places a phone goes to most, and everything else behind Menu */
const PHONE: Item[] = [
  { icon: LayoutDashboard, label: "Dashboard", to: "/dashboard" },
  { icon: ServerIcon, label: "Hosting", to: "/hosting/render" },
  { icon: Database, label: "Databases", to: "/databases" },
  { icon: Radar, label: "Exposure", to: "/exposure" },
];

/** The dock on phones: the same pill, lying at the bottom within thumb's reach */
export function PhoneDock({ visible }: { visible: typeof groups }) {
  const { pathname } = useLocation();
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  const key = "grid h-12 w-12 place-items-center rounded-full transition-colors";
  return (
    <>
      <nav
        aria-label="Main pages"
        className="fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-1/2 z-40 flex -translate-x-1/2 gap-1 rounded-full border border-white/20 bg-[#101215] p-1.5 text-[#b6c3d3] shadow-[0_24px_60px_-12px_rgb(0_0_0/0.8)] md:hidden"
      >
        {PHONE.map((item) => {
          const current = isCurrent(item, pathname);
          return (
            <NavLink key={item.to} to={item.to} aria-label={item.label} aria-current={current ? "page" : undefined} className={cn(key, current && CURRENT)}>
              <item.icon aria-hidden className="h-5 w-5" />
            </NavLink>
          );
        })}
        <button type="button" onClick={() => setOpen(true)} aria-label="Open the full menu" className={key}>
          <Menu aria-hidden className="h-5 w-5" />
        </button>
      </nav>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="bottom" aria-describedby={undefined} className="max-h-[85dvh] overflow-y-auto p-5 md:hidden">
          <SheetTitle>Menu</SheetTitle>
          {visible.map((group) => (
            <div key={group.label} role="group" aria-label={group.label} className="mt-5">
              <p className="label mb-2">{group.label}</p>
              <div className="grid grid-cols-2 gap-2">
                {group.items.map((item) => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    className={cn(
                      "flex min-h-14 items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium",
                      isCurrent(item, pathname) ? "bg-brand text-brand-foreground" : "bg-secondary",
                    )}
                  >
                    <item.icon aria-hidden className="h-5 w-5 shrink-0" />
                    {item.label}
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
          <div className="mt-6 flex items-center gap-3 border-t pt-4">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{user?.displayName || "Signed in"}</span>
              <span className="block truncate text-sm text-muted-foreground">{user?.email}</span>
            </span>
            <ThemeToggle className="h-11 w-11" />
            <NavLink to="/settings" aria-label="Settings" className="grid h-11 w-11 place-items-center rounded-full border">
              <Settings className="h-5 w-5" />
            </NavLink>
            <button type="button" onClick={() => void logout()} aria-label="Sign out" className="grid h-11 w-11 place-items-center rounded-full border">
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
