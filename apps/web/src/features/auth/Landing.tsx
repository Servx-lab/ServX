import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, BookOpen, Github, KeyRound, Power } from "lucide-react";
import ServXLogo from "@/components/ServXLogo";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { cn } from "@/lib/utils";
import { Status } from "@/components/drawing";
import { Schematic } from "./landing/Schematic";
import { ApprovalSequence, SwitchTiming } from "./landing/Drawings";
import { SignUpBlock } from "./landing/SignUpBlock";
import { RevisionCloud } from "./landing/RevisionCloud";
import { Scrollspy } from "@/components/vendor/reui/scrollspy";

const REPO = "https://github.com/Servx-lab/ServX";

const NAV = [
  { href: "#systems", label: "Systems" },
  { href: "#security", label: "Security" },
  { href: "#control", label: "Control" },
  { href: "#access", label: "Access" },
  { href: "#source", label: "Source" },
];

type Rev = { rev: string; text: string; time: string };

const stamp = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/* ------------------------------------------------------------------ */
/* Sheet furniture                                                    */
/* ------------------------------------------------------------------ */

function GridRefs() {
  const letters = ["A", "B", "C", "D", "E", "F"];
  return (
    <>
      <div aria-hidden className="pointer-events-none absolute inset-x-6 top-0 hidden h-5 grid-cols-6 md:grid">
        {letters.map((l) => (
          <span key={l} className="label-caps flex items-center justify-center border-l border-border text-[10px] text-muted-foreground first:border-l-0">
            {l}
          </span>
        ))}
      </div>
      <div aria-hidden className="pointer-events-none absolute inset-y-6 left-0 hidden w-5 grid-rows-4 md:grid">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className="label-caps flex items-center justify-center border-t border-border text-[10px] text-muted-foreground first:border-t-0">
            {n}
          </span>
        ))}
      </div>
    </>
  );
}

function Cell({ k, children, className }: { k: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("border-b px-4 py-2.5", className)}>
      <div className="label-caps text-[10px] text-muted-foreground">{k}</div>
      <div className="mt-0.5 text-sm font-medium">{children}</div>
    </div>
  );
}

function SectionHead({ title, children }: { title: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="max-w-2xl">
      <h2 className="font-display text-[clamp(2rem,4.2vw,3.5rem)] font-extrabold leading-[0.98] tracking-[-0.02em] [font-stretch:118%] [text-wrap:balance]">
        {title}
      </h2>
      {children && <div className="mt-5 max-w-[62ch] text-[17px] leading-relaxed text-muted-foreground">{children}</div>}
    </div>
  );
}

