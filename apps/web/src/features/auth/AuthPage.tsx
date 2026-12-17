import React, { useState, useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
    Github, 
    ArrowRight,
    Zap,
    AlertCircle
} from 'lucide-react';
import { Button } from "@/components/ui/button";
import ServXLogo from "@/components/ServXLogo";
import { useAuth } from './hooks';
import { useToast } from "@/components/ui/use-toast";

const GoogleIcon = () => (
    <svg viewBox="0 0 24 24" className="w-5 h-5" aria-hidden="true">
        <path
            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            fill="#4285F4"
        />
        <path
            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            fill="#34A853"
        />
        <path
            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            fill="#FBBC05"
        />
        <path
            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            fill="#EA4335"
        />
    </svg>
);

const AuthPage = () => {
    const { signInWithGitHub, signInWithGoogle, user, isGitHubLinked } = useAuth();
    const { toast } = useToast();
    const [isLoading, setIsLoading] = useState(false);
    const location = useLocation();
    const navigate = useNavigate();

    useEffect(() => {
        // If we were redirected here with an error, show it
        if (location.state?.error) {
            toast({
                variant: "destructive",
                title: "Authentication Error",
                description: location.state.error,
            });
            // Clear the state so we don't keep toasting on reload
            window.history.replaceState({}, document.title);
        } else if (user) {
            // If logged in and no error, redirect away from auth page
            if (isGitHubLinked) {
                navigate('/dashboard', { replace: true });
            } else {
                navigate('/bridge', { replace: true });
            }
        }
    }, [location.state, user, isGitHubLinked, navigate, toast]);

    const handleGitHubLogin = async () => {
        setIsLoading(true);
        try {
            // Leaves for GitHub; the result is only known once GitHub sends the user back
            await signInWithGitHub();
        } catch (error: any) {
            toast({
                variant: "destructive",
                title: "Login Failed",
                description: error.message || "Could not authenticate with GitHub.",
            });
            setIsLoading(false);
        }
    };

    const handleGoogleLogin = async () => {
        setIsLoading(true);
        try {
            await signInWithGoogle();
        } catch (error: any) {
            toast({
                variant: "destructive",
                title: "Login Failed",
                description: error.message || "Could not authenticate with Google.",
            });
            setIsLoading(false);
        }
    };

    return (
        <div className="min-h-screen w-full bg-orizons-void flex items-center justify-center p-4 relative overflow-hidden">
            {/* Background Effects */}
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[800px] h-[800px] bg-orizons-teal/5 rounded-full blur-[120px] pointer-events-none" />
            <div className="absolute top-0 left-0 w-full h-full bg-[url('/grid.svg')] opacity-10 pointer-events-none" />

            <motion.div 
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5 }}
                className="w-full max-w-md relative z-10"
            >
                {/* Brand Header */}
                <div className="text-center mb-8">
                    <ServXLogo showTagline={true} size="lg" className="mb-4" />
                    <p className="text-orizons-text-low mt-2">
                        The developer-first infrastructure platform.
                    </p>
                </div>

                {/* Auth Card */}
                <div className="backdrop-blur-2xl bg-orizons-card/80 border border-orizons-teal rounded-2xl p-8 shadow-2xl relative overflow-hidden group">
                    
                    {/* Subtle border glow animation */}
                    <div className="absolute inset-0 border border-orizons-teal/20 rounded-2xl pointer-events-none" />
                    
                    <div className="space-y-4">
                        {/* Primary Action: GitHub */}
                        <Button 
                            onClick={handleGitHubLogin}
                            disabled={isLoading}
                            className="w-full h-14 bg-orizons-teal hover:bg-orizons-mint text-white font-semibold text-lg rounded-xl shadow-[0_4px_20px_rgba(0,194,203,0.2)] transition-all hover:scale-[1.02] active:scale-[0.98] group relative overflow-hidden"
                        >
                            <span className="relative z-10 flex items-center justify-center gap-3">
                                <Github className="h-5 w-5" />
                                {isLoading ? 'Authenticating...' : 'Continue with GitHub'}
                            </span>
                            {/* Shine effect */}
                            <div className="absolute top-0 -inset-full h-full w-1/2 z-5 block transform -skew-x-12 bg-gradient-to-r from-transparent to-white opacity-20 group-hover:animate-shine" />
                        </Button>

                        <div className="relative py-4">
                            <div className="absolute inset-0 flex items-center">
                                <span className="w-full border-t border-zinc-200" />
                            </div>
                            <div className="relative flex justify-center text-xs uppercase">
                                <span className="bg-[#F8FAFC] px-2 text-zinc-500 font-bold tracking-wider">Alternative</span>
                            </div>
                        </div>

                        {/* Secondary Action: Google */}
                        <Button 
                            onClick={handleGoogleLogin}
                            disabled={isLoading}
                            variant="outline"
                            className="w-full h-12 bg-transparent border-orizons-teal/30 hover:bg-orizons-teal/5 text-orizons-teal hover:text-orizons-mint font-medium rounded-xl transition-all hover:border-orizons-teal/60"
                        >
                            <div className="flex items-center gap-3">
                                <GoogleIcon />
                                Sign in with Google
                            </div>
                        </Button>

                        <div className="relative py-4 mt-2">
                            <div className="absolute inset-0 flex items-center">
                                <span className="w-full border-t border-zinc-200" />
                            </div>
                            <div className="relative flex justify-center text-xs uppercase">
                                <span className="bg-[#F8FAFC] px-2 text-zinc-500 font-bold tracking-wider">Or Use Email</span>
                            </div>
                        </div>

                        {/* Fallback Email Login */}
                        <form 
                            onSubmit={async (e) => {
                                e.preventDefault();
                                setIsLoading(true);
                                const formData = new FormData(e.currentTarget);
                                const email = formData.get('email') as string;
                                const password = formData.get('password') as string;
                                try {
                                    const { supabase } = await import('@/lib/supabase');
                                    const { error } = await supabase.auth.signInWithPassword({ email, password });
                                    if (error) throw error;
                                    toast({ title: "Success", description: "Logged in via email." });
                                    window.location.href = '/dashboard';
                                } catch(err: any) {
                                    toast({ variant: "destructive", title: "Login Failed", description: err.message });
                                } finally {
                                    setIsLoading(false);
                                }
                            }}
                            className="space-y-3"
                        >
                            <input 
                                type="email" 
                                name="email" 
                                placeholder="Email Address" 
                                required
                                className="w-full h-12 px-4 rounded-xl border border-zinc-200 bg-white/50 focus:border-orizons-teal focus:ring-1 focus:ring-orizons-teal outline-none transition-all text-sm"
                            />
                            <input 
                                type="password" 
                                name="password" 
                                placeholder="Password" 
                                required
                                className="w-full h-12 px-4 rounded-xl border border-zinc-200 bg-white/50 focus:border-orizons-teal focus:ring-1 focus:ring-orizons-teal outline-none transition-all text-sm"
                            />
                            <Button 
                                type="submit"
                                disabled={isLoading}
                                className="w-full h-12 bg-zinc-900 hover:bg-zinc-800 text-white font-medium rounded-xl transition-all"
                            >
                                Sign in with Email
                            </Button>
                        </form>
                    </div>

                    {/* Security Note */}
                    <div className="mt-6 flex items-start gap-2 text-xs text-zinc-600 bg-zinc-50 p-3 rounded-lg border border-zinc-200/80">
                        <AlertCircle className="h-4 w-4 text-orizons-teal shrink-0 mt-0.5" />
                        <p>
                            GitHub will ask you to give ServX <span className="text-zinc-900 font-semibold">read and write access</span> to your public and private repositories. You can disconnect GitHub at any time.
                        </p>
                    </div>

                </div>

                <div className="mt-8 text-center">
                    <p className="text-xs text-zinc-500 font-medium">
                        By continuing, you agree to our <Link to="/terms" className="underline hover:text-zinc-900">Terms of Service</Link> and <Link to="/privacy" className="underline hover:text-zinc-900">Privacy Policy</Link>.
                    </p>
                </div>
            </motion.div>
        </div>
    );
};

export default AuthPage;
