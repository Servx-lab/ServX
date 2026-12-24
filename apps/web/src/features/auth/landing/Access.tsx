import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, Check, Github, Laptop, Lock, LockOpen, Smartphone, X } from "lucide-react";
import { Heading, primaryButton, quietButton, Section } from "./parts";
import { StageSlot, useStage } from "./stage/Stage";
import { cn } from "@/lib/utils";

export const REPO = "https://github.com/Servx-lab/ServX";

type Answer = "waiting" | "approved" | "denied";

const NEW_DEVICE: Record<Answer, { title: string; text: string }> = {
  waiting: { title: "Waiting for approval", text: "The password was right. This screen stays shut until the main device answers." },
  approved: { title: "You're in", text: "The main device said yes, so the console opens here." },
  denied: { title: "Signed out", text: "The main device said no. This device is signed out and told why." },
};

const TEAMMATES = [
  { id: "backend_contractor", tag: "DEV", areas: "GitHub, Hosting" },
  { id: "frontend_intern", tag: "EXT", areas: "GitHub" },
  { id: "data_analyst", tag: "OPS", areas: "Databases" },
];

/** Access control from the original landing, with working locks */
export function Teammates() {
  const [locked, setLocked] = useState<string[]>(["frontend_intern"]);
  return (
    <Section id="teammates" tone="day" className="pt-0 md:pt-0 lg:pt-0" inner="landing-one grid items-center gap-10 lg:grid-cols-12">
      <Heading className="lg:col-span-5" enter="left" title="Lock out anyone in one click.">
        Give each teammate only the areas they need, and take them back the moment you have to. Try the locks.
      </Heading>
      <div className="rounded-3xl border border-[color:var(--l-line)] bg-[color:var(--l-panel)] p-5 md:p-7 lg:col-span-7">
        <div className="flex items-center justify-between gap-4 pb-4">
          <h3 className="font-display text-xl font-bold tracking-tight">People with access</h3>
          <p aria-live="polite" className="text-sm font-medium text-[color:var(--l-muted)]">
            {locked.length} of {TEAMMATES.length} locked
          </p>
        </div>
        <ul className="grid gap-3">
          {TEAMMATES.map(({ id, tag, areas }) => {
            const out = locked.includes(id);
            return (
              <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-[color:var(--l-line)] bg-[color:var(--l-bg)] p-4">
                <span aria-hidden className={cn("grid h-11 w-11 place-items-center rounded-xl text-xs font-bold text-white transition-colors", out ? "bg-[#b3171f]" : "bg-[#00646d]")}>
                  {tag}
                </span>
                <span className="min-w-0 flex-1 basis-40">
                  <span className={cn("block truncate font-semibold", out && "line-through")}>{id}</span>
                  <span className="block text-sm text-[color:var(--l-muted)]">{out ? "Access revoked" : areas}</span>
                </span>
                <button
                  type="button"
                  aria-label={out ? `Unlock ${id}` : `Lock access for ${id}`}
                  onClick={() => setLocked((was) => (out ? was.filter((x) => x !== id) : [...was, id]))}
                  className={cn(out ? quietButton : primaryButton, "h-11 w-[9.5rem] px-4")}
                >
                  {out ? <LockOpen aria-hidden className="h-4 w-4" /> : <Lock aria-hidden className="h-4 w-4" />}
                  {out ? "Unlock" : "Lock access"}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="mt-4 text-sm text-[color:var(--l-muted)]">Example data</p>
      </div>
    </Section>
  );
}

/** Device approval, tried out: the visitor answers for the main device */
export function Access() {
  const [answer, setAnswer] = useState<Answer>("waiting");
  const state = NEW_DEVICE[answer];
  const stage = useStage();

  // Yes draws the bolts and then swings the vault door; no leaves it shut and turns it red
  useEffect(() => {
    const open = answer === "approved";
    const denied = answer === "denied";
    stage.set("vault", { heat: denied ? 1 : 0, shake: denied ? 0.8 : 0 });
    const bolts = () => [1, 2].forEach((group) => stage.setGroup("vault", group, { slide: group === 2 && open ? -0.15 : 0 }));
    const door = () => [1, 2].forEach((group) => stage.setGroup("vault", group, { twist: open ? -1.2 : 0 }));
    if (open) bolts();
    else door();
    const next = setTimeout(open ? door : bolts, open ? 650 : 500);
    const calm = setTimeout(() => stage.set("vault", { shake: 0 }), 700);
    return () => {
      clearTimeout(next);
      clearTimeout(calm);
    };
  }, [answer, stage]);

  const device = "landing-device flex min-h-[300px] flex-col rounded-3xl border border-[color:var(--l-line)] bg-[color:var(--l-panel)] p-6 md:p-8";
  return (
    <Section id="access" tone="day" inner="landing-vault">
      <div className="landing-swap grid items-center gap-4 lg:grid-cols-12">
        <Heading className="lg:col-span-6" title="A password alone does not get in.">
          A new device waits until your main device lets it through. Try it: answer the request, and watch the vault.
        </Heading>
        <StageSlot id="vault" className="h-[250px] lg:col-span-6 lg:h-[540px]" />
      </div>
      <div className="mt-8 grid items-stretch gap-4 md:grid-cols-2 lg:gap-6">
        <div className={device}>
          <p className="flex items-center gap-2 text-sm font-medium text-[color:var(--l-muted)]">
            <Smartphone aria-hidden className="h-4 w-4" /> Your main device
          </p>
          <p className="mt-6 font-display text-2xl font-bold tracking-tight">A new device wants to sign in</p>
          <p className="mt-2 text-[color:var(--l-muted)]">Example: Chrome on Windows, just now.</p>
          <div className="mt-auto flex flex-wrap gap-3 pt-8">
            {answer === "waiting" ? (
              <>
                <button type="button" className={primaryButton} onClick={() => setAnswer("approved")}>
                  <Check aria-hidden className="h-4 w-4" /> Approve
                </button>
                <button type="button" className={quietButton} onClick={() => setAnswer("denied")}>
                  <X aria-hidden className="h-4 w-4" /> Deny
                </button>
              </>
            ) : (
              <button type="button" className={quietButton} onClick={() => setAnswer("waiting")}>
                Ask again
              </button>
            )}
          </div>
        </div>
        <div className={device}>
          <p className="flex items-center gap-2 text-sm font-medium text-[color:var(--l-muted)]">
            <Laptop aria-hidden className="h-4 w-4" /> The new device
          </p>
          <div aria-live="polite" className="mt-6 flex flex-1 flex-col [perspective:900px]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={answer}
                initial={{ opacity: 0, rotateX: -50, y: 20 }}
                animate={{ opacity: 1, rotateX: 0, y: 0 }}
                exit={{ opacity: 0, rotateX: 40, y: -14 }}
                transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-1 flex-col"
              >
                <p className="font-display text-2xl font-bold tracking-tight">{state.title}</p>
                <p className="mt-2 max-w-[44ch] text-[color:var(--l-muted)]">{state.text}</p>
                <span
                  aria-hidden
                  className={cn(
                    "mt-auto grid h-16 w-16 place-items-center rounded-full",
                    answer === "waiting" && "border-2 border-dashed border-[color:var(--l-muted)] text-[color:var(--l-muted)] motion-safe:animate-[spin_9s_linear_infinite]",
                    answer === "approved" && "bg-[#00757f] text-white",
                    answer === "denied" && "bg-[#b3171f] text-white",
                  )}
                >
                  {answer === "approved" && <Check className="h-7 w-7" />}
                  {answer === "denied" && <X className="h-7 w-7" />}
                </span>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </Section>
  );
}

/** Where the code is, and what may be done with it */
export function Source() {
  return (
    <Section id="source" tone="day" className="pt-0 md:pt-0 lg:pt-0" inner="landing-one grid items-center gap-10 lg:grid-cols-12">
      <div className="lg:col-span-6">
        <Heading title="Read every line.">
          The ServX source is public. Check how your data is handled, and send improvements as pull requests.
        </Heading>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href={REPO} target="_blank" rel="noreferrer" className={primaryButton}>
            <Github aria-hidden className="h-4 w-4" /> View the source
          </a>
          <a href={`${REPO}/blob/main/CONTRIBUTING.md`} target="_blank" rel="noreferrer" className={quietButton}>
            <BookOpen aria-hidden className="h-4 w-4" /> How to contribute
          </a>
        </div>
      </div>
      <dl className="lg:col-span-6">
        {[
          ["ServX", "PolyForm Strict 1.0.0", "Read it and run it for noncommercial use."],
          ["The SDKs", "MIT", "@servx/react and @servx/cli can go in any app, commercial or not."],
        ].map(([what, licence, meaning]) => (
          <div key={what} className="grid gap-x-6 gap-y-1 border-t border-[color:var(--l-line)] py-6 sm:grid-cols-[7rem_1fr]">
            <dt className="text-[color:var(--l-muted)]">{what}</dt>
            <dd>
              <span className="block font-display text-xl font-bold tracking-tight">{licence}</span>
              <span className="mt-1 block text-[color:var(--l-muted)]">{meaning}</span>
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}