/** The title block in the corner of each sheet, as on a real drawing set. */
function TitleBlock({ sheet, title }: { sheet: string; title: string }) {
  return (
    <div className="mx-auto -mt-8 flex max-w-7xl justify-end px-5 pb-10 md:-mt-14 md:px-10 md:pb-12">
      <div className="grid w-full max-w-[380px] grid-cols-[minmax(0,1fr)_84px] border bg-card">
        <Cell k="Title" className="border-b-0 border-r">{title}</Cell>
        <Cell k="Sheet" className="border-b-0">{sheet}</Cell>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Hero sheet                                                         */
/* ------------------------------------------------------------------ */

function HeroSheet() {
  const [open, setOpen] = useState(false);
  const [revs, setRevs] = useState<Rev[]>([{ rev: "A", text: "Example stack drawn", time: "—" }]);
  const formRef = useRef<HTMLDivElement>(null);

  const throwSwitch = () => {
    const next = !open;
    setOpen(next);
    setRevs((r) => {
      const letter = String.fromCharCode(65 + ((r.length) % 26));
      return [...r, { rev: letter, text: next ? "S1 opened: maintenance on" : "S1 closed: traffic restored", time: stamp() }].slice(-3);
    });
  };

  const focusForm = () => {
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    formRef.current?.querySelector<HTMLInputElement>("input[type=email]")?.focus({ preventScroll: true });
  };

  return (
    <div data-sheet="blue" className="relative p-2 md:p-3">
      <div className="sheet-grid relative min-h-[calc(100svh-1rem)] border-[1.5px] border-foreground md:min-h-[calc(100svh-1.5rem)]">
        <span aria-hidden className="pointer-events-none absolute inset-[5px] border border-border" />
        <GridRefs />

        <div className="relative flex min-h-[inherit] flex-col md:pl-5 md:pt-5">
          {/* Top strip: drawing title + sheet index */}
          <header className="flex items-center justify-between gap-4 border-b px-4 py-3 md:px-6">
            <Link to="/" aria-label="ServX home" className="shrink-0">
              <ServXLogo size="sm" wordmark className="items-start" />
            </Link>
            <nav aria-label="Sections" className="hidden items-center gap-1 lg:flex">
              {NAV.map((n) => (
                <a key={n.href} href={n.href} className="rounded-sm px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground">
                  {n.label}
                </a>
              ))}
            </nav>
            <div className="flex items-center gap-2">
              <Link to="/auth" className="rounded-sm px-3 py-2 text-sm font-medium hover:bg-accent">
                Sign in
              </Link>
              <Button size="sm" onClick={focusForm}>
                <span className="sm:hidden">Sign up</span>
                <span className="hidden sm:inline">Create free account</span>
              </Button>
            </div>
          </header>

          <div className="grid flex-1 lg:grid-cols-[minmax(0,1fr)_360px]">
            {/* Drawing field */}
            <div className="flex min-w-0 flex-col px-4 pb-6 pt-7 md:px-8 md:pt-8">
              <h1 className="font-display text-[clamp(2.5rem,5.6vw,5.75rem)] font-black leading-[0.92] tracking-[-0.025em] [font-stretch:116%] [text-wrap:balance]">
                See every system.
                <br />
                <span className="text-muted-foreground">Switch any of it</span> off.
              </h1>
              <p className="mt-5 max-w-[60ch] text-[17px] leading-relaxed text-muted-foreground md:text-lg">
                ServX draws your hosting, databases, repositories and public exposure on one sheet, and puts a real
                maintenance switch in front of your app.
              </p>

              <div className="mt-7 min-w-0 border bg-background/40">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5">
                  <span className="label-caps text-muted-foreground">Example stack · not your data</span>
                  <button
                    type="button"
                    onClick={throwSwitch}
                    aria-pressed={open}
                    className={cn(
                      "group inline-flex h-9 items-center gap-2.5 rounded-sm border px-3 text-sm font-semibold transition-colors duration-150",
                      open
                        ? "border-redline bg-redline text-primary-foreground hover:bg-redline/90"
                        : "border-foreground bg-foreground text-primary-foreground hover:bg-foreground/90",
                    )}
                  >
                    <Power className="h-4 w-4" />
                    {open ? "Close S1 · restore traffic" : "Throw S1 · maintenance on"}
                  </button>
                </div>
                <div className="hidden aspect-[800/330] w-full p-4 md:block">
                  <Schematic open={open} orientation="wide" />
                </div>
                <div className="mx-auto aspect-[340/600] w-full max-w-[340px] p-3 md:hidden">
                  <Schematic open={open} orientation="tall" />
                </div>
                <p className="sr-only" aria-live="polite">
                  {open ? "Switch S1 is open. In a real app every visitor now sees the maintenance screen." : "Switch S1 is closed. Traffic flows."}
                </p>
              </div>

              <div className="mt-6 grid gap-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                <div>
                  <div className="label-caps mb-2 text-muted-foreground">Notes</div>
                  <ol className="space-y-2 text-[14px] leading-snug">
                    {[
                      "S1 is ServX's maintenance switch. In your app it works through the @servx/react provider, which checks in every 15 seconds.",
                      "Exposure checks watch your public domains for missing security headers and open ports.",
                      "Attack Paths scans the repository for secrets, risky code and vulnerable dependencies.",
                    ].map((t, i) => (
                      <li key={i} className="grid grid-cols-[22px_1fr] gap-2">
                        <span className="grid h-[20px] w-[20px] place-items-center rounded-full border border-foreground font-mono text-[10px] font-semibold">{i + 1}</span>
                        <span className="text-muted-foreground">{t}</span>
                      </li>
                    ))}
                  </ol>
                </div>
                <div>
                  <div className="label-caps mb-2 text-muted-foreground">Revisions</div>
                  <table className="w-full border text-[13px]">
                    <thead>
                      <tr className="border-b border-line-strong">
                        <th className="label-caps w-10 px-2 py-1.5 text-left font-medium text-muted-foreground">Rev</th>
                        <th className="label-caps px-2 py-1.5 text-left font-medium text-muted-foreground">Change</th>
                        <th className="label-caps px-2 py-1.5 text-right font-medium text-muted-foreground">Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {revs.map((r, i) => (
                        <tr key={`${r.rev}-${i}`} className="border-b last:border-b-0 animate-sheet-in">
                          <td className="px-2 py-1.5 font-mono font-semibold">{r.rev}</td>
                          <td className={cn("px-2 py-1.5", /opened/.test(r.text) && "text-redline")}>{r.text}</td>
                          <td className="px-2 py-1.5 text-right font-mono text-muted-foreground">{r.time}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Title block: the working sign-up form */}
            <aside ref={formRef} id="signup" className="flex flex-col border-t bg-card/70 lg:border-l lg:border-t-0">
              <div className="grid grid-cols-2">
                <Cell k="Project" className="border-r">Your production stack</Cell>
                <Cell k="Drawn by">You</Cell>
              </div>
              <div className="flex-1 px-4 py-5 md:px-5">
                {/* Wide screens: the hero is taller than the form, so the form travels with the reader */}
                <div className="lg:sticky lg:top-6">
                  <SignUpBlock />
                </div>
              </div>
              <div className="grid grid-cols-3 border-t">
                <Cell k="Sheet" className="border-b-0 border-r">S-00</Cell>
                <Cell k="Scale" className="border-b-0 border-r">1 : 1</Cell>
                <Cell k="Source" className="border-b-0">Public</Cell>
              </div>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Sections                                                           */
/* ------------------------------------------------------------------ */

const SYSTEMS = [
  { k: "Hosting", who: "Render · Vercel · Railway · Fly.io · DigitalOcean", what: "Services, deployments and failed deploys" },
  { k: "Databases", who: "PostgreSQL · MySQL · MongoDB · Supabase · Firebase · Oracle · Redis", what: "Databases, tables and documents, server metrics" },
  { k: "Source", who: "GitHub", what: "Repositories and who has access to each" },
  { k: "Exposure", who: "Your domains", what: "Missing security headers, and open ports with a Shodan key" },
];

function Systems() {
  return (
    <section id="systems" data-sheet="white" className="sheet-grid scroll-mt-4 border-t outline-none lg:scroll-mt-[42px]">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-20 md:px-10 md:py-28 [&>*]:min-w-0 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <SectionHead title="Everything you run, drawn on one sheet.">
          Connect a hosting account, a database or GitHub once. ServX reads it with the token you give it and shows the real
          state, or plainly says when something is not connected yet.
        </SectionHead>
        <div>
          {/* Phones: one card per system, so nothing hides past the right edge */}
          <ul className="border bg-card text-sm sm:hidden">
            {SYSTEMS.map((s) => (
              <li key={s.k} className="border-b px-4 py-4 last:border-b-0">
                <div className="font-semibold">{s.k}</div>
                <div className="mt-1 font-mono text-[12px] leading-relaxed text-muted-foreground">{s.who}</div>
                <div className="mt-2">{s.what}</div>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[560px] border bg-card text-left text-sm">
            <thead>
              <tr className="border-b border-line-strong">
                <th className="label-caps px-4 py-3 font-medium text-muted-foreground">System</th>
                <th className="label-caps px-4 py-3 font-medium text-muted-foreground">Connects to</th>
                <th className="label-caps px-4 py-3 font-medium text-muted-foreground">What you see</th>
              </tr>
            </thead>
            <tbody>
              {SYSTEMS.map((s) => (
                <tr key={s.k} className="border-b align-top last:border-b-0">
                  <td className="px-4 py-4 font-semibold">{s.k}</td>
                  <td className="px-4 py-4 font-mono text-[12px] leading-relaxed text-muted-foreground">{s.who}</td>
                  <td className="px-4 py-4">{s.what}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          <p className="mt-3 text-[13px] text-muted-foreground">AWS and Coolify are not supported yet.</p>
        </div>
      </div>
      <TitleBlock sheet="S-01" title="Systems schedule" />
    </section>
  );
}

const STAGES = [
  { tool: "gitleaks", finds: "Secrets committed to the repository" },
  { tool: "semgrep", finds: "Risky code patterns" },
  { tool: "trivy", finds: "Vulnerable dependencies" },
  { tool: "syft", finds: "An inventory of what ships" },
];

function Security() {
  return (
    <section id="security" data-sheet="blue" className="sheet-grid scroll-mt-4 border-t outline-none lg:scroll-mt-[42px]">
      <div className="mx-auto max-w-7xl px-5 py-20 md:px-10 md:py-28">
        <SectionHead title="Find the risk before someone else does.">
          Attack Paths runs four open scanners against a GitHub repository and shows every stage as it happens, including
          the ones that could not run. Exposure Analysis keeps watching your public domains.
        </SectionHead>

        <ol className="mt-14 grid border md:grid-cols-4">
          {STAGES.map((s, i) => (
            <li key={s.tool} className="relative border-b p-5 last:border-b-0 md:border-b-0 md:border-r md:last:border-r-0">
              <div className="flex items-center gap-2">
                <span className="grid h-6 w-6 place-items-center rounded-full border border-foreground font-mono text-[11px] font-semibold">{i + 1}</span>
                <span className="font-mono text-[13px] font-semibold">{s.tool}</span>
              </div>
              <p className="mt-3 text-[15px] leading-snug text-muted-foreground">{s.finds}</p>
              {i < STAGES.length - 1 && (
                <span aria-hidden className="absolute -right-[7px] top-1/2 z-10 hidden h-3 w-3 -translate-y-1/2 rotate-45 border-r border-t border-foreground bg-background md:block" />
              )}
            </li>
          ))}
        </ol>

        <figure className="mt-12 grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-center">
          <div className="relative min-w-0 p-5">
            <RevisionCloud className="pointer-events-none absolute inset-0 h-full w-full" />
            {/* Solid ground so the tag cuts the cloud line */}
            <span className="absolute -top-2.5 left-8 z-10 bg-background">
              <Status tone="redline">Example finding · critical · gitleaks</Status>
            </span>
            <pre className="overflow-x-auto whitespace-pre-wrap border bg-card p-4 font-mono text-[12.5px] leading-6 [overflow-wrap:anywhere] sm:whitespace-pre">
              <code>
                <span className="text-muted-foreground">src/lib/payments.ts</span>
                {"\n"}
                <span className="text-muted-foreground">12 </span>import Stripe from "stripe";{"\n"}
                <span className="text-muted-foreground">13 </span>
                <span className="bg-redline/20">const stripe = new Stripe("sk_live_51H…");</span>
                {"\n"}
                <span className="text-muted-foreground">14 </span>export default stripe;
              </code>
            </pre>
          </div>
          <figcaption className="min-w-0 space-y-3">
            <p className="font-display text-2xl font-bold leading-tight [font-stretch:110%]">A live payment key in the code.</p>
            <p className="max-w-[52ch] text-[15px] leading-relaxed text-muted-foreground">
              Each finding shows where it is, the evidence and what to do next. When a scanner could not run, the scan says
              it finished with gaps instead of pretending the repository is clean.
            </p>
          </figcaption>
        </figure>
      </div>
      <TitleBlock sheet="S-02" title="Security scan" />
    </section>
  );
}

function Control() {
  return (
    <section id="control" data-sheet="white" className="sheet-grid scroll-mt-4 border-t outline-none lg:scroll-mt-[42px]">
      <div className="mx-auto max-w-7xl px-5 py-20 md:px-10 md:py-28">
        <SectionHead title="Act from the same sheet you read.">
          Seeing a problem is half the job. ServX puts the controls next to the evidence.
        </SectionHead>

        <div className="mt-14 grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
          <article className="flex flex-col border bg-card">
            <header className="flex items-center gap-3 border-b px-5 py-4">
              <span className="grid h-9 w-9 place-items-center rounded-sm border bg-background"><Power className="h-4 w-4" /></span>
              <h3 className="text-lg font-semibold">Maintenance mode</h3>
            </header>
            <div className="flex flex-1 flex-col gap-4 p-5">
              <p className="text-[15px] leading-relaxed text-muted-foreground">
                Wrap your app once. When you switch maintenance on in ServX, every visitor sees a maintenance screen within
                about 15 seconds, or your own screen if you build one with <code className="font-mono text-[13px] text-foreground">useServX()</code>. The PIN in your app only reads the switch; flipping it takes your ServX sign-in.
              </p>
              <SwitchTiming />
              <div className="relative">
              {/* On phones the line runs past the edge: the fade says it scrolls */}
              <span aria-hidden className="pointer-events-none absolute inset-y-px right-px w-10 bg-gradient-to-l from-secondary to-transparent sm:hidden" />
              <pre className="overflow-x-auto rounded-sm border bg-secondary p-4 font-mono text-[12.5px] leading-6">
                <code>
                  <span className="text-muted-foreground">{"// main.tsx"}</span>{"\n"}
                  {'import { ServXProvider } from "@servx/react";'}{"\n\n"}
                  {"<ServXProvider projectKey={import.meta.env.VITE_SERVX_PIN}>"}{"\n"}
                  {"  <App />"}{"\n"}
                  {"</ServXProvider>"}
                </code>
              </pre>
              </div>
            </div>
          </article>

          <article className="flex flex-col border bg-card">
            <header className="flex items-center gap-3 border-b px-5 py-4">
              <span className="grid h-9 w-9 place-items-center rounded-sm border bg-background"><KeyRound className="h-4 w-4" /></span>
              <h3 className="text-lg font-semibold">Incidents with a next step</h3>
            </header>
            <div className="flex flex-1 flex-col gap-4 p-5">
              <p className="text-[15px] leading-relaxed text-muted-foreground">
                Failed deployments on your connected hosting accounts become incidents on the dashboard: what failed and
                where. Auto-Medic lays out the error, a diagnosis and a suggested next step for each one.
              </p>
              <ul className="border text-sm">
                {[
                  { s: "Critical", t: "Deployment failed: missing environment variable", m: "DEPLOY vercel · web" },
                  { s: "High", t: "Migration failed during release", m: "DEPLOY render · api" },
                ].map((r) => (
                  <li key={r.t} className="grid grid-cols-[auto_1fr] items-start gap-3 border-b px-3 py-2.5 last:border-b-0">
                    <Status tone="redline" className="mt-0.5">{r.s}</Status>
                    <span className="min-w-0">
                      <span className="block truncate">{r.t}</span>
                      <span className="block font-mono text-[11px] text-muted-foreground">{r.m}</span>
                    </span>
                  </li>
                ))}
              </ul>
              {/* The first row opened in Auto-Medic: the same three panels the console shows */}
              <div className="border text-sm">
                <div className="flex flex-col gap-0.5 border-b px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                  <span className="label-caps text-muted-foreground">Auto-Medic · first row</span>
                  <span className="font-mono text-[11px] text-muted-foreground">DEPLOY vercel · web</span>
                </div>
                <dl>
                {[
                  { k: "Error", v: "NEXT_PUBLIC_AUTH_DOMAIN is not defined", mono: true },
                  { k: "Diagnosis", v: "The production build reads a variable that is only set for Preview." },
                  { k: "Suggested fix", v: "Add the variable to Production in Vercel, then redeploy." },
                ].map((r) => (
                  <div key={r.k} className="grid gap-1 border-b px-3 py-2.5 last:border-b-0 sm:grid-cols-[7.5rem_1fr] sm:gap-3">
                    <dt className="label-caps pt-0.5 text-[10px] text-muted-foreground">{r.k}</dt>
                    <dd className={cn("min-w-0 break-words", r.mono && "font-mono text-[12px]")}>{r.v}</dd>
                  </div>
                ))}
                </dl>
              </div>
              <p className="label-caps text-muted-foreground">Example incident</p>
            </div>
          </article>
        </div>
      </div>
      <TitleBlock sheet="S-03" title="Controls" />
    </section>
  );
}

function Access() {
  const steps = [
    { t: "A new device signs in", d: "It gets nothing yet. It waits on a screen that says why." },
    { t: "Your main device is asked", d: "The request appears on the device you set as main." },
    { t: "You approve or deny", d: "Approved devices get in. Denied ones are signed out and told." },
  ];
  return (
    <section id="access" data-sheet="blue" className="sheet-grid scroll-mt-4 border-t outline-none lg:scroll-mt-[42px]">
      <div className="mx-auto grid max-w-7xl gap-12 px-5 py-20 md:px-10 md:py-28 [&>*]:min-w-0 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <SectionHead title="Access is approved, never assumed.">
          A password alone does not open ServX on a new device. And the people you invite only see the areas you give
          them.
        </SectionHead>
        <div className="border">
          {/* Too small to read on a phone: there the numbered notes carry it alone */}
          <div className="hidden border-b p-4 sm:block md:p-6">
            <ApprovalSequence />
          </div>
          <ol className="relative grid gap-0">
            {steps.map((s, i) => (
              <li key={s.t} className="grid grid-cols-[56px_1fr] border-b last:border-b-0">
                <div className="flex items-start justify-center border-r pt-5">
                  <span className="grid h-7 w-7 place-items-center rounded-full border border-foreground font-mono text-[12px] font-semibold">
                    {i + 1}
                  </span>
                </div>
                <div className="p-5">
                  <h3 className="text-lg font-semibold">{s.t}</h3>
                  <p className="mt-1 text-[15px] text-muted-foreground">{s.d}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <TitleBlock sheet="S-04" title="Device approval" />
    </section>
  );
}

function Source() {
  const terms = [
    { k: "Licence", v: "PolyForm Strict 1.0.0", d: "Read it and run it for noncommercial use. It may not be copied into other products." },
    { k: "SDKs", v: "MIT", d: "@servx/react and @servx/cli can go in any app, commercial or not." },
    { k: "Contributions", v: "Pull requests", d: "Fork on GitHub only to prepare a pull request to this repository." },
    { k: "Your data", v: "Check it yourself", d: "Every place ServX stores or sends your data is in the public source." },
  ];
  return (
    <section id="source" data-sheet="white" className="sheet-grid scroll-mt-4 border-t outline-none lg:scroll-mt-[42px]">
      <div className="mx-auto max-w-7xl px-5 py-20 md:px-10 md:py-28">
        <SectionHead title="Read every line.">
          The ServX source is public. Read it, check how your data is handled and send improvements as pull requests.
        </SectionHead>
        <dl className="mt-14 grid gap-px border bg-border sm:grid-cols-2 lg:grid-cols-4">
          {terms.map((t) => (
            <div key={t.k} className="bg-card p-5">
              <dt className="label-caps text-muted-foreground">{t.k}</dt>
              <dd className="mt-2 font-display text-xl font-bold [font-stretch:108%]">{t.v}</dd>
              <dd className="mt-2 text-[14px] leading-snug text-muted-foreground">{t.d}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild size="lg">
            <a href={REPO} target="_blank" rel="noreferrer">
              <Github /> View the source
            </a>
          </Button>
          <Button asChild size="lg" variant="outline">
            <a href={`${REPO}/blob/main/CONTRIBUTING.md`} target="_blank" rel="noreferrer">
              <BookOpen /> How to contribute
            </a>
          </Button>
        </div>
      </div>
      <TitleBlock sheet="S-05" title="Source and licence" />
    </section>
  );
}

function Close() {
  const { signInWithGitHub } = useAuth();
  return (
    <section data-sheet="blue" className="border-t">
      <div className="mx-auto max-w-7xl px-5 py-20 md:px-10 md:py-24">
        <div className="grid gap-10 border-[1.5px] border-foreground p-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-end md:p-10">
          <h2 className="font-display text-[clamp(2.2rem,5vw,4.25rem)] font-black leading-[0.95] tracking-[-0.02em] [font-stretch:122%] [text-wrap:balance]">
            Put your stack on one sheet.
          </h2>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" onClick={() => void signInWithGitHub()}>
              <Github /> Continue with GitHub
            </Button>
            <Button size="lg" variant="outline" asChild>
              <a href="#signup">
                Use email <ArrowRight />
              </a>
            </Button>
          </div>
        </div>

        <footer className="mt-12 flex flex-col gap-4 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-3">
            <ServXLogo size="sm" />
            <span>© 2026 Servx-lab · Source available under PolyForm Strict 1.0.0</span>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-5">
            <Link to="/privacy" className="hover:text-foreground">Privacy</Link>
            <Link to="/terms" className="hover:text-foreground">Terms</Link>
            <a href={REPO} target="_blank" rel="noreferrer" className="hover:text-foreground">GitHub</a>
            <Link to="/auth" className="hover:text-foreground">Sign in</Link>
          </nav>
        </footer>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */

/** Height of the sticky sheet index: 40px row plus its two rules */
const SHEET_INDEX_H = 42;

/** The set's sheet index, pinned once the hero scrolls away; marks the sheet being read. Wide screens only, like the header nav. */
const SheetIndex = () => {
  const reduce = useReducedMotion();
  return (
    <Scrollspy
      offset={SHEET_INDEX_H}
      smooth={!reduce}
      className="sticky top-0 z-30 -mb-px hidden items-center justify-between gap-4 border-y border-foreground bg-background pl-6 pr-3 lg:flex"
    >
      <nav aria-label="Sheet index" className="flex items-center">
        <span className="label-caps mr-3 text-[10px] text-muted-foreground">Sheet index</span>
        {NAV.map((n, i) => (
          <a
            key={n.href}
            href={n.href}
            data-scrollspy-anchor={n.href.slice(1)}
            className="flex h-10 items-center gap-2 border-b-2 border-transparent px-3 text-sm text-muted-foreground transition-colors hover:text-foreground data-[active]:border-foreground data-[active]:font-medium data-[active]:text-foreground"
          >
            <span className="font-mono text-[11px]">S-0{i + 1}</span>
            {n.label}
          </a>
        ))}
      </nav>
      <Button asChild size="sm">
        <a href="#signup">Create free account</a>
      </Button>
    </Scrollspy>
  );
};

const Landing = () => {
  const { user, loading } = useAuth();
  const navigate = useNavigate();

  // Signed-in visitors go straight to their console
  useEffect(() => {
    if (!loading && user) navigate("/dashboard", { replace: true });
  }, [user, loading, navigate]);

  return (
    <div data-sheet="blue" className="min-h-screen font-sans antialiased">
      <a href="#signup" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:bg-background focus:px-3 focus:py-2">
        Skip to sign up
      </a>
      <main className="overflow-x-clip">
        <HeroSheet />
        <SheetIndex />
        <Systems />
        <Security />
        <Control />
        <Access />
        <Source />
        <Close />
      </main>
    </div>
  );
};

export default Landing;
