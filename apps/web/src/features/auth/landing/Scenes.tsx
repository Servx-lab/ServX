import { lazy } from "react";
import { DemoFrame } from "./DemoFrame";
import { Heading, Section } from "./parts";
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

const Deploy = lazy(() => import("./showcases/DeployShowcase").then((m) => ({ default: m.DeployShowcase })));

export function AutoMedicScene() {
  return (
    <Section id="auto-medic" tone="night" inner="landing-rows">
      <Heading title="Auto-Medic finds the fault and drafts the fix.">
        When a service breaks, Auto-Medic reads the logs, works out what failed and prepares a repair. You decide when it
        ships.
      </Heading>
      <div className="landing-swap mt-10 grid items-center gap-6 lg:mt-14 lg:grid-cols-12 lg:gap-8">
        <StageSlot id="automedic" className="h-[260px] lg:col-span-3 lg:h-[540px]" />
        <DemoFrame
          className="lg:col-span-9 group-data-[models=off]/stage:lg:col-span-12"
          turn={-14}
          width={860}
          height={500}
          label="Demo of Auto-Medic. An incident arrives in the log stream, the analysis report and request context fill in, and the fix is deployed. The model turns red and buckles, then heals."
        >
          <AutoMedic />
        </DemoFrame>
      </div>
    </Section>
  );
}

export function DatabaseScene() {
  return (
    <Section id="databases" tone="day" inner="landing-rows landing-head">
      <div className="landing-swap grid items-center gap-4 lg:grid-cols-12">
        <Heading enter="left" className="lg:col-span-7" title="Connect a database and search it straight away.">
          Paste a connection string, give it a name, and look through its tables. PostgreSQL, MySQL, MongoDB, Supabase,
          Firebase, Oracle and Redis sit side by side.
        </Heading>
        <StageSlot id="database" className="h-[250px] lg:col-span-5 lg:h-[460px]" />
      </div>
      <DemoFrame
        enter="shutter"
        className="mt-8 lg:mt-4"
        width={1180}
        height={510}
        label="Demo of the database page. MongoDB, PostgreSQL and Firebase are connected one after another, renamed, and searched by column. One disc of the model lights up for each."
      >
        <Databases />
      </DemoFrame>
    </Section>
  );
}

export function HostingScene() {
  return (
    <Section id="hosting" tone="night" inner="landing-two landing-swap grid gap-x-8 gap-y-8 lg:grid-cols-12">
      <Heading enter="deep" className="lg:col-span-9" title="One API key brings your hosting together.">
        Create a key with your host, paste it once, and its services, deployments and failures land on the same page.
        Works with Render, Vercel, Railway, Fly.io and DigitalOcean.
      </Heading>
      <DemoFrame
        className="order-last self-center lg:order-none lg:col-span-9 group-data-[models=off]/stage:lg:col-span-12"
        turn={14}
        width={860}
        height={600}
        label="Demo of the hosting page. An API key is created on Render, copied, and pasted into ServX, and the account's services appear. The shattered cube comes together when the key connects."
      >
        <Hosting />
      </DemoFrame>
      <StageSlot id="hosting" className="h-[260px] lg:col-span-3 lg:h-[600px]" />
    </Section>
  );
}

const OPERATIONS = [
  { title: "See what they see", text: "Pick a teammate and preview exactly which repositories they can reach." },
  { title: "Follow what happens", text: "Sign-ins, warnings and admin actions arrive in one live audit stream." },
  { title: "Close it in one move", text: "Switch your app to maintenance, and open pages follow within about 15 seconds. Switch it back the same way." },
];

/** The one section without a model: the demo gets the room instead */
export function GlobalOpsScene({ onLockdown }: { onLockdown: (on: boolean) => void }) {
  return (
    <Section id="global-ops" tone="night" inner="landing-rows">
      <div>
        <Heading enter="drop" className="lg:max-w-none" title="When it goes wrong, lock it all down.">
          A leaked key or a stolen account needs a fast answer. Global Operations puts the checks and the switch on one page.
        </Heading>
        <ul className="landing-points mt-8 grid gap-x-10 gap-y-5 md:grid-cols-3">
          {OPERATIONS.map(({ title, text }) => (
            <li key={title} className="border-t border-[color:var(--l-line)] pt-3">
              <h3 className="font-semibold">{title}</h3>
              <p className="mt-1 text-[15px] leading-snug text-[color:var(--l-muted)]">{text}</p>
            </li>
          ))}
        </ul>
      </div>
      <DemoFrame
        enter="horizon"
        className="mt-10"
        width={1180}
        height={520}
        label="Demo of global operations. A teammate is chosen, their session is viewed, then a lockdown is started and red light glows behind the demo."
      >
        <GlobalOps onLockdown={onLockdown} />
      </DemoFrame>
    </Section>
  );
}

