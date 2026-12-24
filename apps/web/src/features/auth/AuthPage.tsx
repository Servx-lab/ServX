import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Info } from 'lucide-react';
import ServXLogo from '@/components/ServXLogo';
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

    // The landing page's black, white and teal, whichever theme the console is in
    return (
        <div data-sheet="night" className="flex min-h-[100dvh] w-full flex-col">
            <header className="flex items-center justify-between px-5 py-5 md:px-10">
                <Link to="/" aria-label="ServX home">
                    <ServXLogo size="sm" wordmark />
                </Link>
                <Link to="/" className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-[15px] font-medium transition-colors hover:text-ring">
                    <ArrowLeft aria-hidden className="h-4 w-4" /> Home
                </Link>
            </header>

            <main className="flex flex-1 items-start justify-center px-4 pb-12 pt-4 md:items-center md:pt-0">
                <div className="w-full max-w-[440px]">
                    <div className="landing-form overflow-hidden rounded-3xl border bg-card">
                        <div className="p-6 sm:p-8">
                            <SignUpBlock idPrefix="auth" defaultSignIn />
                        </div>
                        <div className="flex gap-2.5 border-t px-6 py-4 text-[13px] leading-snug text-muted-foreground sm:px-8">
                            <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-ring" />
                            <p>
                                GitHub will ask you to give ServX <span className="font-semibold text-foreground">read and write access</span> to your public and private repositories. You can disconnect GitHub at any time.
                            </p>
                        </div>
                    </div>
                    <p className="mt-5 text-center text-xs text-muted-foreground">
                        By continuing, you agree to our{' '}
                        <Link to="/terms" className="text-foreground underline decoration-line-strong underline-offset-4 hover:text-ring">Terms of Service</Link> and{' '}
                        <Link to="/privacy" className="text-foreground underline decoration-line-strong underline-offset-4 hover:text-ring">Privacy Policy</Link>.
                    </p>
                </div>
            </main>
        </div>
    );
};

export default AuthPage;
