import React, { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { getDeviceUUID } from "@/lib/deviceUtils";
import { buildEventStreamUrl } from "@/lib/apiClient";
import { claimMainDevice } from "./api";
import { useAuth } from "./hooks";
import { ShieldAlert, KeyRound, Loader2, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Status } from "@/components/drawing";
import { toast } from "sonner";
import { AuthSheet, KeyRows } from "./AuthSheet";

const DevicePendingTakeover = ({ denied = false }: { denied?: boolean }) => {
  const { user } = useAuth();
  const [isRecovering, setIsRecovering] = useState(false);
  const [deviceUUID, setDeviceUUID] = useState<string>("");
  const [isConnecting, setIsConnecting] = useState<boolean>(true);

  useEffect(() => {
    const fetchUUID = async () => {
      const id = await getDeviceUUID();
      setDeviceUUID(id);
    };
    fetchUUID();
  }, []);

  // ─── Real-Time SSE Listener for this specific Device Fingerprint ───
  useEffect(() => {
    if (!deviceUUID) return;

    let sse: EventSource | null = null;
    let closed = false;

    const connectApprovalSSE = async () => {
      const url = await buildEventStreamUrl(`/devices/listen-approval/${deviceUUID}`);
      if (!url || closed) return;

      sse = new EventSource(url);

      sse.onopen = () => {
        setIsConnecting(false);
      };

      sse.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.event === "device_resolved") {
            if (data.status === "APPROVED") {
              toast.success("🎉 Device authorized successfully! Completing login...");
              setTimeout(() => {
                // Instantly reload and re-evaluate session, which will now pass APPROVED check
                window.location.reload();
              }, 1500);
            } else if (data.status === "DENIED") {
              toast.error("❌ Access denied. This device has been rejected.");
              setTimeout(handleLogout, 2000);
            }
          }
        } catch (err) {
          // Heartbeats
        }
      };

      sse.onerror = () => {
        sse?.close();
        if (!closed) setTimeout(connectApprovalSSE, 5000);
      };
    };

    connectApprovalSSE();

    return () => {
      closed = true;
      sse?.close();
    };
  }, [deviceUUID]);

  const handleLostMainDevice = async () => {
    setIsRecovering(true);
    try {
      if ((await claimMainDevice(deviceUUID, user!.email!)) === "email_sent") {
        toast.info("Check your email. Open the link in this browser, then press this button again.", { duration: 15000 });
        return;
      }
      toast.success("This is now your main device.");
      setTimeout(() => window.location.reload(), 1000);
    } catch (err: any) {
      toast.error(err.response?.data?.message || err.message || "Could not change your main device. Try again.");
    } finally {
      setIsRecovering(false);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    window.location.href = "/auth";
  };

  return (
    <AuthSheet
      icon={<ShieldAlert className="h-4 w-4" />}
      alert={denied}
      title={denied ? "This Device Was Denied" : "Unrecognized Device Signature"}
      subtitle={
        denied
          ? "Your main device refused this one. It can still approve it later."
          : "This browser is not approved for your account yet. Your main device has to approve it first."
      }
    >
      <div className="space-y-5 p-5 md:p-6">
        <div role="status" className="flex items-start gap-3">
          <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-muted-foreground" />
          <div>
            <p className="text-sm font-semibold">
              {isConnecting ? "Establishing link..." : "Awaiting Authorization..."}
            </p>
            <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">
              Approve this device inside your registered Main Device governance portal.
            </p>
          </div>
        </div>

        {/* Random id kept in this browser's storage */}
        <KeyRows
          rows={[
            { k: "Browser ID", v: <span className="select-all">DEVICE-{deviceUUID.toUpperCase()}</span> },
            { k: "Status", v: <Status tone={denied ? "redline" : "hold"}>{denied ? "Denied" : "Pending"}</Status>, plain: true },
          ]}
        />

        <div className="flex flex-col gap-2">
          <Button
            onClick={handleLostMainDevice}
            disabled={isRecovering || !deviceUUID}
            variant="outline"
            className="h-auto min-h-10 w-full whitespace-normal py-2"
          >
            {isRecovering ? <Loader2 className="animate-spin" /> : <KeyRound />}
            Lost your main device? Use this one instead
          </Button>

          <Button onClick={handleLogout} variant="ghost" className="w-full">
            <LogOut />
            Cancel Login
          </Button>
        </div>
      </div>
    </AuthSheet>
  );
};

export default DevicePendingTakeover;
