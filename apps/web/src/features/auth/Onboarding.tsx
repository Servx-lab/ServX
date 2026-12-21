import React from 'react';
import { OnboardingModal } from './OnboardingModal';
import { useAuth } from './hooks';

const Onboarding = () => {
    const { user } = useAuth();
    const userName = user?.displayName?.split(' ')[0] || "Developer";

    return <OnboardingModal userName={userName} />;
};

export default Onboarding;
