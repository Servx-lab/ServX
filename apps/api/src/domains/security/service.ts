import { NotFoundError } from '@servx/errors';

import { supabaseAdmin } from '../../utils/supabaseAdmin';

export interface ProjectGroup {
  id: string;
  name: string;
  assets: {
    type: 'repo' | 'hosting' | 'db';
    id: string;
    provider?: string;
    url?: string;
  }[];
}

/**
 * Fetch all project groups for a given user.
 */
export async function getUserProjectGroups(userId: string): Promise<ProjectGroup[]> {
  const { data, error } = await supabaseAdmin
    .from('project_groups')
    .select('*')
    .eq('user_id', userId);

  if (error) {
    console.error('[GroupsService] Failed to fetch groups:', error.message);
    throw error;
  }

  return data || [];
}

/**
 * Save or update a project group.
 */
export async function saveProjectGroup(
  userId: string,
  group: Partial<ProjectGroup>
): Promise<ProjectGroup | null> {
  if (group.id) {
    // The upsert matches on id alone, so without this a known id would take over someone else's group
    const { data: existing, error: readError } = await supabaseAdmin
      .from('project_groups')
      .select('user_id')
      .eq('id', group.id)
      .maybeSingle();
    if (readError) throw readError;
    if (existing && existing.user_id !== userId) throw new NotFoundError('Group not found.');
  }

  const { data, error } = await supabaseAdmin
    .from('project_groups')
    .upsert({
      id: group.id,
      user_id: userId,
      name: group.name,
      assets: group.assets || [],
      updated_at: new Date().toISOString()
    })
    .select()
    .single();

  if (error) {
    console.error('[GroupsService] Failed to save group:', error.message);
    throw error;
  }

  return data;
}

/**
 * Delete a project group.
 */
export async function deleteProjectGroup(userId: string, groupId: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('project_groups')
    .delete()
    .eq('id', groupId)
    .eq('user_id', userId)
    .select('id');

  if (error) {
    throw error;
  }
  if (!data?.length) throw new NotFoundError('Group not found.');
}
