import React, { useState, useEffect } from 'react';
import {
  User,
  Loader2,
  ShieldAlert,
  Smartphone,
  Laptop,
  ExternalLink,
  Trash2,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageLayout } from '@/components/layout/PageLayout';
import { EmptySheet, Panel, Status } from '@/components/drawing';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import apiClient from '@/lib/apiClient';
import { supabase } from '@/lib/supabase';
import { getDeviceUUID } from '@/lib/deviceUtils';
import { useAuth } from '@/features/auth/hooks';
import { claimMainDevice } from '@/features/auth/api';
import { approveDeviceApi, revokeDeviceApi } from '@/features/admin/api';
import { AlertSettings } from '@/features/alerts/AlertSettings';
import { connectHostingProvider, getConnections } from '@/features/hosting/api';

// Provider logos keep their brand colours; the monochrome ones follow the ink so they show on both sheets.
const VercelLogo = () => (
  <svg viewBox="0 0 1155 1000" fill="none" aria-hidden className="h-4 w-4 text-foreground">
    <path d="M577.344 0L1154.69 1000H0L577.344 0Z" fill="currentColor" />
  </svg>
);

const DigitalOceanLogo = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden className="h-5 w-5 text-[#0080FF]">
    <path d="M12 12H16V16H12V12Z" fill="currentColor"/>
    <path fillRule="evenodd" clipRule="evenodd" d="M4 4H10V10H4V4ZM14 4H20V10H14V4ZM4 14H10V20H4V14Z" fill="currentColor"/>
  </svg>
);

const RenderLogo = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden className="h-5 w-5 text-foreground">
     <path d="M19.3333 13.3333H4.66667V20H19.3333V13.3333Z" fill="currentColor" fillOpacity="0.9"/>
     <path d="M19.3333 4H4.66667V10.6667H19.3333V4Z" fill="currentColor" fillOpacity="0.5"/>
  </svg>
);

const RailwayLogo = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden className="h-5 w-5 text-foreground">
    <rect x="4" y="4" width="16" height="16" rx="2" stroke="currentColor" strokeWidth="2"/>
    <path d="M8 8L16 16M16 8L8 16" stroke="currentColor" strokeWidth="2"/>
  </svg>
);

