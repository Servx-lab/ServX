import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Terminal,
  Stethoscope,
  Database,
  Code2,
  RefreshCw
} from 'lucide-react';
import { Button } from "@/components/ui/button";
import { Caps, EmptySheet, Panel, Status, toneFor } from "@/components/drawing";
import { useNavigate } from 'react-router-dom';
import apiClient from '@/lib/apiClient';
import { useLatestIncident } from './hooks';

const PanelTitle = ({ icon: Icon, children }: { icon: React.ElementType; children: React.ReactNode }) => (
    <span className="flex items-center gap-2">
        <Icon className="h-4 w-4 text-muted-foreground" />
        {children}
    </span>
);

const wrap = 'whitespace-pre-wrap break-words [overflow-wrap:anywhere]';

export const AutoMedicPipeline = ({ deploymentId }: { deploymentId?: string | null }) => {
    const navigate = useNavigate();
    const { data: incidentData, isLoading: isIncidentLoading, isError } = useLatestIncident(deploymentId);
    const incident = incidentData?.incident;

    const [connections, setConnections] = useState({ vercel: false, render: false });
    const [isInfraLoading, setIsInfraLoading] = useState(true);

    useEffect(() => {
        const fetchConnections = async () => {
            try {
                setIsInfraLoading(true);
                const { data } = await apiClient.get('/connections');
                const hasVercel = data.some((c: any) => c.provider.toLowerCase() === 'vercel');
                const hasRender = data.some((c: any) => c.provider.toLowerCase() === 'render');
                setConnections({ vercel: hasVercel, render: hasRender });
            } catch (err) {
                console.error('Failed to fetch connections for Auto-Medic:', err);
            } finally {
                setIsInfraLoading(false);
            }
        };
        fetchConnections();
    }, []);

    const isConnected = connections.vercel || connections.render;

    if (isInfraLoading || isIncidentLoading) {
        return (
            <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted-foreground" role="status">
                <RefreshCw className="h-4 w-4 animate-spin" />
                Loading incidents...
            </div>
        );
    }

    if (!isConnected) {
        return (
            <EmptySheet
                icon={AlertTriangle}
                title="Deployment Servers Disconnected"
                className="mx-auto w-full max-w-xl"
                action={<Button onClick={() => navigate('/settings')}>Go to Connection Vault</Button>}
            >
                ServX cannot diagnose pipelines without infrastructure access. Please connect a hosting provider to enable Auto-Medic.
            </EmptySheet>
        );
    }

    if (!incident) {
        return (
            <EmptySheet
                icon={isError ? AlertTriangle : CheckCircle2}
                title={isError ? 'Could not load incidents.' : 'No incidents'}
                className="mx-auto w-full max-w-xl"
            >
                {isError ? 'Reload the page to try again.' : 'When a deployment or service fails, its error, cause and suggested fix appear here.'}
            </EmptySheet>
        );
    }

    return (
        <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <span className="rounded-sm border bg-secondary px-2 py-1 font-mono text-[12px]">
                    {incident.method} {incident.path}
                </span>
                <time className="font-mono text-[12px] text-muted-foreground" dateTime={incident.timestamp}>
                    {new Date(incident.timestamp).toLocaleString()}
                </time>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
                <Panel title={<PanelTitle icon={Terminal}>Error</PanelTitle>} bodyClassName="max-h-96 overflow-auto">
                    <div className="flex flex-col gap-3">
                        <p className={`rounded-sm border border-redline/50 bg-redline/10 p-3 font-mono text-[12px] font-semibold text-redline ${wrap}`}>
                            {incident.error_code} - {incident.error_message}
                        </p>
                        {incident.error_stack && (
                            <p className={`rounded-sm border bg-secondary p-3 font-mono text-[12px] leading-relaxed ${wrap}`}>{incident.error_stack}</p>
                        )}
                    </div>
                </Panel>

                <Panel title={<PanelTitle icon={Stethoscope}>Diagnosis</PanelTitle>} bodyClassName="max-h-96 overflow-auto">
                    <div className="mb-3 flex items-center gap-2">
                        <Caps>Severity</Caps>
                        <Status tone={toneFor(incident.severity)}>{incident.severity}</Status>
                    </div>
                    <p className={`text-sm leading-relaxed ${wrap}`}>{incident.diagnosis}</p>
                </Panel>

                <Panel title={<PanelTitle icon={Database}>Context</PanelTitle>} bodyClassName="max-h-96 overflow-auto">
                    <pre className={`rounded-sm border bg-secondary p-3 font-mono text-[12px] leading-relaxed ${wrap}`}>
                        {JSON.stringify(
                            {
                                incident_id: incident.id,
                                request: { path: incident.path, method: incident.method },
                                status: incident.error_code,
                            },
                            null,
                            2
                        )}
                    </pre>
                </Panel>

                <Panel title={<PanelTitle icon={Code2}>Suggested fix</PanelTitle>} bodyClassName="max-h-96 overflow-auto">
                    <p className={`text-sm leading-relaxed ${wrap}`}>{incident.suggested_fix}</p>
                </Panel>
            </div>
        </div>
    );
};
