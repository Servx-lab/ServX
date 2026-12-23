import { lazy } from "react";
import { cn } from "@/lib/utils";
import { DemoFrame } from "./DemoFrame";
import { Heading, shell } from "./parts";
import { StageSlot } from "./stage/Stage";

const AutoMedic = lazy(() => import("./showcases/AutoMedicShowcase").then((m) => ({ default: m.AutoMedicShowcase })));
const Databases = lazy(() => import("./showcases/DatabaseShowcase").then((m) => ({ default: m.DatabaseShowcase })));
const Hosting = lazy(() =>
  import("./showcases/HostingIntegrationShowcase").then((m) => ({ default: m.HostingIntegrationShowcase })),
);
const GlobalOps = lazy(() => import("./showcases/GlobalOpsShowcase").then((m) => ({ default: m.GlobalOpsShowcase })));
const VSCode = lazy(() =>
  import("./showcases/VSCodeIntegrationShowcase").then((m) => ({ default: m.VSCodeIntegrationShowcase })),
);
const GitHub = lazy(() =>
  import("./showcases/GitHubAnalyticsShowcase").then((m) => ({ default: m.GitHubAnalyticsShowcase })),
);
const AttackPath = lazy(() => import("./showcases/AttackPathShowcase").then((m) => ({ default: m.AttackPathShowcase })));

const scene = cn(shell, "scroll-mt-0 py-20 md:py-28 lg:py-36");

export function AutoMedicScene() {
  return (
    <section id="auto-medic" data-tone="night" className={scene}>
      <Heading title="Auto-Medic finds the fault and drafts the fix.">
        When a service breaks, Auto-Medic reads the logs, works out what failed and prepares a repair. You decide when it
        ships.
      </Heading>
      <div className="mt-10 grid items-center gap-6 lg:mt-14 lg:grid-cols-12 lg:gap-8">
        <StageSlot id="automedic" className="h-[340px] lg:col-span-4 lg:h-[540px]" />
        <DemoFrame
          className="lg:col-span-8 group-data-[models=off]/stage:lg:col-span-12"
          turn={-14}
          width={860}
          height={500}
          label="Demo of Auto-Medic. An incident arrives in the log stream, the analysis report and request context fill in, and the fix is deployed. The model turns red and buckles, then heals."
        >
          <AutoMedic />
        </DemoFrame>
      </div>
    </section>
  );
}

export function DatabaseScene() {
  return (
    <section id="databases" data-tone="day" className={scene}>
      <div className="grid items-center gap-4 lg:grid-cols-12">
        <Heading className="lg:col-span-7" title="Connect a database and search it straight away.">
          Paste a connection string, give it a name, and look through its tables. PostgreSQL, MySQL, MongoDB, Supabase,
          Firebase, Oracle and Redis sit side by side.
        </Heading>
        <StageSlot id="database" className="h-[320px] lg:col-span-5 lg:h-[460px]" />
      </div>
      <DemoFrame
        className="mt-8 lg:mt-4"
        width={1180}
        height={510}
        label="Demo of the database page. MongoDB, PostgreSQL and Firebase are connected one after another, renamed, and searched by column. One disc of the model lights up for each."
      >
        <Databases />
      </DemoFrame>
    </section>
  );
}

export function HostingScene() {
  return (
    <section id="hosting" data-tone="night" className={cn(scene, "grid gap-x-8 gap-y-8 lg:grid-cols-12")}>
      <Heading className="lg:col-span-9" title="One API key brings your hosting together.">
        Create a key with your host, paste it once, and its services, deployments and failures land on the same page.
        Works with Render, Vercel, Railway, Fly.io and DigitalOcean.
      </Heading>
      <DemoFrame
        className="order-last self-center lg:order-none lg:col-span-8 group-data-[models=off]/stage:lg:col-span-12"
        turn={14}
        width={860}
        height={600}
        label="Demo of the hosting page. An API key is created on Render, copied, and pasted into ServX, and the account's services appear. The shattered cube comes together when the key connects."
      >
        <Hosting />
      </DemoFrame>
      <StageSlot id="hosting" className="h-[340px] lg:col-span-4 lg:h-[600px]" />
    </section>
  );
}

