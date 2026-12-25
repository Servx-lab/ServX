import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { EmptySheet } from '@/components/drawing';
import { PageLayout } from '@/components/layout/PageLayout';
import { cn } from '@/lib/utils';
import { IncidentDetail } from '@/features/automedic/IncidentDetail';
import { IncidentList } from '@/features/automedic/IncidentList';
import { WatchPanel } from '@/features/automedic/WatchPanel';
import { useIncidentActions, useIncidents, useWatchStatus } from '@/features/automedic/hooks';
import { findIncident, firstToShow } from '@/features/automedic/incidents';

const AutoMedic = () => {
  const [params, setParams] = useSearchParams();
  const { data: incidents, isPending, refetch } = useIncidents();
  const { data: status } = useWatchStatus();
  const { check } = useIncidentActions();

  const selected = incidents && (findIncident(incidents, params.get('deploymentId')) ?? firstToShow(incidents));

  return (
    <PageLayout
      title="Auto-Medic Pipeline"
      subtitle="Finds failed deployments and pipelines, reads their log, and names the cause."
      fullWidth
      headerContent={
        <Button size="sm" variant="outline" disabled={check.isPending} onClick={() => check.mutate(undefined, { onError: () => toast.error('The check did not work. Try again.') })}>
          <RefreshCw className={cn(check.isPending && 'animate-spin')} /> Check now
        </Button>
      }
    >
      <div className="flex w-full animate-sheet-in flex-col gap-5">
        {isPending ? (
          <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted-foreground" role="status">
            <RefreshCw className="h-4 w-4 animate-spin" /> Loading incidents…
          </div>
        ) : !incidents ? (
          <EmptySheet icon={AlertTriangle} title="Could not load incidents" action={<Button onClick={() => void refetch()}>Try again</Button>} />
        ) : selected ? (
          <div className="grid items-start gap-5 lg:grid-cols-[20rem_minmax(0,1fr)]">
            <IncidentList incidents={incidents} selected={selected.id} onSelect={(id) => setParams({ deploymentId: id }, { replace: true })} />
            <IncidentDetail key={selected.id} incident={selected} />
          </div>
        ) : (
          <EmptySheet icon={CheckCircle2} title="No failures">
            The next deployment or pipeline that fails appears here within a minute, with its cause.
          </EmptySheet>
        )}
        {status && <WatchPanel status={status} />}
      </div>
    </PageLayout>
  );
};

export default AutoMedic;
