import { supabaseAdmin } from '../../utils/supabaseAdmin';

/**
 * The user's failed deployments and pipeline runs, latest first, from every source Auto-Medic watches.
 */
export async function getGlobalFailureHistory(userId: string) {
  const { data, error } = await supabaseAdmin
    .from('incidents')
    .select('*')
    .eq('user_id', userId)
    // Only the user's failed deployments: ServX's own API errors are logged for us, not shown to them
    .eq('method', 'DEPLOY')
    .order('timestamp', { ascending: false })
    .limit(30);

  if (error) {
    console.error('[HostingService] Failed to fetch failure history:', error.message);
    throw error;
  }

  return data || [];
}
