import { useReducedMotion } from "framer-motion";
import { Activity, Cloud, Code2, Database, Github, Globe, House, KeyRound, Rocket, Route, Shield, UserPlus } from "lucide-react";
import { Scrollspy } from "@/components/vendor/reui/scrollspy";

const ITEMS = [
  { id: "home", icon: House, label: "Home" },
  { id: "auto-medic", icon: Activity, label: "Auto-Medic" },
  { id: "databases", icon: Database, label: "Databases" },
  { id: "hosting", icon: Cloud, label: "Hosting" },
  { id: "global-ops", icon: Globe, label: "Global Ops" },
  { id: "kill-switch", icon: Code2, label: "Kill switch" },
  { id: "github", icon: Github, label: "GitHub" },
  { id: "attack-paths", icon: Shield, label: "Attack Paths" },
  { id: "how-it-works", icon: Route, label: "Three steps" },
  { id: "access", icon: KeyRound, label: "Access" },
  { id: "deployments", icon: Rocket, label: "Deployments" },
  { id: "signup", icon: UserPlus, label: "Sign up" },
];

/** The floating rail from the original landing: opens on hover or focus, and marks the section being read */
export function Dock() {
  const reduce = useReducedMotion();
  return (
    <Scrollspy offset={0} smooth={!reduce} className="fixed left-5 top-1/2 z-40 hidden -translate-y-1/2 lg:block">
      <nav
        aria-label="Sections"
        className="landing-dock group/dock flex w-[52px] flex-col gap-1 overflow-hidden rounded-[26px] border bg-[#101215] p-1.5 text-[#b6c3d3] shadow-[0_24px_60px_-20px_rgb(0_0_0/0.6)] focus-within:w-[176px] hover:w-[176px]"
      >
        {ITEMS.map(({ id, icon: Icon, label }) => (
          <a
            key={id}
            href={`#${id}`}
            data-scrollspy-anchor={id}
            className="flex h-10 shrink-0 items-center gap-3 whitespace-nowrap rounded-full px-[11px] text-sm font-medium transition-colors hover:bg-white/10 hover:text-white data-[active]:bg-[#24d5de] data-[active]:text-[#04161a]"
          >
            <Icon aria-hidden className="h-[18px] w-[18px] shrink-0" />
            <span className="opacity-0 transition-opacity duration-200 group-focus-within/dock:opacity-100 group-hover/dock:opacity-100">
              {label}
            </span>
          </a>
        ))}
      </nav>
    </Scrollspy>
  );
}
