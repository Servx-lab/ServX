import { useState } from 'react';
import { PageLayout } from '@/components/layout/PageLayout';
import { AccessPreview } from './AccessPreview';
import { HelpCenter } from './HelpCenter';
import { RemoteTasks } from './RemoteTasks';
import { RepositoryControl, type Teammate } from './RepositoryControl';

const Operations = () => {
    const [previewing, setPreviewing] = useState<Teammate | null>(null);

    return (
        <PageLayout
            title="Global Operations"
            subtitle="Maintenance mode and remote tasks for your connected repositories."
            fullWidth={true}
        >
            <div className="grid animate-sheet-in gap-5 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
                {/* Main area */}
                <div className="flex min-w-0 flex-col gap-5">
                    <RepositoryControl previewing={previewing} onStopPreview={() => setPreviewing(null)} />
                    <HelpCenter />
                    <RemoteTasks />
                </div>

                {/* Right column: access preview */}
                <aside className="min-w-0">
                    <AccessPreview previewing={previewing} onPreview={setPreviewing} />
                </aside>
            </div>
        </PageLayout>
    );
};

export default Operations;
