import React, { useRef, useState } from 'react';
import { 
  Database,
  Cloud, 
  Check, 
  Eye, 
  EyeOff, 
  HelpCircle, 
  Loader2, 
  Wifi,
  ShieldCheck 
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { EmptySheet } from '@/components/drawing';
import { DatabaseLogo } from './DatabaseLogo';
import { saveConnection, testConnection } from './api';
import { reason } from './hooks';

type Provider = 'Firebase' | 'MongoDB' | 'Supabase' | 'MySQL' | 'PostgreSQL' | 'AWS RDS' | 'Oracle' | 'Redis' | 'MariaDB';

type DatabaseConfig = Partial<Record<
  'projectUrl' | 'serviceRoleKey' | 'connectionUri' | 'endpoint' | 'port' | 'dbName' | 'username' | 'password' | 'host' | 'serviceName' | 'serviceAccountJson' | 'engine',
  string
>>;

const AddDatabaseForm = ({ onSaved, onCancel }: { onSaved: () => void; onCancel: () => void }) => {
  const [connectionName, setConnectionName] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<Provider | null>(null);
  const [formData, setFormData] = useState<DatabaseConfig>({});
  const [showHelp, setShowHelp] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [testSuccess, setTestSuccess] = useState(false);
  const [isEncrypted, setIsEncrypted] = useState(true);
  // Goes up with every change: a test only counts for the details it was started with
  const version = useRef(0);
  const [showPassword, setShowPassword] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [jsonMasked, setJsonMasked] = useState(false);

  const providers: { id: Provider }[] = [
    { id: 'MongoDB' },
    { id: 'Firebase' },
    { id: 'Supabase' },
    { id: 'MySQL' },
    { id: 'PostgreSQL' },
    { id: 'AWS RDS' },
    { id: 'Oracle' },
    { id: 'Redis' },
    { id: 'MariaDB' },
  ];

  const detailsChanged = () => {
    version.current += 1;
    setIsTesting(false);
    setTestSuccess(false);
    setError(null);
  };

  const handleInputChange = (field: keyof DatabaseConfig, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    detailsChanged();
  };

  const togglePasswordVisibility = (field: string) => {
    setShowPassword(prev => ({ ...prev, [field]: !prev[field] }));
  };

  const handleSaveConnection = async () => {
    if (!connectionName.trim()) {
        setError("Please provide a name for this connection.");
        return;
    }
    setIsSaving(true);
    setError(null);
    try {
        await saveConnection({ name: connectionName.trim(), provider: selectedProvider!, config: formData });
        onSaved();
    } catch (err) {
        setError(reason(err));
    } finally {
        setIsSaving(false);
    }
  };

  // The server checks the details and says what is wrong with them
  const handleTestConnection = async () => {
    const tested = version.current;
    setIsTesting(true);
    setError(null);
    try {
        const result = await testConnection({ provider: selectedProvider!, config: formData });
        if (tested !== version.current) return;
        if (result.ok) {
            setTestSuccess(true);
            setIsEncrypted(result.encrypted !== false);
        } else {
            setError(result.message || "Connection failed. Check your credentials.");
        }
    } catch (err) {
        if (tested === version.current) setError(reason(err));
    } finally {
        if (tested === version.current) setIsTesting(false);
    }
  };

  const renderFields = () => {
    switch (selectedProvider) {
      case 'Firebase':
        return (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <Label htmlFor="db-service-account-json" className="flex items-center gap-2">
                <Cloud size={14} className="text-muted-foreground" />
                Paste Service Account JSON
              </Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-pressed={jsonMasked}
                className={cn('h-7 gap-1.5 px-2 text-[12px]', jsonMasked && 'border-foreground bg-accent')}
                onClick={() => setJsonMasked(!jsonMasked)}
              >
                {jsonMasked ? <EyeOff size={12} /> : <Eye size={12} />}
                {jsonMasked ? 'Masked' : 'Mask JSON'}
              </Button>
            </div>
            <div className="relative">
              <Textarea
                id="db-service-account-json"
                value={formData.serviceAccountJson || ''}
                onChange={(e) => handleInputChange('serviceAccountJson', e.target.value)}
                placeholder={'{\n  "type": "service_account",\n  "project_id": "your-project-id",\n  "private_key_id": "...",\n  "private_key": "-----BEGIN PRIVATE KEY-----\\n...\\n-----END PRIVATE KEY-----\\n",\n  "client_email": "firebase-adminsdk-...@your-project.iam.gserviceaccount.com",\n  ...\n}'}
                rows={10}
                spellCheck={false}
                className={cn(
                  "resize-none font-mono text-[12px] leading-relaxed",
                  jsonMasked && "text-transparent caret-foreground selection:bg-highlight/40 selection:text-transparent",
                )}
                style={jsonMasked ? {
                  WebkitTextSecurity: 'disc',
                } as React.CSSProperties : {}}
              />
              {jsonMasked && (
                <div className="pointer-events-none absolute right-3 top-2 flex items-center gap-1 font-mono text-[10.5px] text-muted-foreground">
                  <ShieldCheck size={10} />
                  HIDDEN
                </div>
              )}
            </div>
            {formData.serviceAccountJson && (() => {
              try {
                const parsed = JSON.parse(formData.serviceAccountJson);
                const hasRequired = parsed.project_id && parsed.private_key && parsed.client_email;
                return hasRequired ? (
                  <div className="flex items-center gap-2 text-[13px] text-approved">
                    <Check size={12} />
                    Valid: project <span className="font-mono">{parsed.project_id}</span>
                  </div>
                ) : (
                  <div className="text-[13px] text-hold">Missing required fields: project_id, private_key, or client_email</div>
                );
              } catch {
                return <div className="text-[13px] text-redline">Invalid JSON format</div>;
              }
            })()}
          </div>
        );
      case 'Supabase':
        return (
          <>
            {renderInput({ label: "Project URL", field: "projectUrl", placeholder: "https://xyz.supabase.co" })}
            {renderInput({ label: "Service Role / Secret Key", field: "serviceRoleKey", type: "password" })}
          </>
        );
      case 'AWS RDS':
        return (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="db-field-engine">Engine</Label>
              <Select value={formData.engine || 'postgresql'} onValueChange={(engine) => handleInputChange('engine', engine)}>
                <SelectTrigger id="db-field-engine"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="postgresql">PostgreSQL or Aurora PostgreSQL</SelectItem>
                  <SelectItem value="mysql">MySQL, MariaDB or Aurora MySQL</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-4">
                {renderInput({ label: "Endpoint", field: "endpoint", placeholder: "rds-endpoint.amazonaws.com" })}
                {renderInput({ label: "Port", field: "port", placeholder: formData.engine === 'mysql' ? '3306' : '5432' })}
            </div>
            {renderInput({ label: "Database Name", field: "dbName" })}
            {renderInput({ label: "Master Username", field: "username" })}
            {renderInput({ label: "Master Password", field: "password", type: "password" })}
          </>
        );
      case 'Oracle':
        return (
          <>
            <div className="grid grid-cols-2 gap-4">
                {renderInput({ label: "Host", field: "host" })}
                {renderInput({ label: "Port", field: "port", placeholder: "1521" })}
            </div>
            {renderInput({ label: "Service Name", field: "serviceName" })}
            <div className="grid grid-cols-2 gap-4">
                {renderInput({ label: "Username", field: "username" })}
                {renderInput({ label: "Password", field: "password", type: "password" })}
            </div>
          </>
        );
      case 'MySQL':
      case 'PostgreSQL':
      case 'MariaDB':
      case 'Redis':
      case 'MongoDB':
        return (
          renderInput({
            label: "Connection URI",
            field: "connectionUri",
            placeholder: selectedProvider === 'MongoDB'
              ? 'mongodb+srv://user:password@cluster.mongodb.net/db'
              : `${selectedProvider?.toLowerCase()}://user:pass@host:port/db`,
            type: "password",
          })
        );
      default:
        return null;
    }
  };

  const renderHelpText = () => {
     switch (selectedProvider) {
        case 'Firebase': return 'Go to Firebase Console → Project Settings → Service Accounts → Click "Generate New Private Key". Download the JSON and paste its entire contents into the editor above.';
        case 'Supabase': return 'Copy both from Project Settings > API. The service role (secret) key is required: the anon key only sees rows your RLS policies make public.';
        case 'MongoDB': return 'Format: mongodb+srv://username:password@cluster.mongodb.net/database';
        case 'MySQL':
        case 'PostgreSQL':
        case 'MariaDB': return `Format: ${selectedProvider.toLowerCase()}://username:password@hostname:port/database_name. ServX uses SSL when the server offers it; add ?sslmode=verify-full to also check the certificate. A user with read-only rights is enough.`;
        case 'Redis': return 'Format: redis://:password@hostname:port/db_number, or rediss:// for SSL';
        case 'AWS RDS': return 'Copy the endpoint from RDS → Databases → your database → Connectivity & security. "Publicly accessible" has to be on, and the security group has to let the port in. For Oracle on RDS, use the Oracle tile.';
        default: return 'Fill in the connection details provided by your database host.';
     }
  };

  // A plain function, not a component: a component defined here would remount, and drop focus, on every keystroke
  const renderInput = ({ label, field, type = 'text', placeholder }: { label: string, field: keyof DatabaseConfig, type?: string, placeholder?: string }) => {
    const isPassword = type === 'password';
    const isVisible = showPassword[field];
    const id = `db-field-${field}`;
    
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id}>{label}</Label>
        <div className="relative">
          <Input
            id={id}
            type={isPassword && !isVisible ? 'password' : 'text'}
            value={formData[field] || ''}
            onChange={(e) => handleInputChange(field, e.target.value)}
            placeholder={placeholder}
            autoComplete="off"
            className={cn('font-mono text-[13px]', isPassword && 'pr-10')}
          />
          {isPassword && (
            <button
              type="button"
              onClick={() => togglePasswordVisibility(field)}
              aria-label={isVisible ? `Hide ${label}` : `Show ${label}`}
              className="absolute right-1 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-sm text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground"
            >
              {isVisible ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex w-full flex-col gap-5">
        {/* 1. Selection Logic: one tile per database type */}
        <div className="grid grid-cols-3 gap-2">
            {providers.map((p) => (
                <button
                    key={p.id}
                    type="button"
                    aria-pressed={selectedProvider === p.id}
                    onClick={() => { setSelectedProvider(p.id); setFormData({}); detailsChanged(); setShowHelp(false); }}
                    className={cn(
                        "relative flex flex-col items-center justify-center gap-2 rounded-sm border bg-card px-2 py-3 transition-colors duration-150",
                        selectedProvider === p.id 
                            ? "border-foreground bg-accent" 
                            : "border-border hover:border-line-strong"
                    )}
                >
                    <span className="grid h-9 w-9 place-items-center rounded-sm border bg-background">
                        <DatabaseLogo type={p.id} className="h-5 w-5" />
                    </span>
                    <span className={cn(
                        "text-[12px] font-medium",
                        selectedProvider === p.id ? "text-foreground" : "text-muted-foreground"
                    )}>{p.id}</span>
                    
                    {selectedProvider === p.id && (
                        <Check size={12} className="absolute right-1.5 top-1.5 text-foreground" aria-hidden />
                    )}
                </button>
            ))}
        </div>

        {/* 2. Smart Input Logic */}
        {selectedProvider ? (
            <section className="border-t pt-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-[15px] font-semibold">{selectedProvider} Configuration</h3>
                    
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-pressed={showHelp}
                        className="h-7 gap-1.5 px-2 text-[12px]"
                        onClick={() => setShowHelp(!showHelp)}
                    >
                        <HelpCircle size={14} />
                        {showHelp ? 'Hide Help' : 'Show Help'}
                    </Button>
                </div>

                {showHelp && (
                    <div className="mb-4 flex items-start gap-3 rounded-sm border border-note/50 bg-note/10 p-3 text-[13px]">
                        <HelpCircle size={16} className="mt-0.5 shrink-0 text-note" />
                        <p className="break-words">{renderHelpText()}</p>
                    </div>
                )}

                {/* Dynamic Fields */}
                <div className="mb-5 grid gap-4">
                    <div className="space-y-1.5">
                        <Label htmlFor="db-connection-name">Connection Name</Label>
                        <Input
                            id="db-connection-name"
                            type="text"
                            value={connectionName}
                            onChange={(e) => setConnectionName(e.target.value)}
                            placeholder="e.g. Production Cluster"
                        />
                    </div>
                    {renderFields()}
                </div>

                {error && (
                    <div role="alert" className="mb-4 rounded-sm border border-redline/50 bg-redline/10 p-3 text-[13px] text-redline">
                        {error}
                    </div>
                )}

                {testSuccess && !isEncrypted && (
                    <p className="mb-4 rounded-sm border border-hold/50 bg-hold/10 p-3 text-[13px]">
                        This connection is not encrypted, so the password and data travel readable over the internet. Turn on SSL at your database host if you can.
                    </p>
                )}

                {/* 3. Action Buttons */}
                <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
                    <Button
                        type="button"
                        variant="ghost"
                        onClick={onCancel}
                    >
                        Cancel
                    </Button>
                    
                    <Button
                        type="button"
                        variant="outline"
                        onClick={handleTestConnection}
                        disabled={isTesting || testSuccess}
                        className={cn(
                            "min-w-[140px]",
                            testSuccess && "border-approved/50 bg-approved/10 text-approved disabled:opacity-100"
                        )}
                    >
                        {isTesting ? (
                            <>
                                <Loader2 className="animate-spin" />
                                Testing...
                            </>
                        ) : testSuccess ? (
                            <>
                                <Check />
                                Connected
                            </>
                        ) : (
                            <>
                                <Wifi />
                                Test Connection
                            </>
                        )}
                    </Button>

                    {testSuccess && (
                        <Button type="button" onClick={handleSaveConnection} disabled={isSaving}>
                            {isSaving && <Loader2 className="animate-spin" />}
                            Save
                        </Button>
                    )}
                </div>
            </section>
        ) : (
            <EmptySheet icon={Database} title="Select a provider above to get started" className="py-6" />
        )}
    </div>
  );
};

export default AddDatabaseForm;