export function KillSwitchScene() {
  return (
    <Section id="kill-switch" tone="day" inner="landing-beside landing-swap">
      <div className="landing-swap grid items-center gap-4 lg:grid-cols-12">
        <StageSlot id="vscode" className="order-last h-[250px] lg:order-none lg:col-span-5 lg:h-[460px]" />
        <Heading enter="right" className="lg:col-span-7" title="Wire the kill switch into your repo.">
          Install the React SDK, add one key and run the CLI. Your app then asks ServX about every 15 seconds whether it
          should be open, so closing it takes no deploy.
        </Heading>
      </div>
      <DemoFrame
        enter="iris"
        className="mt-8 lg:mt-4"
        width={1220}
        height={680}
        label="Demo of the kill switch set-up. The switch is initialised in ServX, the SDK is installed in VS Code, the key is pasted into the environment file, and the CLI links the repository. The padlock snaps shut."
      >
        <VSCode />
      </DemoFrame>
    </Section>
  );
}

export function GitHubScene() {
  return (
    <Section id="github" tone="day" className="lg:pt-16" inner="landing-two landing-swap grid gap-x-8 gap-y-8 lg:grid-cols-12">
      <Heading enter="left" className="lg:col-span-12 lg:max-w-[52rem]" title="Read your repositories at a glance.">
        Languages, commits, contributors and deployments for every repository you connect, and a switch beside each
        person who has access.
      </Heading>
      <StageSlot id="github" className="h-[260px] lg:col-span-3 lg:h-[600px]" />
      <DemoFrame
        enter="slide"
        className="self-center lg:col-span-9 group-data-[models=off]/stage:lg:col-span-12"
        width={1080}
        height={600}
        label="Demo of GitHub analytics. The GitHub app is authorised, a repository's charts load, and one person's access is switched off. Their branch breaks off the model."
      >
        <GitHub />
      </DemoFrame>
    </Section>
  );
}

export function AttackPathScene() {
  return (
    <Section id="attack-paths" tone="night" inner="landing-one landing-swap grid gap-x-10 gap-y-8 lg:grid-cols-12">
      <div className="flex flex-col lg:col-span-5">
        <Heading enter="deep" title="Find the way in before someone else does.">
          Queue a deep scan of a repository. Gitleaks, Semgrep, Trivy and Syft look for leaked secrets, unsafe code and
          vulnerable packages.
        </Heading>
        <StageSlot id="attackpath" className="mt-6 h-[250px] lg:h-[460px]" />
      </div>
      <DemoFrame
        enter="flip"
        className="self-center lg:col-span-7"
        width={820}
        height={600}
        label="Demo of attack paths. A repository is chosen and a scan is queued. Each finished step turns a layer of the cube, and the route it finds glows red."
      >
        <AttackPath />
      </DemoFrame>
    </Section>
  );
}

export function DeployScene() {
  return (
    <Section id="deployments" tone="night" inner="landing-two landing-swap grid gap-x-8 gap-y-8 lg:grid-cols-12">
      <Heading enter="drop" className="lg:col-span-9" title="Follow every deploy until it is live.">
        Deployments from your hosts arrive with their status, and Render services bring their logs, so a failed build
        shows you why. Push the fix and watch it go up.
      </Heading>
      <DemoFrame
        enter="lift"
        className="order-last self-center lg:order-none lg:col-span-8 group-data-[models=off]/stage:lg:col-span-12"
        width={760}
        height={500}
        label="Demo of a deployment. The first build fails because a setting is missing, and the rocket on the pad turns red and comes apart. The next build succeeds, and the rocket is put back together and launches."
      >
        <Deploy />
      </DemoFrame>
      <StageSlot id="rocket" className="h-[300px] lg:col-span-4 lg:h-[600px]" />
    </Section>
  );
}
