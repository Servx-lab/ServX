import React, { useEffect, useState } from 'react';
import { getDeviceUUID } from '@/lib/deviceUtils';
import apiClient, { buildEventStreamUrl } from '@/lib/apiClient';
import { useAuth } from './hooks';
import { ShieldAlert, Check, X, Smartphone, Laptop } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Status } from '@/components/drawing';
import { KeyRows } from './AuthSheet';
import { toast } from 'sonner';

interface PendingRequest {
  device_fingerprint: string;
  device_name: string;
  last_ip: string;
  location?: string;
  isp?: string;
}

// A request older than this is shown in Settings only
const RECENT_REQUEST_MS = 10 * 60 * 1000;

const ApprovalDrawer = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const [isMainDevice, setIsMainDevice] = useState(false);
  const [pendingRequests, setPendingRequests] = useState<PendingRequest[]>([]);

  useEffect(() => {
    if (!userId) {
      setIsMainDevice(false);
      setPendingRequests([]);
      return;
    }

    const checkMainDeviceStatus = async () => {
      try {
        const fingerprint = await getDeviceUUID();
        const { data: devices } = await apiClient.get('/devices');
        if (devices[0]?.approval_paused) return;
        if (!devices.some((d: any) => d.device_fingerprint === fingerprint && d.is_main_device)) return;

        // Requests sent while this page was closed or reloading never reach the stream below
        setPendingRequests(devices.filter((d: any) =>
          d.status === 'PENDING' && Date.now() - new Date(d.last_login).getTime() < RECENT_REQUEST_MS
        ));
        setIsMainDevice(true);
      } catch (err: any) {
        // An unapproved device is refused here, and its own screen explains why
        if (err.response?.status !== 403) console.error('Failed to check main device status', err);
      }
    };
    checkMainDeviceStatus();
  }, [userId]);

  useEffect(() => {
    if (!isMainDevice) return;

    let sse: EventSource | null = null;
    let closed = false;

    const connectSSE = async () => {
      const url = await buildEventStreamUrl('/devices/listen-requests');
      if (!url || closed) return;
      sse = new EventSource(url);

      sse.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.event === 'login_request') {
            setPendingRequests((prev) => {
              // Prevent duplicates
              if (prev.find(r => r.device_fingerprint === data.device_fingerprint)) return prev;
              return [...prev, data];
            });
            // Play a subtle notification sound or vibrate if on mobile
            if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
          } else if (data.event === 'device_resolved') {
             // If another tab/device resolved it, remove it from queue
             setPendingRequests((prev) => prev.filter(r => r.device_fingerprint !== data.device_fingerprint));
          }
        } catch (err) {
          // heartbeat
        }
      };

      sse.onerror = () => {
        sse?.close();
        if (!closed) setTimeout(connectSSE, 5000);
      };
    };

    connectSSE();

    return () => {
      closed = true;
      sse?.close();
    };
  }, [isMainDevice]);

  const handleAction = async (fingerprint: string, status: 'APPROVED' | 'DENIED') => {
    try {
      await apiClient.post('/devices/approve', {
        device_fingerprint: fingerprint,
        status
      });
      toast.success(status === 'APPROVED' ? 'Device Approved' : 'Device Denied');
      setPendingRequests(prev => prev.filter(r => r.device_fingerprint !== fingerprint));
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to process request');
    }
  };

  if (pendingRequests.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-3 p-3 md:p-6">
      {pendingRequests.map((req) => {
        const isMobile = req.device_name?.toLowerCase().includes('iphone') || req.device_name?.toLowerCase().includes('android') || req.device_name?.toLowerCase().includes('mobile');
        const DeviceIcon = isMobile ? Smartphone : Laptop;
        const name = req.device_name || 'Unrecognized Terminal';

        return (
          <div
            key={req.device_fingerprint}
            role="group"
            aria-label={`Login request from ${name}`}
            className="pointer-events-auto w-full max-w-md animate-sheet-in"
          >
            <div className="border-[1.5px] border-foreground bg-card shadow-float">
              {/* Title strip, closed by a double rule */}
              <div className="relative flex items-start gap-3 border-b border-line-strong px-4 pb-3 pt-4">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border border-redline/50 bg-background text-redline">
                  <ShieldAlert className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-lg font-bold leading-tight tracking-[-0.01em] [font-stretch:108%]">Login Attempt Blocked</h3>
                  <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">Needs your approval</p>
                </div>
                <Status tone="hold">Pending</Status>
                <span aria-hidden className="pointer-events-none absolute inset-x-0 -bottom-[4px] h-px bg-border" />
              </div>

              <div className="mt-[4px] space-y-4 p-4">
                <div className="flex items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-sm border bg-background text-muted-foreground">
                    <DeviceIcon className="h-5 w-5" />
                  </span>
                  <p className="min-w-0 truncate text-sm font-semibold">{name}</p>
                </div>

                <KeyRows
                  rows={[
                    { k: 'Address', v: req.last_ip },
                    { k: 'Device ID', v: req.device_fingerprint.substring(0, 6) },
                    ...(req.location ? [{ k: 'Location', v: req.location, plain: true }] : []),
                    ...(req.isp ? [{ k: 'Network', v: req.isp, plain: true }] : []),
                  ]}
                />

                <div className="grid grid-cols-2 gap-2">
                  <Button onClick={() => handleAction(req.device_fingerprint, 'DENIED')} variant="destructive" size="lg">
                    <X />
                    Deny
                  </Button>
                  <Button onClick={() => handleAction(req.device_fingerprint, 'APPROVED')} size="lg">
                    <Check />
                    Approve
                  </Button>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default ApprovalDrawer;
