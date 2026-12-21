import React, { useState, useRef, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { useConnections } from '@/features/databases/hooks';
import apiClient from '@/lib/apiClient';
import { useToast } from '@/hooks/use-toast';
import { PROVIDER_CONFIGS } from './constants/providerConfigs';
import { useLocalCache } from '@/hooks/useLocalCache';
import imageCompression from 'browser-image-compression';
import { MoreHorizontal, ImagePlus, Edit2, Trash2, Loader2 } from 'lucide-react';
import { Panel } from '@/components/drawing';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface HostingAccountsListProps {
  activeConnectionId?: string;
}

const HostingAccountsList: React.FC<HostingAccountsListProps> = ({ activeConnectionId }) => {
  const { connections, refetch } = useConnections();
  const { data: cachedData } = useLocalCache();
  const { toast } = useToast();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [isUploading, setIsUploading] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingConnectionId, setUploadingConnectionId] = useState<string | null>(null);

  // Removed manual useEffect autofocus, using React's native autoFocus on the input

  // Listen for global connection updates from other components
  useEffect(() => {
    const handleUpdate = () => {
      refetch();
    };
    window.addEventListener('servx-connection-updated', handleUpdate);
    return () => window.removeEventListener('servx-connection-updated', handleUpdate);
  }, [refetch]);

  // Filter only hosting connections
  const hostingConnections = connections.filter(c => 
    Object.values(PROVIDER_CONFIGS).some(config => config.key.toLowerCase() === c.provider.toLowerCase() || config.label.toLowerCase() === c.provider.toLowerCase())
  );

  if (hostingConnections.length === 0) {
    return null;
  }

  const handleRename = async (id: string, originalName: string) => {
    if (!editValue.trim() || editValue.trim() === originalName) {
      setEditingId(null);
      return;
    }

    try {
      await apiClient.put(`/connections/${id}/alias`, { alias: editValue.trim() });
      await refetch();
      window.dispatchEvent(new Event('servx-connection-updated'));
      toast({ title: 'Account Renamed', description: 'The API key has been renamed successfully.' });
    } catch (err: any) {
      toast({ 
        title: 'Rename Failed', 
        description: err.response?.data?.message || 'Could not rename account.',
        variant: 'destructive'
      });
    } finally {
      setEditingId(null);
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !uploadingConnectionId) return;

    try {
      setIsUploading(uploadingConnectionId);
      
      // Auto-compress the image to strictly < 50KB
      const options = {
        maxSizeMB: 0.05, // 50 KB
        maxWidthOrHeight: 256, // Sufficient for avatars
        useWebWorker: true,
      };
      
      const compressedBlob = await imageCompression(file, options);
      
      // Safety check just in case the compression algorithm fails to hit the exact target
      if (compressedBlob.size > 50 * 1024) {
          toast({
            title: 'File Too Large',
            description: 'Even after maximum compression, the photo is still too large (must be < 50KB).',
            variant: 'destructive',
          });
          return;
      }
      
      const formData = new FormData();
      // We append the blob but give it the original file's name
      formData.append('avatar', compressedBlob, file.name);
      
      await apiClient.post(`/connections/${uploadingConnectionId}/avatar`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      
      toast({ title: 'Avatar Updated', description: 'Your profile photo was successfully uploaded to Cloudinary.' });
      await refetch();
      window.dispatchEvent(new Event('servx-connection-updated'));
    } catch (err: any) {
      let errorMessage = err.response?.data?.message || 'Could not upload avatar. Please try again.';
      
      // If the compression library threw the error, it's likely a format issue (e.g. PDF instead of PNG)
      if (err.message && err.message.toLowerCase().includes('not an image')) {
        errorMessage = 'Invalid file format. Please select a valid image (PNG, JPG, WEBP).';
      }

      toast({
        title: 'Upload Failed',
        description: errorMessage,
        variant: 'destructive',
      });
    } finally {
      setIsUploading(null);
      setUploadingConnectionId(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (window.confirm(`Are you sure you want to delete the API Key for ${name}?`)) {
      try {
        await apiClient.delete(`/connections/${id}`);
        await refetch();
        window.dispatchEvent(new Event('servx-connection-updated'));
        toast({ title: 'Connection Deleted', description: 'The API key has been removed successfully.' });
      } catch (err: any) {
        toast({ title: 'Error', description: 'Could not delete the connection.', variant: 'destructive' });
      }
    }
  };

  return (
    <Panel title="Connected accounts" bodyClassName="p-0">
      <input 
        type="file" 
        ref={fileInputRef} 
        className="hidden" 
        accept="image/png, image/jpeg, image/webp"
        onChange={handleFileUpload} 
      />
      <nav className="max-h-72 overflow-y-auto no-scrollbar">
        {hostingConnections.map((conn) => {
          const configKey = Object.keys(PROVIDER_CONFIGS).find(
            k => PROVIDER_CONFIGS[k].label.toLowerCase() === conn.provider.toLowerCase() || 
                 PROVIDER_CONFIGS[k].key.toLowerCase() === conn.provider.toLowerCase()
          ) as keyof typeof PROVIDER_CONFIGS;
          const config = PROVIDER_CONFIGS[configKey] || PROVIDER_CONFIGS.Render;
          const displayName = conn.alias || conn.name;
          const isActive = activeConnectionId === conn._id;

          // Attempt to find the user avatar from cached hosting statuses
          const cachedAccounts = cachedData?.hostingStatuses?.[config.key]?.accounts || [];
          const matchedAccount = cachedAccounts.find((a: any) => a.connectionId === conn._id);
          const rawAvatar = (conn as any).avatarUrl || matchedAccount?.user?.avatar || null;
          
          let resolvedAvatarUrl = rawAvatar;
          if (rawAvatar && !rawAvatar.startsWith('http')) {
              resolvedAvatarUrl = `https://vercel.com/api/www/avatar/${rawAvatar}?s=120`;
          }

          const initial = displayName.charAt(0).toUpperCase();

          const avatarBlock = (
            <div className="relative h-8 w-8 shrink-0">
              {resolvedAvatarUrl ? (
                <img
                  src={resolvedAvatarUrl}
                  alt={displayName}
                  className="h-full w-full rounded-sm border object-cover"
                />
              ) : (
                <div className="grid h-full w-full place-items-center rounded-sm border bg-secondary font-mono text-xs font-semibold text-muted-foreground">
                  {initial}
                </div>
              )}
              
              {/* Provider Logo Overlay */}
              <div className="absolute -bottom-1 -right-1 grid h-3.5 w-3.5 place-items-center rounded-sm border bg-background [&>svg]:!h-2 [&>svg]:!w-2 [&>svg]:!fill-foreground [&>svg]:!text-foreground">
                {config.logoSmall}
              </div>
              
              {/* Upload Overlay (Loading State) */}
              {isUploading === conn._id && (
                <div className="absolute inset-0 grid place-items-center rounded-sm bg-background/80">
                  <Loader2 className="h-4 w-4 animate-spin text-foreground" />
                </div>
              )}
            </div>
          );

          return (
            <div
              key={conn._id}
              className={cn(
                'group flex items-center border-b border-l-2 transition-colors duration-150 last:border-b-0',
                isActive ? 'border-l-foreground bg-accent' : 'border-l-transparent hover:bg-accent/60',
              )}
            >
              {editingId === conn._id ? (
                <div className="flex min-w-0 flex-1 cursor-default items-center gap-3 px-4 py-2.5">
                  {avatarBlock}
                  <Input
                    ref={inputRef}
                    autoFocus
                    aria-label="Account name"
                    onFocus={(e) => e.target.select()}
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onBlur={() => handleRename(conn._id, displayName)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') e.currentTarget.blur();
                      if (e.key === 'Escape') setEditingId(null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="h-8 min-w-0 flex-1 px-2 text-sm font-medium"
                  />
                </div>
              ) : (
                <>
                  <NavLink
                    to={`/hosting/${config.key}/${conn._id}`}
                    className="flex min-w-0 flex-1 items-center gap-3 px-4 py-2.5"
                  >
                    {avatarBlock}
                    <span className={cn('flex-1 truncate text-sm', isActive ? 'font-semibold text-foreground' : 'text-muted-foreground group-hover:text-foreground')}>
                      {displayName}
                    </span>
                  </NavLink>
                  
                  {conn.shared ? (
                    <span className="label-caps shrink-0 pr-3 text-muted-foreground" title="A team owner shared this account with you">
                      Shared
                    </span>
                  ) : (
                  <div className="flex shrink-0 items-center pr-2">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild onClick={(e) => e.preventDefault()}>
                        <button
                          type="button"
                          aria-label={`Options for ${displayName}`}
                          className="rounded-sm p-1.5 text-muted-foreground outline-none transition-opacity hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                        >
                          <MoreHorizontal className="h-4 w-4" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent 
                        align="end" 
                        className="w-48"
                        onCloseAutoFocus={(e) => {
                           // CRITICAL: Prevent Radix from stealing focus back to the 3-dots button when it closes!
                           e.preventDefault(); 
                        }}
                      >
                        <DropdownMenuItem 
                          className="cursor-pointer gap-2"
                          onClick={(e) => e.stopPropagation()}
                          onSelect={() => {
                            setUploadingConnectionId(conn._id);
                            fileInputRef.current?.click();
                          }}
                        >
                          <ImagePlus className="h-4 w-4 text-muted-foreground" />
                          Upload Profile Photo
                        </DropdownMenuItem>
                        <DropdownMenuItem 
                          className="cursor-pointer gap-2"
                          onClick={(e) => e.stopPropagation()}
                          onSelect={() => {
                            setEditValue(displayName);
                            setEditingId(conn._id);
                          }}
                        >
                          <Edit2 className="h-4 w-4 text-muted-foreground" />
                          Edit Name
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem 
                          className="cursor-pointer gap-2 text-redline focus:text-redline"
                          onClick={(e) => e.stopPropagation()}
                          onSelect={() => {
                            handleDelete(conn._id, displayName);
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                          Delete API Key
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </nav>
    </Panel>
  );
};

export default HostingAccountsList;
