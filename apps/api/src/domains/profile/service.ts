import { supabaseAdmin } from '../../utils/supabaseAdmin';
export { supabaseAdmin };

export async function getUserProfile(uid: string) {
  const { data: user, error } = await supabaseAdmin
    .from('user_profiles')
    .select('*')
    .eq('id', uid)
    .single();

  if (error || !user) return null;

  return {
    uid: user.id,
    email: user.email,
    name: user.display_name,
    avatarUrl: user.avatar_url,
    createdAt: user.created_at,
  };
}

