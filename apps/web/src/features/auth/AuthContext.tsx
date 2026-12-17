import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { supabase } from '@/lib/supabase';
import { useNavigate } from 'react-router-dom';
import { AuthContextValue, AuthUser } from './types';
import { syncUser } from './api';
import { useLocalCache } from '@/hooks/useLocalCache';
import { getRepos, getGitHubStatus, saveGitHubInstallationToken, disconnectGitHub as apiDisconnectGitHub } from '@/features/github/api';
import { getHostingStatus, getConnections } from '@/features/hosting/api';

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race<T>([
            promise,
            new Promise<T>((_, reject) => {
                timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
            }),
        ]);
    } finally {
        if (timer) clearTimeout(timer);
    }
}

function extractGitHubOAuthFields(session: any) {
    const providerToken = session?.provider_token;
    const providerRefreshToken = session?.provider_refresh_token;

    return {
        githubAccessToken: providerToken,
        githubRefreshToken: providerRefreshToken,
    };
}

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
    const [user, setUser] = useState<AuthUser | null>(null);
    const [loading, setLoading] = useState(true);
    const [isGitHubLinked, setIsGitHubLinked] = useState(false);
    const [githubTokenValid, setGithubTokenValid] = useState<boolean | null>(null);
    const [isDevicePendingApproval, setIsDevicePendingApproval] = useState<boolean>(false);
    const [isDeviceSetupRequired, setIsDeviceSetupRequired] = useState<boolean>(false);
    const [isDeviceDenied, setIsDeviceDenied] = useState<boolean>(false);
    const navigate = useNavigate();
    const lastSyncedUid = React.useRef<string | null>(null);
    const isRefreshingRef = React.useRef(false);
    const { updateCache, clearCache } = useLocalCache();

    const checkGitHubTokenHealth = useCallback(async (): Promise<boolean> => {
        try {
            const status = await getGitHubStatus();
            if (status.connected && !status.expired) {
                setGithubTokenValid(true);
                return true;
            }
            setGithubTokenValid(false);
            return false;
        } catch {
            setGithubTokenValid(false);
            return false;
        }
    }, []);

    const prefetchUserData = useCallback(async (skipGitHub: boolean) => {
        await new Promise(resolve => setTimeout(resolve, 300));
        try {
            // 1. Fetch connections first to know what to prefetch
            const connections = await getConnections().catch(() => []);
            
            const hasVercel = connections.some(c => c.provider === 'Vercel');
            const hasRender = connections.some(c => c.provider === 'Render');

            // 2. Fetch statuses only for connected providers
            const result = await Promise.allSettled([
                skipGitHub ? Promise.reject('skipped') : getRepos(),
                hasVercel ? getHostingStatus('vercel') : Promise.reject('not_connected'),
                hasRender ? getHostingStatus('render') : Promise.reject('not_connected'),
            ]);

            const [githubRepos, vercelStatus, renderStatus] = result;

            const cacheUpdate: Record<string, any> = {
                connections,
                vercelStatus: vercelStatus.status === 'fulfilled' ? vercelStatus.value : null,
                renderStatus: renderStatus.status === 'fulfilled' ? renderStatus.value : null,
            };

            if (!skipGitHub) {
                cacheUpdate.githubRepos = githubRepos.status === 'fulfilled' ? githubRepos.value : [];
            }

            updateCache(cacheUpdate);
        } catch (err) {
            console.error('[Auth] Failed to prefetch user data:', err);
        }
    }, [updateCache]);

    useEffect(() => {
        let mounted = true;

        const handlePostLoginTasks = async (session: any, mappedUser: AuthUser) => {
            if (lastSyncedUid.current === session.user.id && !session.provider_token) return;
            
            if (!session.provider_token) {
                lastSyncedUid.current = session.user.id;
            }
            
            try {
                const syncPayload: any = {
                    name: mappedUser.displayName || 'User',
                    avatarUrl: mappedUser.photoURL || '',
                };

                // If we have a provider token (from a fresh OAuth login/link), send it to the backend
                if (session.provider_token) {
                    syncPayload.githubAccessToken = session.provider_token;
                    syncPayload.githubRefreshToken = session.provider_refresh_token;
                    syncPayload.githubId = session.user.user_metadata.provider_id;
                }

                let deviceStatus: string | undefined;
                try {
                    deviceStatus = (await syncUser(syncPayload)).error;
                } catch (syncError: any) {
                    deviceStatus = syncError.response?.data?.error;
                    if (deviceStatus !== 'device_denied') throw syncError;
                }
                setIsDevicePendingApproval(deviceStatus === 'device_pending_approval');
                setIsDeviceSetupRequired(deviceStatus === 'device_setup_required');
                setIsDeviceDenied(deviceStatus === 'device_denied');
                // Every other request is refused until this device is approved
                if (deviceStatus) return;

                lastSyncedUid.current = session.user.id;
                
                const identities = session.user.identities || [];
                const hasGitHub = identities.some((id: any) => id.provider === 'github');
                
                let tokenIsGood = false;
                if (hasGitHub) {
                    tokenIsGood = await checkGitHubTokenHealth();
                }
                prefetchUserData(!tokenIsGood);
            } catch (err: any) {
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
                setGithubTokenValid(null);
                lastSyncedUid.current = null;
                clearCache();
            }
            
            setLoading(false);
        });

        return () => {
            mounted = false;
            subscription.unsubscribe();
        };
    }, [clearCache, checkGitHubTokenHealth, prefetchUserData]);

    const signInWithGitHub = async () => {
        try {
            isRefreshingRef.current = true;
            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'github',
                options: {
                    redirectTo: `${window.location.origin}/dashboard`,
                    scopes: 'repo'
                }
            });
            if (error) throw error;
        } catch (error) {
            isRefreshingRef.current = false;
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
            isRefreshingRef.current = true;
            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'github',
                options: {
                    redirectTo: `${window.location.origin}/onboarding`,
                    scopes: 'repo'
                }
            });
            if (error) throw error;
        } catch (error) {
            isRefreshingRef.current = false;
            console.error('Link GitHub Error:', error);
            throw error;
        }
    };

    const refreshGitHubConnection = async () => {
        try {
            isRefreshingRef.current = true;
            const { error } = await supabase.auth.signInWithOAuth({
                provider: 'github',
                options: {
                    redirectTo: `${window.location.origin}/github?success=reconnected`,
                    scopes: 'repo'
                }
            });
            if (error) throw error;
        } catch (error) {
            isRefreshingRef.current = false;
            console.error('[Auth] Failed to refresh GitHub connection:', error);
            throw error;
        }
    };

    const disconnectGitHub = async () => {
        try {
            await apiDisconnectGitHub();
            setIsGitHubLinked(false);
            setGithubTokenValid(false);
            clearCache();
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
            githubTokenValid,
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
            {children}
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
