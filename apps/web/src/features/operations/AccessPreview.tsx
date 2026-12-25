import { ShieldX } from 'lucide-react';
import { EmptySheet, Panel } from '@/components/drawing';
import { ProfilePhoto } from '@/components/ProfilePhoto';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cn, personName } from '@/lib/utils';
import { useAdminList, useMyAdminRole } from '../admin/hooks';
import type { Teammate } from './RepositoryControl';

interface AccessPreviewProps {
    previewing: Teammate | null;
    onPreview: (teammate: Teammate | null) => void;
}

export const AccessPreview = ({ previewing, onPreview }: AccessPreviewProps) => {
    const { data = [], isLoading } = useAdminList();
    const { data: me } = useMyAdminRole();
    // Owners have their own switches, not each other's
    const teammates = data.filter((u) => u.role !== 'owner');

    // Only an owner shares switches; a teammate would find a list with nothing to preview
    if (me && me.role !== 'owner') return null;

    return (
        <Panel
            title="Access Preview"
            description="See which of your maintenance switches a teammate can flip"
            actions={<Badge variant="outline">Owner only</Badge>}
            bodyClassName="p-0"
        >
            {isLoading ? (
                <div className="flex flex-col gap-3 p-4">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-4 w-1/2" />
                    <p className="text-[13px] text-muted-foreground">Fetching active team list...</p>
                </div>
            ) : teammates.length === 0 ? (
                <div className="p-4">
                    <EmptySheet icon={ShieldX} title="No Teammates">
                        Invite teammates under Administration first.
                    </EmptySheet>
                </div>
            ) : (
                <ul>
                    {teammates.map((u) => {
                        const name = personName(u.email, u.name);
                        const active = previewing?.id === u.id;
                        return (
                            <li
                                key={u.id}
                                className={cn('flex items-center justify-between gap-3 border-b px-4 py-2.5 last:border-b-0', active && 'bg-accent')}
                            >
                                <div className="flex min-w-0 items-center gap-3">
                                    <ProfilePhoto src={u.avatarUrl} alt="" label={name} className="h-8 w-8" />
                                    <div className="min-w-0">
                                        <p className="truncate text-sm font-medium">{name}</p>
                                        <div className="flex items-center gap-2">
                                            <span className="truncate font-mono text-[11px] text-muted-foreground">{u.email}</span>
                                            <Badge variant="secondary">{u.role.charAt(0).toUpperCase() + u.role.slice(1)}</Badge>
                                        </div>
                                    </div>
                                </div>
                                <Button
                                    size="sm"
                                    variant={active ? 'default' : 'outline'}
                                    onClick={() => onPreview(active ? null : { id: u.id, email: u.email, name })}
                                    className="shrink-0"
                                >
                                    {active ? 'Stop' : 'Preview'}
                                </Button>
                            </li>
                        );
                    })}
                </ul>
            )}
        </Panel>
    );
};
