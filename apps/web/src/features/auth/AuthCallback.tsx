import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { Loader2 } from 'lucide-react';
import { AuthSheet } from './AuthSheet';

const AuthCallback = () => {
    const { user, loading } = useAuth();
    const navigate = useNavigate();

    useEffect(() => {
        if (!loading) {
            if (user) {
                console.log('[AuthCallback] User authenticated, redirecting to dashboard');
                navigate('/dashboard');
            } else {
                console.warn('[AuthCallback] No user session found after callback, redirecting to login');
                navigate('/auth');
            }
        }
    }, [user, loading, navigate]);

    return (
        <AuthSheet width="max-w-sm" title="Completing Sign-in..." subtitle="You will be redirected automatically.">
            <div role="status" aria-label="Completing sign-in" className="flex items-center justify-center px-5 py-6">
                <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
        </AuthSheet>
    );
};

export default AuthCallback;
