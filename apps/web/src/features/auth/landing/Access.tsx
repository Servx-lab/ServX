import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { BookOpen, Check, Github, Laptop, Smartphone, X } from "lucide-react";
import { Heading, primaryButton, quietButton, shell } from "./parts";
import { cn } from "@/lib/utils";

export const REPO = "https://github.com/Servx-lab/ServX";

type Answer = "waiting" | "approved" | "denied";

const NEW_DEVICE: Record<Answer, { title: string; text: string }> = {
  waiting: { title: "Waiting for approval", text: "The password was right. This screen stays shut until the main device answers." },
  approved: { title: "You're in", text: "The main device said yes, so the console opens here." },
  denied: { title: "Signed out", text: "The main device said no. This device is signed out and told why." },
};

/** Device approval, tried out: the visitor answers for the main device */
export function Access() {
  const [answer, setAnswer] = useState<Answer>("waiting");
  const state = NEW_DEVICE[answer];
  const device = "flex min-h-[300px] flex-col rounded-3xl border border-[color:var(--l-line)] bg-[color:var(--l-panel)] p-6 md:p-8";
  return (
    <section id="access" data-tone="day" className={cn(shell, "py-20 md:py-28 lg:py-36")}>
      <Heading title="A password alone does not get in.">
        A new device waits until your main device lets it through, and the people you invite see only the areas you give
        them. Try it: answer the request.
      </Heading>
      <div className="mt-12 grid items-stretch gap-4 md:grid-cols-2 lg:gap-6">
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

      <div id="source" className="mt-24 grid gap-10 lg:mt-36 lg:grid-cols-12">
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
        <dl className="self-end lg:col-span-6">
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
      </div>
    </section>
  );
}
