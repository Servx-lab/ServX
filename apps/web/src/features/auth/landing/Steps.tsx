import { useEffect, useRef, useState } from "react";
import { GitPullRequest, Key, Server, Shield } from "lucide-react";
import { cn } from "@/lib/utils";
import { Heading, Section } from "./parts";
import { StageSlot, useStage } from "./stage/Stage";

const card = "flex items-center gap-3 rounded-xl border border-[color:var(--l-line)] bg-[color:var(--l-bg)] p-4";

function Connect() {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {[
        { icon: Key, name: "Vercel API key", value: "••••••••92X8" },
        { icon: Server, name: "Render service", value: "api-example.onrender.com" },
      ].map(({ icon: Icon, name, value }) => (
        <div key={name} className={card}>
          <Icon aria-hidden className="h-5 w-5 shrink-0 text-[color:var(--l-accent)]" />
          <div className="min-w-0">
            <p className="font-semibold">{name}</p>
            <p className="truncate font-mono text-[13px] text-[color:var(--l-muted)]">{value}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

function Defend({ found }: { found: boolean }) {
  return (
    <div className="flex items-center gap-6">
      <div aria-hidden className="relative grid h-36 w-36 shrink-0 place-items-center overflow-hidden rounded-full border border-[#b3171f]/40">
        <div className="absolute inset-0 motion-safe:animate-[spin_3.2s_linear_infinite]" style={{ background: "conic-gradient(from 0deg, transparent 270deg, rgb(179 23 31 / 0.4))" }} />
        <div className="absolute inset-[17%] rounded-full border border-[#b3171f]/40" />
        <div className="absolute inset-[34%] rounded-full border border-[#b3171f]/50" />
        <Shield className="relative h-7 w-7 text-[#b3171f]" />
        <span className={cn("absolute left-[24%] top-[26%] h-3 w-3 rounded-full bg-[#b3171f] transition-transform duration-500", found ? "scale-100" : "scale-0")} />
        <span className="absolute bottom-[30%] right-[22%] h-3 w-3 rounded-full bg-[#00646d]" />
      </div>
      <div>
        <p className="font-semibold">Leaked key in a repository</p>
        <p className="mt-1 text-[15px] text-[color:var(--l-muted)]">Found by an Attack Paths scan, with the file and line to look at.</p>
      </div>
    </div>
  );
}

function Heal() {
  return (
    <div className={cn(card, "items-start")}>
      <GitPullRequest aria-hidden className="mt-0.5 h-5 w-5 shrink-0 text-[color:var(--l-accent)]" />
      <div>
        <p className="font-mono text-[14px]">fix: handle unhandled promise rejection in auth middleware</p>
        <p className="mt-2 text-[15px] text-[color:var(--l-muted)]">Drafted by Auto-Medic. Waiting for your review.</p>
      </div>
    </div>
  );
}

const STEPS = [
  { title: "Connect", text: "Add your API keys and connection strings once. They are encrypted before they are stored." },
  { title: "Monitor and defend", text: "Watch services, repositories and public exposure together, and see the risk while it is still small." },
  { title: "Heal", text: "Auto-Medic reads the logs and drafts the fix. You approve it." },
];

/** The three steps from the original landing. The dish listens, finds a fault, and heals as each step is read. */
export function Steps() {
  const stage = useStage();
  const list = useRef<HTMLOListElement>(null);
  const [step, setStep] = useState(0);

  useEffect(() => {
    const seen = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setStep(Number((e.target as HTMLElement).dataset.step))),
      { rootMargin: "-50% 0px -50% 0px" },
    );
    list.current!.querySelectorAll("[data-step]").forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    if (step === 0) stage.set("radar", { heat: 0, heal: 0, shake: 0, shatter: 0, spin: 0.5, particles: 0 });
    if (step === 1) stage.set("radar", { heat: 1, heal: 0, shake: 0.25, shatter: 0.05, spin: 2.4, particles: 0 });
    if (step === 2) stage.set("radar", { heat: 1, heal: 1, shake: 0, shatter: 0, spin: 1, particles: 1 });
    if (step !== 2) return;
    // The repaired dish keeps the healing colour for a moment, then goes back to white
    const done = setTimeout(() => stage.set("radar", { heat: 0, particles: 0 }), 2600);
    return () => clearTimeout(done);
  }, [step, stage]);

  return (
    <Section id="how-it-works" tone="day" long>
      <div className="landing-swap grid gap-x-10 gap-y-8 lg:grid-cols-12">
        <div className="landing-stays lg:col-span-6">
          <Heading enter="right" title="Three steps to total control.">One flow, from the first key to the finished fix.</Heading>
          <StageSlot id="radar" className="h-[340px] lg:sticky lg:top-[calc(50vh-290px)] lg:h-[580px]" />
        </div>
        <ol ref={list} className="flex flex-col gap-6 lg:col-span-6 lg:gap-0 lg:group-data-[models=off]/stage:col-span-12">
          {STEPS.map(({ title, text }, i) => (
            <li key={title} data-step={i} className="landing-stop landing-step flex flex-col justify-center lg:min-h-[74vh]">
              <div
                className={cn(
                  "rounded-3xl border bg-[color:var(--l-panel)] p-6 transition-[border-color,transform] duration-500 md:p-8",
                  step === i ? "border-[color:var(--l-accent)]" : "border-[color:var(--l-line)] motion-safe:lg:scale-[0.96]",
                )}
              >
                <h3 className="font-display text-2xl font-bold tracking-tight md:text-3xl">
                  {i + 1}. {title}
                </h3>
                <p className="mb-6 mt-3 text-[17px] leading-relaxed text-[color:var(--l-muted)]">{text}</p>
                {i === 0 && <Connect />}
                {i === 1 && <Defend found={step === 1} />}
                {i === 2 && <Heal />}
                <p className="mt-4 text-sm text-[color:var(--l-muted)]">Example data</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Section>
  );
}
