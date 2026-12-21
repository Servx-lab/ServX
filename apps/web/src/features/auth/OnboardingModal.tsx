import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Briefcase, MapPin, Loader2 } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthSheet } from './AuthSheet';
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
        <AuthSheet
            width="max-w-xl"
            title={`Your Workspace is Ready${userName ? `, ${userName}` : ''}!`}
            subtitle="Add your role and location to your profile. We filled in the location from your internet address, so change it if it is wrong."
        >
            <div className="space-y-5 p-5 md:p-6">
                <div className="grid gap-1.5">
                    <Label htmlFor="onboarding-role" className="flex items-center gap-1.5">
                        <Briefcase className="h-3.5 w-3.5 text-muted-foreground" />
                        Profession / Role
                    </Label>
                    <Input
                        id="onboarding-role"
                        placeholder="e.g. Senior DevOps Engineer"
                        value={profession}
                        onChange={(e) => setProfession(e.target.value)}
                    />
                </div>

                <div className="grid gap-1.5">
                    <Label htmlFor="onboarding-location" className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                        Location
                    </Label>
                    <div className="relative">
                        <Input
                            id="onboarding-location"
                            placeholder="City, Country"
                            value={location}
                            onChange={(e) => setLocation(e.target.value)}
                            disabled={fetchingLocation}
                            className={fetchingLocation ? 'pr-10' : undefined}
                        />
                        {fetchingLocation && (
                            <Loader2 className="absolute right-3 top-3 h-4 w-4 animate-spin text-muted-foreground" />
                        )}
                    </div>
                </div>

                <Button onClick={handleSkip} disabled={saving} size="lg" className="w-full">
                    {saving ? 'Saving...' : 'Save & Continue'}
                    {!saving && <ArrowRight />}
                </Button>
            </div>
        </AuthSheet>
    );
};
