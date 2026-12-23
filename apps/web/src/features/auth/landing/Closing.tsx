import { Link } from "react-router-dom";
import ServXLogo from "@/components/ServXLogo";
import { cn } from "@/lib/utils";
import { REPO } from "./Access";
import { SignUpBlock } from "./SignUpBlock";
import { StageSlot } from "./stage/Stage";
import { Heading, shell } from "./parts";
import { isMirrored, Mirrored } from "./sides";

export function Closing() {
  const mirrored = isMirrored("closing");
  const link = "underline-offset-4 hover:text-[color:var(--l-fg)] hover:underline";
  return (
    <section data-tone="night" className={cn(shell, "landing-stop landing-closing pb-10 pt-20 md:pt-28 lg:pt-36")}>
      <div data-mirrored={mirrored} className="landing-swap grid items-center gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <Mirrored.Provider value={mirrored}>
            <Heading title="Put your whole stack behind one switch.">
              Connect the first system now and add the rest when you are ready.
            </Heading>
            <StageSlot id="mark" className="landing-mark mt-4 h-[240px] md:h-[340px]" />
          </Mirrored.Provider>
        </div>
        <div
          id="signup"
          data-sheet="white"
          className="scroll-mt-24 rounded-3xl border bg-card p-6 text-foreground shadow-[0_40px_120px_-30px_rgb(0_0_0/0.7)] sm:p-8 lg:col-span-5"
        >
          <SignUpBlock idPrefix="close" />
        </div>
      </div>
      <footer className="mt-24 flex flex-col gap-5 border-t border-[color:var(--l-line)] pt-8 text-sm text-[color:var(--l-muted)] md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-3">
          <ServXLogo size="sm" />
          <span>© 2026 Servx-lab. Source available under PolyForm Strict 1.0.0.</span>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-6">
          <Link to="/privacy" className={link}>Privacy</Link>
          <Link to="/terms" className={link}>Terms</Link>
          <a href={REPO} target="_blank" rel="noreferrer" className={link}>GitHub</a>
          <Link to="/auth" className={link}>Sign in</Link>
        </nav>
      </footer>
    </section>
  );
}
