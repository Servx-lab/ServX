import React from 'react';
import { useParams } from 'react-router-dom';
import HostingSidebar from './HostingSidebar';
import HostingAccountsList from './HostingAccountsList';
import HostingIntegrationCard from './HostingIntegrationCard';
import { PageLayout } from '@/components/layout/PageLayout';
import { PROVIDER_CONFIGS } from './constants/providerConfigs';

const HostingRender = () => {
    const { providerId, connectionId } = useParams();

    const provider = Object.keys(PROVIDER_CONFIGS).find((name) => PROVIDER_CONFIGS[name].key === providerId?.toLowerCase()) ?? 'Render';

    return (
        <PageLayout 
            title="Hosting & Servers" 
            subtitle="See the services, deployments and logs of your cloud hosting accounts."
            fullWidth={true}
        >
            <div className="grid w-full animate-sheet-in gap-5 lg:grid-cols-[minmax(0,1fr)_16rem] lg:items-start">
                <div className="min-w-0">
                    <HostingIntegrationCard 
                        key={connectionId || provider} 
                        provider={provider} 
                        connectionId={connectionId} 
                    />
                </div>
                
                <aside className="flex min-w-0 flex-col gap-5">
                    <HostingAccountsList activeConnectionId={connectionId} />
                    <HostingSidebar />
                </aside>
            </div>
        </PageLayout>
    );
};

export default HostingRender;
