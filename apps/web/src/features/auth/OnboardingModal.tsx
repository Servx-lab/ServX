import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { 
    Monitor, 
    ArrowRight, 
    Briefcase,
    MapPin,
    Loader2
} from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from '@/lib/supabase';
import { toast } from 'sonner';

interface OnboardingModalProps {
    userName?: string | null;
    authMethod?: 'github' | 'google' | null;
}

export const OnboardingModal = ({ userName, authMethod = 'github' }: OnboardingModalProps) => {
    const navigate = useNavigate();
    const [profession, setProfession] = useState('');
    const [location, setLocation] = useState('');
    const [fetchingLocation, setFetchingLocation] = useState(true);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        const fetchLocation = async () => {
            try {
                const res = await fetch('https://ipapi.co/json/');
                const data = await res.json();
                if (data.city && data.country_name) {
                    setLocation(`${data.city}, ${data.country_name}`);
                }
            } catch (err) {
                console.error("Failed to fetch location automatically", err);
            } finally {
                setFetchingLocation(false);
            }
        };
        fetchLocation();
    }, []);

    const saveDetails = async () => {
        setSaving(true);
        try {
            const { error } = await supabase.auth.updateUser({
                data: {
                    ...(profession.trim() && { headline: profession.trim() }),
                    location
                }
            });
            if (error) throw error;
        } catch (e) {
            console.error("Failed to save profile details", e);
            toast.error('Your details were not saved. You can add them later in Settings.');
        } finally {
            setSaving(false);
        }
    };

    const handleSkip = async () => {
        await saveDetails();
        navigate('/dashboard');
    };

    return (
        <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="relative w-full max-w-2xl bg-white border border-zinc-200 rounded-2xl shadow-2xl overflow-hidden"
        >
            {/* Top decorative line */}
            <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-orizons-teal to-transparent opacity-80" />
            
            <div className="p-10 text-center relative z-10">
                
                {/* Header Icon */}
                <div className="mx-auto w-20 h-20 bg-zinc-50 rounded-2xl border border-zinc-200 flex items-center justify-center mb-6 shadow-md relative group">
                    <Monitor className="w-10 h-10 text-orizons-teal" />
                    <div className="absolute inset-0 border border-zinc-200/50 rounded-2xl animate-pulse-glow" />
                </div>

                {/* Welcome Text */}
                <h2 className="text-3xl font-bold text-zinc-900 mb-3 tracking-tight">
                    Your Workspace is Ready{userName ? `, ${userName}` : ''}!
                </h2>
                
                <p className="text-zinc-600 text-sm mb-6 max-w-lg mx-auto leading-relaxed">
                    Add your role and location to your profile. We filled in the location from your internet address, so change it if it is wrong.
                </p>

                {/* Details Form */}
                <div className="max-w-md mx-auto mb-8 space-y-4 text-left">
                    <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-zinc-700 uppercase tracking-widest flex items-center gap-1.5">
                            <Briefcase className="w-3.5 h-3.5" />
                            Profession / Role
                        </label>
                        <Input 
                            placeholder="e.g. Senior DevOps Engineer"
                            value={profession}
                            onChange={(e) => setProfession(e.target.value)}
                            className="bg-zinc-50 border-zinc-200 text-zinc-900 h-11"
                        />
                    </div>

                    <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-zinc-700 uppercase tracking-widest flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5" />
                            Location
                        </label>
                        <div className="relative">
                            <Input 
                                placeholder="City, Country"
                                value={location}
                                onChange={(e) => setLocation(e.target.value)}
                                className="bg-zinc-50 border-zinc-200 text-zinc-900 h-11"
                                disabled={fetchingLocation}
                            />
                            {fetchingLocation && (
                                <Loader2 className="w-4 h-4 text-orizons-teal animate-spin absolute right-3 top-3.5" />
                            )}
                        </div>
                    </div>
                </div>

                {/* Actions */}
                <div className="space-y-4">
                    <Button
                        onClick={handleSkip}
                        disabled={saving}
                        className="w-full max-w-md h-14 gap-2 bg-orizons-teal hover:bg-orizons-teal/90 text-white font-semibold text-lg rounded-xl"
                    >
                        {saving ? 'Saving...' : 'Save & Continue'}
                        {!saving && <ArrowRight className="w-4 h-4" />}
                    </Button>
                </div>
            </div>

            {/* Background Grid */}
            <div className="absolute inset-0 bg-[url('/grid.svg')] opacity-10 pointer-events-none" />
        </motion.div>
    );
};
