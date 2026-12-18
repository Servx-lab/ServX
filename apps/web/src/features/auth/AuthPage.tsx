import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Info } from 'lucide-react';
import ServXLogo from '@/components/ServXLogo';
import { ThemeToggle } from '@/components/drawing';
import { useAuth } from './hooks';
import { useToast } from '@/components/ui/use-toast';
import { SignUpBlock } from './landing/SignUpBlock';

const AuthPage = () => {
    const { user, isGitHubLinked } = useAuth();
    const { toast } = useToast();
    const location = useLocation();
    const navigate = useNavigate();

    useEffect(() => {
        // If we were redirected here with an error, show it
        if (location.state?.error) {
            toast({
                variant: 'destructive',
                title: 'Could not sign in',
                description: location.state.error,
            });
            // Clear the state so we don't keep toasting on reload
            window.history.replaceState({}, document.title);
        } else if (user) {
            // If logged in and no error, redirect away from auth page
            navigate(isGitHubLinked ? '/dashboard' : '/bridge', { replace: true });
        }
    }, [location.state, user, isGitHubLinked, navigate, toast]);

    return (
        <div className="sheet-grid flex min-h-[100dvh] w-full flex-col bg-background text-foreground">
            <header className="flex items-center justify-between px-4 py-4 md:px-8">
                <Link to="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
                    <ArrowLeft className="h-4 w-4" /> Home
                </Link>
                <ThemeToggle />
            </header>

            <main className="flex flex-1 items-start justify-center px-4 pb-12 pt-4 md:items-center md:pt-0">
                <div className="w-full max-w-[420px] animate-sheet-in">
                    <div className="relative border-[1.5px] border-foreground bg-card">
                        <span aria-hidden className="pointer-events-none absolute inset-[4px] border border-border" />
                        <div className="relative flex items-center justify-between border-b px-6 py-4">
                            <ServXLogo size="sm" wordmark className="items-start" />
                            <span className="label-caps text-muted-foreground">Sheet A-01 · Sign in</span>
                        </div>
                        <div className="relative px-6 py-6">
                            <SignUpBlock idPrefix="auth" defaultSignIn />
                        </div>
                        <div className="relative flex gap-2.5 border-t px-6 py-4 text-[13px] leading-snug text-muted-foreground">
                            <Info className="mt-0.5 h-4 w-4 shrink-0" />
                            <p>
                                GitHub will ask you to give ServX <span className="font-semibold text-foreground">read and write access</span> to your public and private repositories. You can disconnect GitHub at any time.
                            </p>
                        </div>
                    </div>
                    <p className="mt-5 text-center text-xs text-muted-foreground">
                        By continuing, you agree to our{' '}
                        <Link to="/terms" className="text-foreground underline decoration-line-strong underline-offset-4">Terms of Service</Link> and{' '}
                        <Link to="/privacy" className="text-foreground underline decoration-line-strong underline-offset-4">Privacy Policy</Link>.
                    </p>
                </div>
            </main>
        </div>
    );
};

export default AuthPage;
