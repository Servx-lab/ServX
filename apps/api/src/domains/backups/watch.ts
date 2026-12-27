import { supabaseAdmin } from '../../utils/supabaseAdmin';
import { must, runPlan, type Plan } from './run';

const HOUR = 60 * 60_000;
const KEEP_HISTORY = 90 * 24 * HOUR;

let busy = false;
let again = false;
let cleaned = 0;

/** Makes the backups that are due. One at a time on each server: each can need all the memory and time there is. */
export async function runDue(): Promise<void> {
  // Asked during a round: that round looks once more, so nothing waits for the next one
  again = true;
  if (busy) return;
  busy = true;
  try {
    if (Date.now() - cleaned > HOUR) {
      cleaned = Date.now();
      const old = new Date(Date.now() - KEEP_HISTORY).toISOString();
      // Runs whose file is still in the storage stay, however old they are
      await must(supabaseAdmin.from('backup_runs').delete().lt('ended_at', old).or('state.in.(failed,stopped),deleted_at.not.is.null'));
    }
    while (again) {
      again = false;
      const [plan] = await must<Plan[]>(supabaseAdmin.rpc('claim_backup_plan'));
      if (!plan) continue;
      again = true;
      // Claimed for three minutes; it comes around again by itself
      await runPlan(plan).catch((err) => console.error(`[Backups] ${plan.id} could not be stored:`, err.message));
    }
  } finally {
    busy = false;
  }
}