export function GlobalOpsScene({ onLockdown }: { onLockdown: (on: boolean) => void }) {
  return (
    <section id="global-ops" data-tone="night" className={cn(scene, "relative")}>
      <StageSlot
        id="globalops"
        className="mx-auto -mb-4 h-[340px] lg:absolute lg:right-[2%] lg:top-16 lg:mb-0 lg:h-[640px] lg:w-[50%]"
      />
      <Heading className="relative lg:flex lg:min-h-[400px] lg:max-w-[36rem] lg:flex-col lg:justify-center" title="When it goes wrong, lock it all down.">
        See the product as any teammate sees it, watch every action in the audit stream, and close the whole system with
        one control.
      </Heading>
      <DemoFrame
        className="relative mt-10 lg:mt-28"
        width={1180}
        height={520}
        label="Demo of global operations. A teammate is chosen, their session is viewed, then a lockdown is started. The page turns red and the armour plates of the globe lift."
      >
        <GlobalOps onLockdown={onLockdown} />
      </DemoFrame>
    </section>
  );
}

export function KillSwitchScene() {
  return (
    <section id="kill-switch" data-tone="day" className={scene}>
      <div className="grid items-center gap-4 lg:grid-cols-12">
        <StageSlot id="vscode" className="order-last h-[320px] lg:order-none lg:col-span-5 lg:h-[460px]" />
        <Heading className="lg:col-span-7" title="Wire the kill switch into your repo.">
          Install the React SDK, add one key and run the CLI. Your app then asks ServX about every 15 seconds whether it
          should be open, so closing it takes no deploy.
        </Heading>
      </div>
      <DemoFrame
        className="mt-8 lg:mt-4"
        width={1220}
        height={680}
        label="Demo of the kill switch set-up. The switch is initialised in ServX, the SDK is installed in VS Code, the key is pasted into the environment file, and the CLI links the repository. The padlock snaps shut."
      >
        <VSCode />
      </DemoFrame>
    </section>
  );
}

export function GitHubScene() {
  return (
    <section id="github" data-tone="day" className={cn(scene, "grid gap-x-8 gap-y-8 lg:grid-cols-12 lg:pt-16")}>
      <Heading className="lg:col-span-12 lg:max-w-[52rem]" title="Read your repositories at a glance.">
        Languages, commits, contributors and deployments for every repository you connect, and a switch beside each
        person who has access.
      </Heading>
      <StageSlot id="github" className="h-[300px] lg:col-span-3 lg:h-[600px]" />
      <DemoFrame
        className="self-center lg:col-span-9 group-data-[models=off]/stage:lg:col-span-12"
        turn={-12}
        width={1080}
        height={600}
        label="Demo of GitHub analytics. The GitHub app is authorised, a repository's charts load, and one person's access is switched off. Their branch breaks off the model."
      >
        <GitHub />
      </DemoFrame>
    </section>
  );
}

export function AttackPathScene() {
  return (
    <section id="attack-paths" data-tone="night" className={cn(scene, "grid gap-x-10 gap-y-8 lg:grid-cols-12")}>
      <div className="flex flex-col lg:col-span-5">
        <Heading title="Find the way in before someone else does.">
          Queue a deep scan of a repository. Gitleaks, Semgrep, Trivy and Syft look for leaked secrets, unsafe code and
          vulnerable packages.
        </Heading>
        <StageSlot id="attackpath" className="mt-6 h-[340px] lg:h-[460px]" />
      </div>
      <DemoFrame
        className="self-center lg:col-span-7"
        turn={14}
        width={820}
        height={600}
        label="Demo of attack paths. A repository is chosen and a scan is queued. Each finished step turns a layer of the cube, and the route it finds glows red."
      >
        <AttackPath />
      </DemoFrame>
    </section>
  );
}
