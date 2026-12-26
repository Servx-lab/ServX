import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { AuthContextValue, AuthUser } from './types';
import { syncUser } from './api';
import { setCacheOwner, writeCache } from '@/hooks/useLocalCache';
import { disconnectGitHub as apiDisconnectGitHub } from '@/features/github/api';
import { getConnections } from '@/features/hosting/api';

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
    const [user, setUser] = useState<AuthUser | null>(null);
    const [loading, setLoading] = useState(true);
    const [isGitHubLinked, setIsGitHubLinked] = useState(false);
    const [isGitHubReady, setIsGitHubReady] = useState(false);
    const [isDevicePendingApproval, setIsDevicePendingApproval] = useState<boolean>(false);
    const [isDeviceSetupRequired, setIsDeviceSetupRequired] = useState<boolean>(false);
    const [isDeviceDenied, setIsDeviceDenied] = useState<boolean>(false);
    const navigate = useNavigate();
    /** What the server already knows: the user, and the GitHub token their sign-in brought. */
    const synced = React.useRef<{ uid: string; token?: string } | null>(null);
    const queryClient = useQueryClient();
    /** Whose data this tab holds, and how often that has changed from one user straight to another. */
    const owner = React.useRef<string | null>(null);
    const [handovers, setHandovers] = useState(0);

    /** Everything one user loaded goes before the next one is shown. Another tab can switch users without a sign-out here. */
    const handOver = useCallback((userId: string | null) => {
        setCacheOwner(userId);
        if (owner.current === userId) return;
        if (owner.current) {
            queryClient.clear();
            sessionStorage.clear();
            synced.current = null;
            setIsGitHubReady(false);
            // The open page starts anew, with nothing left in its own state
            if (userId) setHandovers((n) => n + 1);
        }
        owner.current = userId;
    }, [queryClient]);

    const prefetchUserData = useCallback(async (userId: string) => {
        await new Promise(resolve => setTimeout(resolve, 300));
        writeCache(userId, { connections: await getConnections().catch(() => []) });
    }, []);

    useEffect(() => {
        let mounted = true;

        const handlePostLoginTasks = async (session: any, mappedUser: AuthUser) => {
            // The session keeps its token for up to an hour and returns with every event: once is enough
            const token: string | undefined = session.provider_token || undefined;
            if (synced.current?.uid === session.user.id && (!token || token === synced.current.token)) return;
            synced.current = { uid: session.user.id, token: token ?? synced.current?.token };

            try {
                const syncPayload: any = {
                    name: mappedUser.displayName || 'User',
                    avatarUrl: mappedUser.photoURL || '',
                };

                // If we have a provider token (from a fresh OAuth login/link), send it to the backend
                if (token) {
                    syncPayload.githubAccessToken = token;
                    syncPayload.githubRefreshToken = session.provider_refresh_token;
                }

                let deviceStatus: string | undefined;
                try {
                    deviceStatus = (await syncUser(syncPayload, session.access_token)).error;
                } catch (syncError: any) {
                    deviceStatus = syncError.response?.data?.error;
                    if (deviceStatus !== 'device_denied') throw syncError;
                }
                // Another user took over while the server answered
                if (owner.current !== session.user.id) return;
                setIsDevicePendingApproval(deviceStatus === 'device_pending_approval');
                setIsDeviceSetupRequired(deviceStatus === 'device_setup_required');
                setIsDeviceDenied(deviceStatus === 'device_denied');
                // Every other request is refused until this device is approved
                if (deviceStatus) return;

                setIsGitHubReady(true);
                if (token) void queryClient.invalidateQueries({ queryKey: ['github'] });
                void prefetchUserData(session.user.id);
            } catch (err: any) {
                if (owner.current !== session.user.id) return;
                // Let the next session event try again, and let each page show its own error meanwhile
                synced.current = null;
                setIsGitHubReady(true);
                // If the backend isn't running (e.g. frontend-only dev mode), 
                // silently ignore ERR_NETWORK to prevent console spam.
                if (err.code !== 'ERR_NETWORK') {
                    console.error('[Auth] Background sync/prefetch failed:', err);
                }
            }
        };

        const initAuth = async () => {
            try {
                const hasHash = window.location.hash && (
                    window.location.hash.includes('access_token=') ||
                    window.location.hash.includes('error=')
                );

                const { data: { session } } = await supabase.auth.getSession();
                if (!mounted) return;

                handOver(session?.user?.id ?? null);
                if (session?.user) {
                    const mappedUser: AuthUser = {
                        id: session.user.id,
                        email: session.user.email || '',
                        displayName: session.user.user_metadata.displayName || session.user.user_metadata.full_name || session.user.user_metadata.name || session.user.email?.split('@')[0] || 'User',
                        photoURL: session.user.user_metadata.photoURL || session.user.user_metadata.avatar_url,
                        dateOfBirth: session.user.user_metadata.dateOfBirth || null,
                        occupation: session.user.user_metadata.occupation || null,
                        headline: session.user.user_metadata.headline || null,
                        bio: session.user.user_metadata.bio || null,
                        location: session.user.user_metadata.location || null,
                        website: session.user.user_metadata.website || null,
                        linkedin: session.user.user_metadata.linkedin || null,
                        github: session.user.user_metadata.github || null,
                    };
                    setUser(mappedUser);
                    
                    const identities = session.user.identities || [];
                    setIsGitHubLinked(identities.some(id => id.provider === 'github'));
                    
                    // Background sync (don't block loading)
                    handlePostLoginTasks(session, mappedUser);
                }

                if (hasHash && mounted) {
                    // Fallback timeout in case Supabase's onAuthStateChange drops the event
                    setTimeout(() => {
                        if (mounted) setLoading(false);
                    }, 4000);
                } else if (mounted) {
                    setLoading(false);
                }
            } catch (err) {
                console.error('[Auth] Initial session check failed:', err);
                if (mounted) setLoading(false);
            }
        };

        initAuth();

        const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
            if (!mounted) return;

            const currentUser = session?.user;
            handOver(currentUser?.id ?? null);
            if (currentUser) {
                const mappedUser: AuthUser = {
                    id: currentUser.id,
                    email: currentUser.email || '',
                    displayName: currentUser.user_metadata?.displayName || currentUser.user_metadata?.full_name || currentUser.user_metadata?.name || currentUser.email?.split('@')[0] || 'User',
                    photoURL: currentUser.user_metadata?.photoURL || currentUser.user_metadata?.avatar_url,
                    dateOfBirth: currentUser.user_metadata?.dateOfBirth || null,
                    occupation: currentUser.user_metadata?.occupation || null,
                    headline: currentUser.user_metadata?.headline || null,
                    bio: currentUser.user_metadata?.bio || null,
                    location: currentUser.user_metadata?.location || null,
                    website: currentUser.user_metadata?.website || null,
                    linkedin: currentUser.user_metadata?.linkedin || null,
                    github: currentUser.user_metadata?.github || null,
                };
                setUser(mappedUser);
                const identities = currentUser.identities || [];
                setIsGitHubLinked(identities.some(id => id.provider === 'github'));

                // Handle background tasks without blocking
                handlePostLoginTasks(session, mappedUser);
            } else {
                setUser(null);
                setIsGitHubLinked(false);
            }
            
            setLoading(false);
        });

        return () => {
            mounted = false;
            subscription.unsubscribe();
        };
    }, [handOver, prefetchUserData, queryClient]);

    const signInWithGitHub = async () => {
        try {
            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'github',
                options: {
                    redirectTo: `${window.location.origin}/dashboard`,
                    scopes: 'repo'
                }
            });
            if (error) throw error;
        } catch (error) {
            console.error('GitHub Login Error:', error);
            throw error;
        }
    };

    const signInWithGoogle = async () => {
        try {
            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo: `${window.location.origin}/dashboard`,
                }
            });
            if (error) throw error;
        } catch (error) {
            console.error('Google Login Error:', error);
            throw error;
        }
    };

    const linkGitHub = async () => {
        try {
            const credentials = {
                provider: 'github' as const,
                options: { redirectTo: `${window.location.origin}/onboarding`, scopes: 'repo' }
            };
            // Signing in with a GitHub account that has another email address would open a second ServX account
            let { error } = await supabase.auth.linkIdentity(credentials);
            // Supabase only links when "manual linking" is switched on for the project
            if (error?.code === 'manual_linking_disabled') ({ error } = await supabase.auth.signInWithOAuth(credentials));
            if (error) throw error;
        } catch (error) {
            console.error('Link GitHub Error:', error);
            throw error;
        }
    };

    const refreshGitHubConnection = async () => {
        try {
            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'github',
                options: {
                    redirectTo: `${window.location.origin}/github`,
                    scopes: 'repo'
                }
            });
            if (error) throw error;
        } catch (error) {
            console.error('[Auth] Failed to refresh GitHub connection:', error);
            throw error;
        }
    };

    const disconnectGitHub = async () => {
        try {
            await apiDisconnectGitHub();
            writeCache(owner.current, { githubRepos: [] });
            // A new session comes without the GitHub token of the sign-in, which would connect it again
            await supabase.auth.refreshSession().catch(() => undefined);
            await queryClient.resetQueries({ queryKey: ['github'] });
        } catch (err) {
            console.error('[Auth] Failed to disconnect GitHub:', err);
            throw err;
        }
    };

    const logout = async () => {
        await supabase.auth.signOut();
        navigate('/');
    };

    return (
        <AuthContext.Provider value={{ 
            user, 
            loading, 
            isGitHubLinked,
            isGitHubReady,
            signInWithGitHub, 
            signInWithGoogle,
            linkGitHub,
            refreshGitHubConnection,
            disconnectGitHub,
            logout,
            isDevicePendingApproval,
            isDeviceSetupRequired,
            isDeviceDenied
        }}>
            <React.Fragment key={handovers}>{children}</React.Fragment>
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};