const FlyLogo = () => (
  <svg viewBox="0 0 24 24" fill="none" aria-hidden className="h-5 w-5 text-purple-600">
     <path d="M12 2L2 7L12 12L22 7L12 2Z" fill="currentColor" fillOpacity="0.5"/>
     <path d="M2 17L12 22L22 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
     <path d="M2 12L12 17L22 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

// dbName is how GET /connections names the provider (HOSTING_PROVIDERS in @servx/config)
const INTEGRATIONS = [
  { key: 'vercel', dbName: 'Vercel', Logo: VercelLogo, description: 'Enter your Personal Access Token to sync deployments and domains.', placeholder: 'vk1_xxxxxxxxxxxxxxxx', tokenUrl: 'https://vercel.com/account/tokens' },
  { key: 'render', dbName: 'Render', Logo: RenderLogo, description: 'Enter your API key to see your web services, deployments and logs.', placeholder: 'rnd_QK9...', tokenUrl: 'https://dashboard.render.com/u/settings#api-keys' },
  { key: 'digitalocean', dbName: 'DigitalOcean', Logo: DigitalOceanLogo, description: 'Enter your Personal Access Token to see your apps and include your droplets in exposure scans.', placeholder: 'dop_v1_...', tokenUrl: 'https://cloud.digitalocean.com/account/api/tokens' },
  { key: 'railway', dbName: 'Railway', Logo: RailwayLogo, description: 'Enter your account token to list your projects.', placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx', tokenUrl: 'https://railway.com/account/tokens' },
  { key: 'fly', dbName: 'Fly.io', Logo: FlyLogo, description: 'Enter your Personal Access Token to see your apps and their status.', placeholder: 'fly_token...', tokenUrl: 'https://fly.io/user/personal_access_tokens' },
];
type Integration = (typeof INTEGRATIONS)[number];

const TABS = ['profile', 'integrations', 'alerts', 'security'];

/** A labelled form field: label above, optional hint under. */
const Field = ({ id, label, hint, className, children }: { id: string; label: string; hint?: React.ReactNode; className?: string; children: React.ReactNode }) => (
  <div className={cn('space-y-1.5', className)}>
    <Label htmlFor={id}>{label}</Label>
    {children}
    {hint && <p className="font-mono text-[11px] text-muted-foreground">{hint}</p>}
  </div>
);

/** An input with a fixed mono prefix such as the profile URL, styled like Input. */
const PrefixInput = ({ id, prefix, ...props }: { prefix: string } & React.ComponentProps<'input'>) => (
  <div className="flex h-10 overflow-hidden rounded-md border border-input bg-card focus-within:border-foreground focus-within:ring-1 focus-within:ring-ring">
    <span className="flex shrink-0 select-none items-center border-r bg-secondary px-3 font-mono text-[12px] text-muted-foreground">{prefix}</span>
    <input id={id} type="text" className="h-full min-w-0 flex-1 bg-transparent px-3 text-sm outline-none placeholder:text-muted-foreground" {...props} />
  </div>
);

const SettingsPage = () => {
  const { user, logout } = useAuth();
  const { toast } = useToast();

  // In the address, so that other pages can link to a tab
  const [params, setParams] = useSearchParams();
  const activeTab = TABS.includes(params.get('tab') ?? '') ? params.get('tab')! : 'profile';

  // New Profile State
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [linkedin, setLinkedin] = useState('');
  const [github, setGithub] = useState('');
  
  // Legacy Security State
  const [devices, setDevices] = useState<any[]>([]);
  const [devicesFailed, setDevicesFailed] = useState(false);
  const [thisDevice, setThisDevice] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  
  const [changingEmail, setChangingEmail] = useState(false);

  // Integrations State
  const [keyCounts, setKeyCounts] = useState<Record<string, number>>({}); // saved API keys per provider dbName
  const [apiKeys, setApiKeys] = useState<Record<string, string>>({});
  const [isConnecting, setIsConnecting] = useState<string | null>(null);

  useEffect(() => {
    const loadProfile = async () => {
      if (user) {
        setFullName(user.displayName || '');
        setEmail(user.email || '');
        setHeadline(user.headline || '');
        setBio(user.bio || '');
        setLocation(user.location || '');
        setLinkedin(user.linkedin || '');
        setGithub(user.github || '');
        setLoading(false);
      }
    };
    
    if (user) {
        loadProfile();
    }
    
    fetchDevices();
    fetchConnections();
    getDeviceUUID().then(setThisDevice);
  }, [user]);

  const fetchDevices = async () => {
    try {
      const res = await apiClient.get('/devices');
      setDevices(res.data || []);
      setDevicesFailed(false);
    } catch (err: any) {
      console.error('Failed to load devices', err);
      setDevicesFailed(true);
    }
  };

  const fetchConnections = async () => {
    try {
      const counts: Record<string, number> = {};
      // Accounts a team owner shares are theirs to manage
      for (const { provider, shared } of await getConnections()) if (!shared) counts[provider] = (counts[provider] || 0) + 1;
      setKeyCounts(counts);
    } catch (err) {
      console.error('Failed to fetch connections:', err);
      toast({ title: 'Could not load your integrations', variant: 'destructive' });
    }
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({
        data: {
            displayName: fullName.trim(),
            full_name: fullName.trim(),
            headline: headline.trim(),
            bio: bio.trim(),
            location: location.trim(),
            linkedin: linkedin.trim(),
            github: github.trim()
        }
      });
      if (error) throw error;
      toast({ title: 'Profile Details Saved', description: 'Your profile has been successfully updated.' });
    } catch (err: any) {
      toast({ title: 'Update failed', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const handleChangeEmail = async () => {
    const newEmail = email.trim().toLowerCase();
    setChangingEmail(true);
    try {
      const { data, error } = await supabase.auth.updateUser(
        { email: newEmail },
        { emailRedirectTo: `${window.location.origin}/settings` }
      );
      if (error) throw error;
      if (data.user.email === newEmail) {
        toast({ title: 'Email updated' });
      } else {
        toast({ title: 'Confirm the change', description: `Open the link sent to ${newEmail}, and the one sent to your current address if you get one. Your email stays the same until then.` });
      }
    } catch (err: any) {
      toast({ title: 'Could not change your email', description: err.message, variant: 'destructive' });
    } finally {
      setChangingEmail(false);
    }
  };

  // Avatar Upload Handlers
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  const handleAvatarClick = () => {
    document.getElementById('avatar-upload')?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingAvatar(true);
    try {
      const { data: sigData } = await apiClient.get('/profile/cloudinary-signature');
      
      const formData = new FormData();
      formData.append('file', file);
      formData.append('api_key', sigData.api_key);
      formData.append('timestamp', sigData.timestamp);
      formData.append('signature', sigData.signature);
      formData.append('public_id', sigData.public_id);
      formData.append('overwrite', 'true');
      
      const uploadRes = await fetch(`https://api.cloudinary.com/v1_1/${sigData.cloud_name}/image/upload`, {
        method: 'POST',
        body: formData,
      });

      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadData.error?.message || 'Upload failed');

      // Not avatar_url: GitHub and Google overwrite that one at every sign-in
      const { error } = await supabase.auth.updateUser({
        data: { photoURL: uploadData.secure_url }
      });
      if (error) throw error;
      
      toast({ title: 'Profile Picture Updated', description: 'Your avatar has been updated successfully.' });
    } catch (err: any) {
      toast({ title: 'Upload Failed', description: err.message, variant: 'destructive' });
    } finally {
      setUploadingAvatar(false);
      if (e.target) e.target.value = ''; // Reset input
    }
  };

  // Device Handlers
  const runDeviceAction = async (action: () => Promise<unknown>, done: string) => {
    try {
      await action();
      toast({ title: done });
      fetchDevices();
    } catch (err: any) {
      toast({ title: err.response?.data?.message || 'Failed to update device', variant: 'destructive' });
    }
  };

  const handleLostMainDevice = async () => {
    try {
      if ((await claimMainDevice(thisDevice, user!.email!)) === 'email_sent') {
        toast({ title: 'Check your email', description: 'Open the link in this browser, then come back here and press the button again.' });
        return;
      }
      toast({ title: 'This is now your main device' });
      fetchDevices();
    } catch (err: any) {
      toast({ title: err.response?.data?.message || err.message || 'Failed to update device', variant: 'destructive' });
    }
  };

  // Integration Handlers
  const handleConnectProvider = async ({ key, dbName }: Integration) => {
    const token = apiKeys[key]?.trim();
    if (!token) return;

    setIsConnecting(key);
    try {
      await connectHostingProvider(key, { token });
      setApiKeys(prev => ({ ...prev, [key]: '' }));
      await fetchConnections();
      toast({ title: `${dbName} Connected Successfully` });
    } catch (err: any) {
      toast({ title: err.response?.data?.message || `Failed to connect ${dbName}`, variant: 'destructive' });
    } finally {
      setIsConnecting(null);
    }
  };

  const handleDisconnectProvider = async ({ key, dbName }: Integration) => {
    const count = keyCounts[dbName];
    if (!window.confirm(`Delete ${count > 1 ? `all ${count} ${dbName} API keys` : `the ${dbName} API key`}? This will break dependent services.`)) return;

    setIsConnecting(key);
    try {
      await apiClient.delete(`/connections/hosting/${key}`);
      await fetchConnections();
      toast({ title: `${dbName} Disconnected` });
    } catch (err: any) {
      toast({ title: err.response?.data?.message || `Failed to disconnect ${dbName}`, variant: 'destructive' });
    } finally {
      setIsConnecting(null);
    }
  };

  const mainDevice = devices.find(d => d.is_main_device);
  const hasMainDevice = Boolean(mainDevice);
  const approvalPaused = Boolean(devices[0]?.approval_paused);
  const canManageDevices = !mainDevice || mainDevice.device_fingerprint === thisDevice;

  if (loading) {
    return (
      <PageLayout title="Settings">
        <div className="grid flex-1 place-items-center" role="status" aria-label="Loading settings">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout title="Settings" subtitle="Your profile, provider API keys, alerts and the devices that can sign in.">
      <Tabs value={activeTab} onValueChange={(tab) => setParams({ tab }, { replace: true })} className="animate-sheet-in">
        <TabsList className="no-scrollbar flex w-full justify-start overflow-x-auto">
          <TabsTrigger value="profile">Profile Details</TabsTrigger>
          <TabsTrigger value="integrations">Integrations</TabsTrigger>
          <TabsTrigger value="alerts">Alerts</TabsTrigger>
          <TabsTrigger value="security">Security & Devices</TabsTrigger>
        </TabsList>

        {/* --- PROFILE TAB --- */}
        <TabsContent value="profile" className="mt-5 space-y-5">
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="min-w-0 space-y-5">
              <Panel title="Basic Information" description="The name and email on your ServX account">
                <div className="space-y-4">
                  <Field id="full-name" label="Full Name">
                    <Input
                      id="full-name"
                      type="text"
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                      placeholder="e.g. John Doe"
                    />
                  </Field>
                  <Field id="account-email" label="Email">
                    <div className="flex gap-2">
                      <Input
                        id="account-email"
                        type="email"
                        value={email}
                        onChange={e => setEmail(e.target.value)}
                        placeholder="johndoe@gmail.com"
                        className="flex-1"
                      />
                      {email.trim().toLowerCase() !== user?.email && (
                        <Button variant="outline" onClick={handleChangeEmail} disabled={changingEmail} className="shrink-0">
                          {changingEmail ? <Loader2 className="h-4 w-4 animate-spin" /> : "Change"}
                        </Button>
                      )}
                    </div>
                  </Field>
                </div>
              </Panel>

              <Panel title="Professional Details" description="Optional details saved with your account.">
                <div className="space-y-4">
                  <Field id="headline" label="Professional Headline" hint={`${headline.length}/120 characters`}>
                    <Input
                      id="headline"
                      type="text"
                      value={headline}
                      onChange={e => setHeadline(e.target.value)}
                      placeholder="e.g., Senior Product Designer at Google"
                    />
                  </Field>

                  <Field id="bio" label="Bio" hint={`${bio.length}/500 characters`}>
                    <Textarea
                      id="bio"
                      value={bio}
                      onChange={e => setBio(e.target.value)}
                      placeholder="Tell us about yourself, your interests, and what you are passionate about"
                      className="h-28 resize-none"
                    />
                  </Field>

                  <div className="grid gap-4 md:grid-cols-2">
                    <Field id="location" label="Location" className="md:col-span-2">
                      <Input
                        id="location"
                        type="text"
                        value={location}
                        onChange={e => setLocation(e.target.value)}
                        placeholder="City, Country"
                      />
                    </Field>
                    <Field id="linkedin" label="LinkedIn Profile">
                      <PrefixInput
                        id="linkedin"
                        prefix="linkedin.com/in/"
                        value={linkedin}
                        onChange={(e) => {
                          let val = e.target.value;
                          if (val.includes('linkedin.com/in/')) {
                            val = val.split('linkedin.com/in/')[1].split('/')[0] || '';
                          } else if (val.includes('linkedin.com/')) {
                            val = val.split('linkedin.com/')[1].split('/')[0] || '';
                          }
                          setLinkedin(val.replace(/\/$/, ''));
                        }}
                        placeholder="username"
                      />
                    </Field>
                    <Field id="github" label="GitHub Profile">
                      <PrefixInput
                        id="github"
                        prefix="github.com/"
                        value={github}
                        onChange={(e) => {
                          let val = e.target.value;
                          if (val.includes('github.com/')) {
                            val = val.split('github.com/')[1].split('/')[0] || '';
                          }
                          setGithub(val.replace(/\/$/, ''));
                        }}
                        placeholder="username"
                      />
                    </Field>
                  </div>
                </div>
              </Panel>
            </div>

            <Panel title="Profile Picture" description="Upload a profile picture to personalize your account" className="self-start">
              <div className="flex flex-col items-center gap-4">
                <input
                  type="file"
                  id="avatar-upload"
                  className="hidden"
                  accept="image/*"
                  onChange={handleFileChange}
                  disabled={uploadingAvatar}
                />
                <button
                  type="button"
                  onClick={handleAvatarClick}
                  disabled={uploadingAvatar}
                  aria-label="Change profile picture"
                  className={cn(
                    'group relative grid h-28 w-28 place-items-center overflow-hidden rounded-full border-2 bg-secondary transition-colors duration-150 hover:border-foreground',
                    user?.photoURL && !uploadingAvatar ? 'border-line-strong' : uploadingAvatar ? 'border-foreground' : 'border-dashed border-line-strong',
                  )}
                >
                  {user?.photoURL ? (
                    <img src={user.photoURL} alt="Profile" className={cn('h-full w-full object-cover', uploadingAvatar && 'opacity-50')} />
                  ) : (
                    <User className={cn('h-10 w-10 text-muted-foreground', uploadingAvatar && 'opacity-50')} />
                  )}
                  {uploadingAvatar ? (
                    <span className="absolute inset-0 grid place-items-center bg-background/70">
                      <Loader2 className="h-6 w-6 animate-spin" />
                    </span>
                  ) : (
                    <span className="absolute inset-0 grid place-items-center bg-background/80 text-sm font-medium opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
                      Edit
                    </span>
                  )}
                </button>
                <Button variant="outline" size="sm" onClick={handleAvatarClick} disabled={uploadingAvatar}>
                  {uploadingAvatar ? 'Uploading...' : user?.photoURL ? 'Change picture' : 'Upload picture'}
                </Button>
              </div>
            </Panel>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
            <Button onClick={logout} variant="outline">
              Sign Out
            </Button>
            <Button onClick={handleSaveProfile} disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Save Profile Details
            </Button>
          </div>
        </TabsContent>

        {/* --- INTEGRATIONS TAB --- */}
        <TabsContent value="integrations" className="mt-5 space-y-5">
          <div>
            <h2 className="text-[15px] font-semibold">Infrastructure Connections</h2>
            <p className="mt-1 max-w-[70ch] text-[13px] text-muted-foreground">
              Manage your cloud provider integrations. ServX uses them to show your services and deployments and to record failed ones.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {INTEGRATIONS.map((integration) => {
              const { key, dbName, Logo, description, placeholder, tokenUrl } = integration;
              const isConnected = Boolean(keyCounts[dbName]);
              const isBusy = isConnecting === key;
              return (
                <Panel
                  key={key}
                  as="div"
                  className={cn('flex flex-col', !isConnected && 'border-dashed border-line-strong')}
                  bodyClassName="flex flex-1 flex-col"
                  title={
                    <span className="flex items-center gap-2.5">
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-sm border bg-background"><Logo /></span>
                      {dbName}
                    </span>
                  }
                  actions={<Status tone={isConnected ? 'approved' : 'neutral'}>{isConnected ? 'Connected' : 'Not connected'}</Status>}
                >
                  <p className="mb-4 flex-1 text-sm text-muted-foreground">{description}</p>

                  {isConnected ? (
                    <Button variant="destructive" onClick={() => handleDisconnectProvider(integration)} disabled={isBusy} className="w-full">
                      {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <><Trash2 className="h-4 w-4" /> Delete API Key</>}
                    </Button>
                  ) : (
                    <div className="space-y-3">
                      <Input
                        type="password"
                        autoComplete="off"
                        aria-label={`${dbName} API key`}
                        value={apiKeys[key] || ''}
                        onChange={(e) => setApiKeys(p => ({ ...p, [key]: e.target.value }))}
                        placeholder={placeholder}
                        className="font-mono text-[12px]"
                      />
                      <Button onClick={() => handleConnectProvider(integration)} disabled={isBusy || !apiKeys[key]?.trim()} className="w-full">
                        {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Connect Key"}
                      </Button>
                      <a
                        href={tokenUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center justify-center gap-1 text-xs underline decoration-line-strong underline-offset-4 hover:decoration-foreground"
                      >
                        Get Token <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  )}
                </Panel>
              );
            })}
          </div>
        </TabsContent>

        {/* --- ALERTS TAB --- */}
        <TabsContent value="alerts" className="mt-5">
          <AlertSettings />
        </TabsContent>

        {/* --- SECURITY & DEVICES TAB --- */}
        <TabsContent value="security" className="mt-5 space-y-5">
          {!hasMainDevice && !devicesFailed && !approvalPaused && (
            <div className="flex items-start gap-3 rounded-md border border-hold-mark/60 bg-hold-mark/10 p-4">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-hold" />
              <div>
                <h3 className="text-[15px] font-semibold">No main device set</h3>
                <p className="mt-1 text-sm text-muted-foreground">Set a Mobile Device as your Main Authenticator to remotely approve logins.</p>
              </div>
            </div>
          )}

          <Panel
            title="Security & Devices"
            description={
              approvalPaused
                ? 'Devices that signed in to your account. Device approval is paused: any device can sign in with your password or a linked account.'
                : 'Devices that can sign in to your account. New devices wait for approval from your main device.'
            }
            bodyClassName="p-0"
          >
            {devices.length === 0 ? (
              <div className="p-4">
                <EmptySheet icon={Laptop} title={devicesFailed ? 'Could not load your devices.' : 'No active devices found.'} />
              </div>
            ) : (
              <ul>
                {devices.map((device) => {
                  const isMobile = device.device_name?.toLowerCase().includes('iphone') || device.device_name?.toLowerCase().includes('android') || device.device_name?.toLowerCase().includes('mobile');
                  return (
                    <li key={device.id} className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 last:border-b-0">
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={cn(
                            'grid h-8 w-8 shrink-0 place-items-center rounded-sm border',
                            device.is_main_device ? 'border-primary bg-primary text-primary-foreground' : 'bg-background text-muted-foreground',
                          )}
                        >
                          {isMobile ? <Smartphone className="h-4 w-4" /> : <Laptop className="h-4 w-4" />}
                        </span>
                        <div className="min-w-0">
                          <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                            {device.device_name || 'Unknown Device'}
                            {device.is_main_device && <Status tone="note">Main Authenticator</Status>}
                            {(device.status === 'DENIED' || (device.status !== 'APPROVED' && !approvalPaused)) && (
                              <Status tone={device.status === 'DENIED' ? 'redline' : 'hold'}>
                                {device.status === 'DENIED' ? 'Denied' : 'Waiting for approval'}
                              </Status>
                            )}
                            {device.device_fingerprint === thisDevice && <Status tone="neutral" dot={false}>This device</Status>}
                          </p>
                          <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">ID: {device.device_fingerprint}</p>
                        </div>
                      </div>

                      {!canManageDevices && device.device_fingerprint === thisDevice && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleLostMainDevice}
                          className="h-auto whitespace-normal py-1.5 text-left"
                        >
                          Lost your main device? Use this one instead
                        </Button>
                      )}
                      {canManageDevices && !device.is_main_device && (
                        <div className="flex shrink-0 items-center gap-2">
                          {approvalPaused && device.status !== 'DENIED' ? null : device.status === 'APPROVED' ? (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => runDeviceAction(() => apiClient.post('/devices/set-main', { device_fingerprint: device.device_fingerprint }), 'Main Device Updated')}
                            >
                              Set as Main Device
                            </Button>
                          ) : (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => runDeviceAction(() => approveDeviceApi({ device_fingerprint: device.device_fingerprint, status: 'APPROVED' }), 'Device Approved')}
                            >
                              Approve
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Remove ${device.device_name || 'device'}`}
                            onClick={() => runDeviceAction(() => revokeDeviceApi(device.id), 'Device Removed')}
                            className="px-2 text-redline hover:border-redline hover:bg-redline/10 hover:text-redline"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </TabsContent>
      </Tabs>
    </PageLayout>
  );
};

export default SettingsPage;
