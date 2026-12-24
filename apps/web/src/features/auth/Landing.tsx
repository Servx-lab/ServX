import { memo, useCallback, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import ServXLogo from "@/components/ServXLogo";
import { useAuth } from "@/contexts/AuthContext";
import { Access, Source, Teammates } from "./landing/Access";
import { Closing } from "./landing/Closing";
import { Dock } from "./landing/Dock";
import { Hero } from "./landing/Hero";
import { useMagnet } from "./landing/magnet";
import { useOpening } from "./landing/opening";
import { Steps } from "./landing/Steps";
import {
  AttackPathScene,
  AutoMedicScene,
  DatabaseScene,
  DeployScene,
  GitHubScene,
  GlobalOpsScene,
  HostingScene,
  KillSwitchScene,
} from "./landing/Scenes";
import { Stage, useStage } from "./landing/stage/Stage";
import "./landing/landing.css";

/** Kept apart from the page's own state, so a change of section does not draw every section again */
const Story = memo(function Story({ opening, onLockdown }: { opening: boolean; onLockdown: (on: boolean) => void }) {
  return (
    <main className="relative z-10 overflow-x-clip">
      <Hero waiting={opening} />
      <AutoMedicScene />
      <DatabaseScene />
      <HostingScene />
      <GlobalOpsScene onLockdown={onLockdown} />
      <KillSwitchScene />
      <GitHubScene />
      <AttackPathScene />
      <Steps />
      <Access />
      <Teammates />
      <Source />
      <DeployScene />
      <Closing />
    </main>
  );
});

function Page() {
  const stage = useStage();
  const root = useRef<HTMLDivElement>(null);
  const beam = useRef<HTMLDivElement>(null);
  const beamed = useRef(false);
  const reduced = useReducedMotion();
  const opening = useOpening(stage);
  useMagnet();
  const [lockdown, setLockdown] = useState(false);
  const [section, setSection] = useState("");

  // The section across the middle of the window sets the ground of the whole page
  useEffect(() => {
    const sections = [...root.current!.querySelectorAll<HTMLElement>("section[data-tone]")];
    const seen = new IntersectionObserver(
      (entries) =>
        entries.forEach(({ isIntersecting, target }) => {
          if (!isIntersecting) return;
          const { tone } = (target as HTMLElement).dataset;
          root.current!.dataset.tone = tone;
          stage.setNight(tone === "night");
          setSection(target.id);
        }),
      { rootMargin: "-50% 0px -50% 0px" },
    );
    sections.forEach((s) => seen.observe(s));
    return () => seen.disconnect();
  }, [stage]);

  // A bar of light crosses the window once, as the visitor leaves the hero for the first time
  useEffect(() => {
    if (!section || section === "home" || reduced || beamed.current) return;
    beamed.current = true;
    const path = [
      { transform: "translateY(-30vh)", opacity: 0 },
      { opacity: 1, offset: 0.25 },
      { opacity: 1, offset: 0.7 },
      { transform: "translateY(110vh)", opacity: 0 },
    ];
    beam.current?.animate(path, { duration: 950, easing: "cubic-bezier(0.5, 0, 0.3, 1)", direction: "reverse" });
  }, [section, reduced]);

  const onLockdown = useCallback((on: boolean) => setLockdown(on), []);

  return (
    <div
      ref={root}
      data-tone="night"
      data-opening={opening}
      data-alarm={lockdown && section === "global-ops"}
      className="landing min-h-screen font-sans antialiased"
    >
      <div aria-hidden className="landing-ground landing-day pointer-events-none fixed inset-0 z-0" />
      <div aria-hidden className="landing-ground landing-red pointer-events-none fixed inset-0 z-0" />
      <div ref={beam} aria-hidden className="landing-beam pointer-events-none fixed inset-x-0 top-0 z-[2] h-[22vh] opacity-0" />
      <a
        href="#signup"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-full focus:bg-[color:var(--l-fg)] focus:px-4 focus:py-2 focus:text-[color:var(--l-bg)]"
      >
        Skip to sign up
      </a>
      <header className="landing-late absolute inset-x-0 top-0 z-30 flex items-center justify-between px-5 py-5 md:px-10 lg:pr-12">
        <Link to="/" aria-label="ServX home">
          <ServXLogo size="sm" wordmark />
        </Link>
        <div className="flex items-center gap-1 text-[15px] font-medium sm:gap-3">
          <Link to="/auth" className="rounded-full px-4 py-2 transition-colors hover:text-[color:var(--l-accent)]">
            Sign in
          </Link>
          <a
            href="#signup"
            className="rounded-full border border-[color:var(--l-line)] px-4 py-2 transition-colors hover:border-[color:var(--l-accent)]"
          >
            Create account
          </a>
        </div>
      </header>
      <div className="landing-late relative z-40">
        <Dock />
      </div>
      <Story opening={opening} onLockdown={onLockdown} />
    </div>
  );
}

const Landing = () => {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  // Signed-in visitors go straight to their console
  useEffect(() => {
    if (!loading && user) navigate("/dashboard", { replace: true });
  }, [user, loading, navigate]);

  return (
    <Stage>
      <Page />
    </Stage>
  );
};

export default Landing;
