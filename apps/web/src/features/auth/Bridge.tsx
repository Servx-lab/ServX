import React, { useState } from 'react';
import { Github, Shield, LogOut } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Status } from "@/components/drawing";
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { useAuth } from './hooks';
import { useToast } from "@/components/ui/use-toast";
import { AuthSheet } from './AuthSheet';

const Bridge = () => {
    const { linkGitHub, user, logout } = useAuth();
    const { toast } = useToast();
    const [isLoading, setIsLoading] = useState(false);

    const handleLinkGitHub = async () => {
        setIsLoading(true);
        try {
            // Leaves for GitHub; the result is only known once GitHub sends the user back
            await linkGitHub();
        } catch (error: any) {
            toast({
                variant: "destructive",
                title: "Linking Failed",
                description: error.message || "Could not link GitHub account.",
            });
            setIsLoading(false);
        }
    };

    const handleLogout = async () => {
        try {
            await logout();
        } catch (error) {
            console.error("Failed to logout", error);
        }
    };

    return (
        <AuthSheet
            title="Connect GitHub"
            subtitle="To create deployments and manage repositories, ServX requires a GitHub connection."
        >
            <div className="space-y-5 p-5 md:p-6">
                {/* Account on the left of the line, GitHub (not drawn yet) below it */}
                <div>
                    <div className="flex items-center gap-3 border p-3">
                        <ProfilePhoto
                            src={user?.photoURL}
                            alt="User"
                            label={user?.displayName || user?.email}
                            className="h-9 w-9 min-h-0"
                        />
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{user?.displayName || user?.email}</p>
                            <p className="truncate font-mono text-[12px] text-muted-foreground">{user?.email}</p>
                        </div>
                        <Status tone="approved">Signed in</Status>
                    </div>
                    <span aria-hidden className="ml-[30px] block h-4 w-px bg-line-strong" />
                    <div className="flex items-center gap-3 border border-dashed border-line-strong p-3">
                        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-sm border bg-background text-muted-foreground">
                            <Github className="h-5 w-5" />
                        </span>
                        <p className="min-w-0 flex-1 text-sm font-medium">GitHub</p>
                        <Status tone="neutral">Not linked</Status>
                    </div>
                </div>

                <p className="flex items-start gap-3 text-sm leading-relaxed text-muted-foreground">
                    <Shield className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>
                        This will link your ServX account <span className="inline-block max-w-full break-all font-mono text-[13px] text-foreground">{user?.email}</span> with your GitHub profile.
                    </span>
                </p>

                <Button onClick={handleLinkGitHub} disabled={isLoading} size="lg" className="w-full">
                    <Github />
                    {isLoading ? 'Connecting...' : 'Link GitHub Account'}
                </Button>

                <Button onClick={handleLogout} variant="ghost" size="sm" className="mx-auto flex">
                    <LogOut />
                    Sign out and try a different account
                </Button>
            </div>
        </AuthSheet>
    );
};

export default Bridge;
