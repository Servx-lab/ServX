import React, { useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from './hooks';
import { Loader2 } from 'lucide-react';
import DevicePendingTakeover from './DevicePendingTakeover';
import DeviceOnboarding from './DeviceOnboarding';

interface RequireAuthProps {
    children: JSX.Element;
    requireGitHub?: boolean; // If true, checks for GitHub linkage
}

export const RequireAuth = ({ children, requireGitHub = true }: RequireAuthProps) => {
    const { user, loading, isGitHubLinked, isDevicePendingApproval, isDeviceSetupRequired, isDeviceDenied } = useAuth();
    const location = useLocation();

    // Exact name: pages have their own parameters such as gmail_error
    const authError = [window.location.hash.slice(1), window.location.search]
        .map((part) => new URLSearchParams(part))
        .find((params) => params.has('error'));

    useEffect(() => {
        // Automatically clear the hash from the URL once authentication finishes loading
        if (!loading && window.location.hash && window.location.hash.includes('access_token=')) {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
    }, [loading]);

    if (authError) {
        // Extract the error_description for better debugging
        const errorDesc = authError.get('error_description') || "OAuth failed. Please try again.";
        
        // Clear the URL and redirect back to auth so they aren't stuck forever
        return <Navigate to="/auth" state={{ from: location, error: errorDesc }} replace />;
    }

    if (loading) {
        return (
            <div role="status" aria-label="Loading" className="grid min-h-[100dvh] w-full place-items-center bg-background text-muted-foreground">
                <span className="grid h-14 w-14 place-items-center rounded-full border bg-card">
                    <Loader2 className="h-5 w-5 animate-spin" />
                </span>
            </div>
        );
    }

    if (!user) {
        // Not logged in -> Redirect to Auth page
        return <Navigate to="/auth" state={{ from: location }} replace />;
    }

    // The API refuses everything until the device is approved; these screens get it there
    if (isDeviceSetupRequired) {
        return <DeviceOnboarding />;
    }

    if (isDevicePendingApproval || isDeviceDenied) {
        return <DevicePendingTakeover denied={isDeviceDenied} />;
    }

    if (requireGitHub && !isGitHubLinked) {
        // Logged in but GitHub not linked -> Redirect to Bridge
        // Avoid redirect loop if we are already on Bridge
        if (location.pathname !== '/bridge') {
             return <Navigate to="/bridge" replace />;
        }
    }

    // If we are on Bridge but have GitHub linked, send to Dashboard
    if (location.pathname === '/bridge' && isGitHubLinked) {
        return <Navigate to="/dashboard" replace />;
    }

    return children;
};
