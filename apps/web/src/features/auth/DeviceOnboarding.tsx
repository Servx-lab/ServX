import React, { useEffect, useState } from 'react';
import { useAuth } from './hooks';
import { buildEventStreamUrl } from '@/lib/apiClient';
import { setMainDevice } from './api';
import { getDeviceUUID } from '@/lib/deviceUtils';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Status } from '@/components/kit';
import { toast } from 'sonner';
import { AuthSheet, KeyRows } from './AuthSheet';

const PHONE_STEPS = [
    "Scan code with your phone",
    "Log in on your mobile browser",
    "Set mobile as Main Device",
];

const DeviceOnboarding = () => {
    const { user } = useAuth();
    const [qrUrl, setQrUrl] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [deviceUUID, setDeviceUUID] = useState<string>("");

    useEffect(() => {
        const fetchUUID = async () => {
          const id = await getDeviceUUID();
          setDeviceUUID(id);
        };
        fetchUUID();
    }, []);

    useEffect(() => {
        const url = window.location.origin + '/auth';
        setQrUrl(url);
    }, []);

    // SSE Listener to unlock Desktop when Mobile sets itself as Main
    useEffect(() => {
        if (!deviceUUID) return;
        let sse: EventSource | null = null;
        let closed = false;

        const connectApprovalSSE = async () => {
            const url = await buildEventStreamUrl(`/devices/listen-approval/${deviceUUID}`);
            if (!url || closed) return;
            sse = new EventSource(url);

            sse.onmessage = (event) => {
                const data = JSON.parse(event.data);
                if (data.event === "main_device_set") {
                    // This device still needs approving: the reload asks the new main device for it
                    toast.success("Main device set. Approve this device there.");
                    setTimeout(() => window.location.reload(), 1500);
                }
            };
        };

        connectApprovalSSE();
        return () => { closed = true; sse?.close(); };
    }, [deviceUUID]);

    const handleSetAsMain = async () => {
        setIsLoading(true);
        try {
            await setMainDevice(deviceUUID);
            toast.success("Main device set");
            setTimeout(() => window.location.reload(), 1000);
        } catch (err: any) {
            toast.error(err.response?.data?.message || "Failed to setup device");
        } finally {
            setIsLoading(false);
        }
    };

    return (
        <AuthSheet
            width="max-w-3xl"
            icon={<ShieldCheck className="h-4 w-4" />}
            title={`Welcome${user?.displayName ? `, ${user.displayName}` : ''}.`}
            subtitle="Your account requires a Main Device to approve all future logins across your network. We recommend using your Mobile Phone for the most secure experience, but you can also choose to use this desktop."
        >
            <div className="grid md:grid-cols-2">
                {/* This device */}
                <section className="min-w-0 space-y-4 border-b p-5 md:border-b-0 md:border-r md:p-6">
                    <h2 className="font-display text-lg font-bold leading-tight tracking-tight">Use this device</h2>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                        This browser will approve every new device that signs in to your account.
                    </p>
                    <Button
                        onClick={handleSetAsMain}
                        disabled={isLoading || !deviceUUID}
                        size="lg"
                        className="w-full"
                    >
                        {isLoading ? "Setting up..." : "Make this the main device"}
                        {!isLoading && <ArrowRight />}
                    </Button>
                    <KeyRows
                        rows={[
                            { k: "Account", v: user?.email ?? "–" },
                            { k: "This device", v: deviceUUID || "–" },
                        ]}
                    />
                </section>

                {/* Phone */}
                <section className="min-w-0 space-y-4 p-5 md:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-display text-lg font-bold leading-tight tracking-tight">Use your phone's browser</h2>
                        <Status tone="approved">Recommended</Status>
                    </div>
                    <div className="grid h-[200px] w-[200px] place-items-center overflow-hidden rounded-2xl border bg-white">
                        {qrUrl && (
                            <img
                                src={`https://api.qrserver.com/v1/create-qr-code/?size=180x180&qzone=2&data=${encodeURIComponent(qrUrl)}`}
                                alt="Login QR Code"
                                className="h-[180px] w-[180px]"
                            />
                        )}
                    </div>
                    <ol className="space-y-3 text-sm">
                        {PHONE_STEPS.map((t, i) => (
                            <li key={t} className="flex items-center gap-3">
                                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand/15 text-brand text-[13px] font-semibold">{i + 1}</span>
                                <span>{t}</span>
                            </li>
                        ))}
                    </ol>
                </section>
            </div>
        </AuthSheet>
    );
};

export default DeviceOnboarding;
