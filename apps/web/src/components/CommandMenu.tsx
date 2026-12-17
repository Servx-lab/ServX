import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Command as CommandPrimitive } from "cmdk";
import { useTheme } from "next-themes";
import { Database, LogOut, Moon, Search, Server, Settings, Sun } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { groups } from "@/components/Sidebar";
import { useConnections } from "@/features/databases/hooks";
import { PROVIDER_CONFIGS } from "@/features/hosting/constants/providerConfigs";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";

const OPEN_EVENT = "servx-open-command";

export const MOD_KEY = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘" : "Ctrl ";

/** Opens the command menu from anywhere (sidebar, phone top bar). */
export function openCommandMenu() {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

export function Kbd({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <kbd
      className={cn(
        "inline-flex h-5 items-center rounded-sm border border-line-strong bg-card px-1.5 font-mono text-[10.5px] font-medium leading-none text-muted-foreground",
        className,
      )}
    >
      {children}
    </kbd>
  );
}

const groupClass =
  "px-2 py-1.5 [&_[cmdk-group-heading]]:label-caps [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-[10.5px] [&_[cmdk-group-heading]]:text-muted-foreground";
const itemClass =
  "flex h-10 cursor-pointer select-none items-center gap-2.5 rounded-sm border border-transparent px-2.5 text-[13.5px] outline-none data-[selected=true]:border-line-strong data-[selected=true]:bg-accent [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground";

/**
 * ⌘K / Ctrl+K: jump to any console page or connection, switch theme, sign out.
 * Pattern after Arc UI's command-palette block, built on the cmdk the app already ships.
 */
export function CommandMenu() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { connections } = useConnections();
  const { resolvedTheme, setTheme } = useTheme();
  const { logout } = useAuth();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((v) => !v);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  const run = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  const hosting = connections
    .map((c) => {
      const key = Object.keys(PROVIDER_CONFIGS).find(
        (k) =>
          PROVIDER_CONFIGS[k].label.toLowerCase() === c.provider.toLowerCase() ||
          PROVIDER_CONFIGS[k].key.toLowerCase() === c.provider.toLowerCase(),
      );
      return key ? { c, config: PROVIDER_CONFIGS[key] } : null;
    })
    .filter(Boolean) as { c: (typeof connections)[number]; config: (typeof PROVIDER_CONFIGS)[string] }[];
  const databases = connections.filter((c) => !hosting.some((h) => h.c._id === c._id));

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-xl gap-0 overflow-hidden p-0 [&>button]:hidden">
        <DialogTitle className="sr-only">Jump to</DialogTitle>
        <DialogDescription className="sr-only">Search pages, connections and actions.</DialogDescription>
        <CommandPrimitive loop className="flex flex-col">
          <div className="flex items-center gap-2.5 border-b border-line-strong px-4">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <CommandPrimitive.Input
              autoFocus
              placeholder="Jump to a page, connection or action"
              className="h-12 w-full bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
            />
            <Kbd>Esc</Kbd>
          </div>
          <CommandPrimitive.List className="max-h-[min(420px,60dvh)] overflow-y-auto py-1">
            <CommandPrimitive.Empty className="px-4 py-8 text-center text-sm text-muted-foreground">
              Nothing matches that.
            </CommandPrimitive.Empty>

            {groups.map((g) => (
              <CommandPrimitive.Group key={g.label} heading={g.label} className={groupClass}>
                {g.items.map((item) => (
                  <CommandPrimitive.Item
                    key={item.to}
                    value={`${item.label} ${g.label}`}
                    onSelect={() => run(() => navigate(item.to))}
                    className={itemClass}
                  >
                    <item.icon />
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.soon && <span className="label-caps text-[10px] text-muted-foreground">Soon</span>}
                  </CommandPrimitive.Item>
                ))}
              </CommandPrimitive.Group>
            ))}

            {(hosting.length > 0 || databases.length > 0) && (
              <CommandPrimitive.Group heading="Connections" className={groupClass}>
                {hosting.map(({ c, config }) => (
                  <CommandPrimitive.Item
                    key={c._id}
                    value={`${c.alias || c.name} ${config.label} hosting ${c._id}`}
                    onSelect={() => run(() => navigate(`/hosting/${config.key}/${c._id}`))}
                    className={itemClass}
                  >
                    <Server />
                    <span className="flex-1 truncate">{c.alias || c.name}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">{config.label}</span>
                  </CommandPrimitive.Item>
                ))}
                {databases.map((c) => (
                  <CommandPrimitive.Item
                    key={c._id}
                    value={`${c.name} ${c.provider} database ${c._id}`}
                    onSelect={() => run(() => navigate("/databases"))}
                    className={itemClass}
                  >
                    <Database />
                    <span className="flex-1 truncate">{c.name}</span>
                    <span className="font-mono text-[11px] text-muted-foreground">{c.provider}</span>
                  </CommandPrimitive.Item>
                ))}
              </CommandPrimitive.Group>
            )}

            <CommandPrimitive.Group heading="Actions" className={groupClass}>
              <CommandPrimitive.Item
                value="Switch theme light dark"
                onSelect={() => run(() => setTheme(resolvedTheme === "dark" ? "light" : "dark"))}
                className={itemClass}
              >
                {resolvedTheme === "dark" ? <Sun /> : <Moon />}
                <span className="flex-1">Switch to {resolvedTheme === "dark" ? "light" : "dark"} sheet</span>
              </CommandPrimitive.Item>
              <CommandPrimitive.Item value="Settings profile devices" onSelect={() => run(() => navigate("/settings"))} className={itemClass}>
                <Settings />
                <span className="flex-1">Settings</span>
              </CommandPrimitive.Item>
              <CommandPrimitive.Item value="Sign out log out" onSelect={() => run(() => void logout())} className={itemClass}>
                <LogOut />
                <span className="flex-1">Sign out</span>
              </CommandPrimitive.Item>
            </CommandPrimitive.Group>
          </CommandPrimitive.List>
        </CommandPrimitive>
      </DialogContent>
    </Dialog>
  );
}
