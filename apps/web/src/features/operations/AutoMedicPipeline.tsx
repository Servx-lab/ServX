import React, { useState, useEffect } from 'react';
import { 
  AlertTriangle, 
  CheckCircle2, 
  Terminal, 
  FolderGit2, 
  Stethoscope,
  Database,
  Code2,
  RefreshCw
} from 'lucide-react';
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useNavigate } from 'react-router-dom';
import apiClient from '@/lib/apiClient';
import { useLatestIncident } from './hooks';

const Panel = ({ icon: Icon, title, children }: { icon: React.ElementType; title: string; children: React.ReactNode }) => (
    <div className="col-span-1 min-w-0 rounded-xl border border-gray-200 bg-white shadow-sm flex flex-col overflow-hidden">
        <div className="p-4 border-b border-gray-200 bg-gray-50 flex items-center gap-2">
            <Icon className="w-4 h-4 text-gray-500" />
            <span className="text-sm font-semibold tracking-wide text-black">{title}</span>
        </div>
        <ScrollArea className="flex-1 p-4">{children}</ScrollArea>
    </div>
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
            <div className="flex-1 flex items-center justify-center bg-white h-full">
                <div className="flex flex-col items-center gap-4">
                    <RefreshCw className="w-10 h-10 text-[#6C63FF] animate-spin" strokeWidth={1.5} />
                    <span className="text-xs font-mono tracking-widest text-gray-400 uppercase">Loading incidents...</span>
                </div>
            </div>
        );
    }

    if (!isConnected) {
        return (
            <div className="flex-1 flex items-center justify-center p-6 bg-white h-full">
                <div className="max-w-md w-full rounded-2xl border border-gray-200 bg-white p-8 shadow-sm text-center space-y-6 flex flex-col items-center animate-in zoom-in-95 duration-700">
                    <div className="w-16 h-16 rounded-full bg-purple-50 flex items-center justify-center mb-2 border border-purple-100">
                       <AlertTriangle className="w-8 h-8 text-[#6C63FF]" strokeWidth={1.5} />
                    </div>
                    <div className="space-y-2">
                        <h2 className="text-xl font-bold tracking-tight text-black">Deployment Servers Disconnected</h2>
                        <p className="text-sm text-gray-500 leading-relaxed">
                            ServX cannot diagnose pipelines without infrastructure access. Please connect a hosting provider to enable Auto-Medic.
                        </p>
                    </div>
                    <Button 
                        onClick={() => navigate('/settings')}
                        className="w-full bg-[#00C2CB] hover:bg-[#00A5AD] text-white font-semibold h-11 shadow-sm transition-all"
                    >
                        Go to Connection Vault
                    </Button>
                </div>
            </div>
        );
    }

    if (!incident) {
        const Icon = isError ? AlertTriangle : CheckCircle2;
        return (
            <div className="flex-1 flex items-center justify-center flex-col gap-4 py-32 text-gray-500">
                <Icon className="w-12 h-12 text-gray-300" />
                <p className="text-sm">{isError ? 'Could not load incidents.' : 'No incidents recorded.'}</p>
            </div>
        );
    }

    return (
        <div className="flex-1 flex flex-col h-full overflow-hidden bg-white text-black font-sans p-6">
            <div className="mb-6 flex flex-wrap items-center gap-3 text-xs">
                <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-lg px-3 py-2 shadow-sm font-mono text-black font-medium">
                    <FolderGit2 className="w-4 h-4" /> {incident.method} {incident.path}
                </div>
                <span className="text-gray-500">{new Date(incident.timestamp).toLocaleString()}</span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 h-full max-h-[800px] pb-6">
                <Panel icon={Terminal} title="Error">
                    <div className={`font-mono text-xs leading-relaxed text-red-600 space-y-2 ${wrap}`}>
                        <p className="font-bold">{incident.error_code} - {incident.error_message}</p>
                        {incident.error_stack && <p>{incident.error_stack}</p>}
                    </div>
                </Panel>

                <Panel icon={Stethoscope} title="Diagnosis">
                    <p className="text-xs font-mono text-[#6C63FF] uppercase mb-3">Severity: {incident.severity}</p>
                    <p className={`text-sm text-gray-800 leading-relaxed ${wrap}`}>{incident.diagnosis}</p>
                </Panel>

                <Panel icon={Database} title="Context">
                    <pre className={`text-xs font-mono text-gray-700 leading-relaxed ${wrap}`}>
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

                <Panel icon={Code2} title="Suggested fix">
                    <p className={`text-sm text-gray-800 leading-relaxed ${wrap}`}>{incident.suggested_fix}</p>
                </Panel>
            </div>
        </div>
    );
};
