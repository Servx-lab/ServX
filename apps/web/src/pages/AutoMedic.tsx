import React, { useState, useEffect } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Stethoscope, Settings, RefreshCw } from 'lucide-react';
import { Badge } from "@/components/ui/badge";
import { Button } from '@/components/ui/button';
import { EmptySheet, Status, toneFor } from '@/components/drawing';
import { AutoMedicPipeline } from '@/features/operations/AutoMedicPipeline';
import { useLatestIncident } from '@/features/operations/hooks';
import apiClient from '@/lib/apiClient';
import { PageLayout } from '@/components/layout/PageLayout';

const AutoMedic = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const deploymentId = searchParams.get('deploymentId');
  const { data: latest, isPending: loadingIncident } = useLatestIncident(deploymentId);
  const incident = latest?.incident;

  const [hasDeployments, setHasDeployments] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    const checkConnections = async () => {
      try {
        setChecking(true);
        const { data } = await apiClient.get('/connections');
        const active = data.some((c: any) =>
          c.provider && (c.provider.toLowerCase() === 'vercel' || c.provider.toLowerCase() === 'render')
        );
        setHasDeployments(active);
      } catch (err) {
        console.error('Failed to verify connections', err);
        setHasDeployments(false);
      } finally {
        setChecking(false);
      }
    };
    checkConnections();
  }, []);

  if (checking) {
    return (
      <PageLayout title="Auto-Medic Pipeline" fullWidth={true}>
        <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted-foreground" role="status">
          <RefreshCw className="h-4 w-4 animate-spin" />
          Verifying deployment status...
        </div>
      </PageLayout>
    );
  }

  if (hasDeployments === false) {
    return (
      <PageLayout title="Auto-Medic Pipeline">
        <EmptySheet
          icon={Stethoscope}
          title="No Active Deployments Connected"
          className="mx-auto w-full max-w-xl"
          action={
            <>
              <Button onClick={() => navigate('/settings')}>
                <Settings className="h-4 w-4" />
                Configure Connections
              </Button>
              <Button variant="outline" onClick={() => navigate('/dashboard')}>
                Back to Dashboard
              </Button>
            </>
          }
        >
          The Auto-Medic Pipeline requires at least one active hosting provider deployment (Vercel or Render) to monitor infrastructure health and diagnose live server issues.
        </EmptySheet>
      </PageLayout>
    );
  }

  const getDisplayId = (id: string): string => {
    // If it's a full incident id like DEP-<uuid>-<deploymentId>, extract the deploymentId part
    const match = id.match(/^(?:DEP-)?[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}-(.+)$/);
    if (match) return match[1];
    return id;
  };

  return (
    <PageLayout
      title="Auto-Medic Pipeline"
      subtitle={
        incident ? (
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1" title={incident.id}>
            <span>ID: <span className="font-mono text-[12px]">{getDisplayId(incident.id)}</span></span>
            <Status tone={toneFor(incident.severity)}>{incident.severity}</Status>
          </span>
        ) : loadingIncident ? 'Loading incidents...' : 'No incidents recorded'
      }
      fullWidth={true}
      headerContent={incident && <Badge variant="redline">Latest Incident</Badge>}
    >
      <div className="w-full animate-sheet-in">
        <AutoMedicPipeline deploymentId={deploymentId} />
      </div>
    </PageLayout>
  );
};

export default AutoMedic;
