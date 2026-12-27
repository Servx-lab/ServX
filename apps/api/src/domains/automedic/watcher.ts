import { alertEveryone } from '../alerts/deliver';
import { runDue } from '../backups/watch';
import { checkWatches } from '../packages/watch';
import { checkMonitors } from '../uptime/watch';
import { setUpGithubApp } from './githubApp';
import { checkAllGithub } from './githubWatch';
import { checkHosting } from './hostingWatch';

// shortcut: one server checks everyone in turn; share the users out once a round takes longer than its interval
const GITHUB_EVERY = 30_000;
const HOSTING_EVERY = 60_000;
const ALERTS_EVERY = 15_000;
/** How often is asked which addresses are due. Each one is due once a minute. */
const UPTIME_EVERY = 10_000;
/** The same for repositories: each one is due once a day, and after a push. */
const PACKAGES_EVERY = 15_000;
/** How often is asked whether a backup is due. */
const BACKUPS_EVERY = 30_000;

/** Runs `check` now and then again and again, never twice at the same time. */
function repeat(name: string, check: () => Promise<void>, every: number): void {
  let busy = false;
  const round = async () => {
    if (busy) return;
    busy = true;
    try {
      await check();
    } catch (err: any) {
      console.error(`[Auto-Medic] ${name} could not be checked:`, err.message);
    } finally {
      busy = false;
    }
  };
  void round();
  setInterval(round, every).unref();
}

let started = false;
export function startWatching(): void {
  if (started) return;
  started = true;
  console.log(`[Auto-Medic] Watching GitHub every ${GITHUB_EVERY / 1000} s and hosting accounts every ${HOSTING_EVERY / 1000} s`);
  void setUpGithubApp();
  repeat('GitHub', checkAllGithub, GITHUB_EVERY);
  repeat('Hosting', () => checkHosting(), HOSTING_EVERY);
  repeat('Alerts', alertEveryone, ALERTS_EVERY);
  repeat('Uptime', checkMonitors, UPTIME_EVERY);
  repeat('Packages', checkWatches, PACKAGES_EVERY);
  repeat('Backups', runDue, BACKUPS_EVERY);
}
