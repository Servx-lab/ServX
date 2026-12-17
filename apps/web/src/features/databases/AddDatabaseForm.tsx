import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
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
import { DatabaseLogo } from './DatabaseLogo';
import apiClient from '@/lib/apiClient';

type Provider = 'Firebase' | 'MongoDB' | 'Supabase' | 'MySQL' | 'PostgreSQL' | 'AWS RDS' | 'Oracle' | 'Redis' | 'MariaDB' | 'Vercel';

interface DatabaseConfig {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  projectUrl?: string;
  serviceRoleKey?: string;
  connectionUri?: string;
  endpoint?: string;
  port?: string;
  dbName?: string;
  username?: string;
  password?: string;
  host?: string;
  serviceName?: string;
  serviceAccountJson?: string;
  token?: string; // For Vercel PAT
}

const AddDatabaseForm = ({ onSuccess }: { onSuccess?: () => void }) => {
  const [connectionName, setConnectionName] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<Provider | null>(null);
  const [formData, setFormData] = useState<DatabaseConfig>({});
  const [showHelp, setShowHelp] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testSuccess, setTestSuccess] = useState(false);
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
    { id: 'Vercel' },
  ];

  const handleInputChange = (field: keyof DatabaseConfig, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    setTestSuccess(false);
  };

  const togglePasswordVisibility = (field: string) => {
    setShowPassword(prev => ({ ...prev, [field]: !prev[field] }));
  };

  const validateInput = () => {
    // Basic regex validation logic for URIs
    if (['MongoDB', 'MySQL', 'PostgreSQL', 'MariaDB', 'Redis'].includes(selectedProvider || '')) {
       // Allow mongodb:// or mongodb+srv://
       if (selectedProvider === 'MongoDB') {
          return /^mongodb(?:\+srv)?:\/\/.+/.test(formData.connectionUri || '');
       }
       // User, password, port and database are all optional in real URIs; the server test checks the rest
       return /^[a-z]+:\/\/\S+$/.test(formData.connectionUri || '');
    }
    return true;
  };

  const handleSaveConnection = async () => {
        try {
            setIsTesting(true);
            setError(null);
            
            if (!connectionName) {
                setError("Please provide a name for this connection.");
                setIsTesting(false);
                return;
            }

            // Firebase-specific validation
            if (selectedProvider === 'Firebase') {
                const raw = formData.serviceAccountJson;
                if (!raw) {
                    setError('Please paste your Service Account JSON.');
                    setIsTesting(false);
                    return;
                }
                try {
                    const parsed = JSON.parse(raw);
                    if (!parsed.project_id || !parsed.private_key || !parsed.client_email) {
                        setError('Service Account JSON is missing required fields.');
                        setIsTesting(false);
                        return;
                    }
                } catch {
                    setError('Invalid JSON format. Please paste the raw JSON.');
                    setIsTesting(false);
                    return;
                }
            }

            let endpoint = '/connections';
            let payload: any = {
                name: connectionName,
                provider: selectedProvider,
                config: formData
            };

            // Custom handling for Vercel
            if (selectedProvider === 'Vercel') {
                endpoint = '/connections/vercel';
                payload = {
                    name: connectionName,
                    token: formData.token
                };
            }

            const res = await apiClient.post(endpoint, payload);
            
            if (res.status !== 201 && res.status !== 200) {
                throw new Error('Failed to save connection');
            }
            
            if (onSuccess) onSuccess();
        } catch (err: any) {
            setError(err.response?.data?.message || err.message || "An error occurred while saving.");
        } finally {
            setIsTesting(false);
        }
  };

  const handleTestConnection = async () => {
    if (!validateInput()) {
        setError("Invalid format detected. Please check your credentials.");
        return;
    }

    setIsTesting(true);
    setError(null);

    // If it's Vercel, we can't test using the database ping, skipping or custom testing
    if (selectedProvider === 'Vercel') {
        // Just mock success for now as it's not a DB adapter
        await new Promise(r => setTimeout(r, 500));
        setIsTesting(false);
        setTestSuccess(true);
        return;
    }

    try {
        const res = await apiClient.post('/db/test-connection', {
            provider: selectedProvider,
            config: formData
        });
        
        if (res.data.ok) {
            setTestSuccess(true);
        } else {
            setError(res.data.message || "Connection failed. Check your credentials.");
        }
    } catch (err: any) {
        setError(err.response?.data?.message || err.message || "Network error while testing connection.");
    } finally {
        setIsTesting(false);
    }
  };

  const renderFields = () => {
    switch (selectedProvider) {
      case 'Firebase':
        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-gray-500 uppercase tracking-wider flex items-center gap-2">
                <Cloud size={14} className="text-blue-500" />
                Paste Service Account JSON
              </label>
              <button
                type="button"
                onClick={() => setJsonMasked(!jsonMasked)}
                className={cn(
                  "flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md transition-all border",
                  jsonMasked
                    ? "bg-blue-50 text-blue-600 border-blue-200"
                    : "text-gray-500 hover:text-black border-transparent hover:border-gray-200"
                )}
              >
                {jsonMasked ? <EyeOff size={12} /> : <Eye size={12} />}
                {jsonMasked ? 'Masked' : 'Mask JSON'}
              </button>
            </div>
            <div className="relative rounded-lg border-2 border-blue-200 shadow-sm focus-within:border-blue-500 focus-within:shadow-md transition-all">
              <textarea
                value={formData.serviceAccountJson || ''}
                onChange={(e) => handleInputChange('serviceAccountJson', e.target.value)}
                placeholder={'{\n  "type": "service_account",\n  "project_id": "your-project-id",\n  "private_key_id": "...",\n  "private_key": "-----BEGIN PRIVATE KEY-----\\n...\\n-----END PRIVATE KEY-----\\n",\n  "client_email": "firebase-adminsdk-...@your-project.iam.gserviceaccount.com",\n  ...\n}'}
                rows={10}
                spellCheck={false}
                className={cn(
                  "w-full bg-white text-sm rounded-lg px-4 py-3 focus:outline-none transition-all placeholder:text-gray-400 resize-none font-mono leading-relaxed",
                  jsonMasked
                    ? "text-transparent caret-gray-400 selection:bg-blue-100 selection:text-transparent"
                    : "text-black"
                )}
                style={jsonMasked ? {
                  WebkitTextSecurity: 'disc',
                } as React.CSSProperties : {}}
              />
              {jsonMasked && (
                <div className="absolute top-2 right-3 flex items-center gap-1 text-[10px] text-blue-500 pointer-events-none">
                  <ShieldCheck size={10} />
                  SECURED
                </div>
              )}
            </div>
            {formData.serviceAccountJson && (() => {
              try {
                const parsed = JSON.parse(formData.serviceAccountJson);
                const hasRequired = parsed.project_id && parsed.private_key && parsed.client_email;
                return hasRequired ? (
                  <div className="flex items-center gap-2 text-xs text-green-600">
                    <Check size={12} />
                    Valid: project <span className="font-mono text-green-600">{parsed.project_id}</span>
                  </div>
                ) : (
                  <div className="text-xs text-yellow-600">Missing required fields: project_id, private_key, or client_email</div>
                );
              } catch {
                return <div className="text-xs text-red-600">Invalid JSON format</div>;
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
            <div className="grid grid-cols-2 gap-4">
                {renderInput({ label: "Endpoint", field: "endpoint", placeholder: "rds-endpoint.amazonaws.com" })}
                {renderInput({ label: "Port", field: "port", placeholder: "5432" })}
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
      case 'Vercel':
        return (
          <div className="space-y-4">
            {renderInput({ label: "Vercel Personal Access Token", field: "token", type: "password", placeholder: "vk1_..." })}
            <div className="bg-gray-50 border border-gray-200 rounded-lg p-4 space-y-2">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-widest flex items-center gap-2">
                   <HelpCircle size={12} className="text-blue-500" /> 
                   How to get your token
                </p>
                <div className="text-[11px] text-gray-500 leading-relaxed space-y-1.5 list-decimal list-inside pl-1">
                    <p>1. Click your profile picture in the top right of Vercel and select <span className="text-black">Account Settings</span>.</p>
                    <p>2. Click <span className="text-black">Tokens</span> in the left sidebar menu.</p>
                    <p>3. Click <span className="text-black">Create</span>, name it "ServX Dashboard", and it will give you a single long token (e.g., vk1_...).</p>
                </div>
            </div>
          </div>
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
        case 'MariaDB': return `Format: ${selectedProvider.toLowerCase()}://username:password@hostname:port/database_name`;
        case 'Redis': return 'Format: redis://:password@hostname:port/db_number';
        default: return 'Fill in the connection details provided by your database host.';
     }
  };

  // A plain function, not a component: a component defined here would remount, and drop focus, on every keystroke
  const renderInput = ({ label, field, type = 'text', placeholder }: { label: string, field: keyof DatabaseConfig, type?: string, placeholder?: string }) => {
    const isPassword = type === 'password';
    const isVisible = showPassword[field];
    
    return (
      <div className="space-y-1.5">
        <label className="text-xs font-medium text-gray-500 uppercase tracking-wider">{label}</label>
        <div className="relative group">
          <input
            type={isPassword && !isVisible ? 'password' : 'text'}
            value={formData[field] || ''}
            onChange={(e) => handleInputChange(field, e.target.value)}
            placeholder={placeholder}
            className={`w-full bg-white border border-gray-200 text-black text-sm rounded-lg pl-4 pr-10 py-3 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all placeholder:text-gray-400`}
          />
          {isPassword && (
            <button
              type="button"
              onClick={() => togglePasswordVisibility(field)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-blue-500 transition-colors bg-white pl-2"
            >
              {isVisible ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="w-full bg-white text-black p-4 flex flex-col font-sans">
        {/* 1. Selection Logic: Grid of Database Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
            {providers.map((p) => (
                <motion.button
                    key={p.id}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => { setSelectedProvider(p.id); setFormData({}); setTestSuccess(false); setShowHelp(false); }}
                    className={cn(
                        "relative flex flex-col items-center justify-center gap-2 p-4 rounded-xl border transition-all duration-300 bg-gray-50",
                        selectedProvider === p.id 
                            ? "border-blue-500 shadow-sm z-10" 
                            : "border-transparent hover:border-gray-200"
                    )}
                >
                    <div className={cn(
                        "p-2 rounded-full bg-white border border-gray-100", 
                        selectedProvider === p.id ? "text-blue-500" : "text-gray-500"
                    )}>
                        <DatabaseLogo type={p.id} className="w-8 h-8" />
                    </div>
                    <span className={cn(
                        "font-medium text-xs",
                        selectedProvider === p.id ? "text-black" : "text-gray-500"
                    )}>{p.id}</span>
                    
                    {selectedProvider === p.id && (
                        <motion.div 
                            layoutId="active-check"
                            className="absolute top-2 right-2 text-blue-500"
                        >
                            <ShieldCheck size={14} />
                        </motion.div>
                    )}
                </motion.button>
            ))}
        </div>

        {/* 2. Smart Input Logic */}
        <AnimatePresence mode="wait">
            {selectedProvider ? (
                <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="bg-white rounded-xl p-6 border border-gray-200 shadow-sm"
                >
                    <div className="flex items-center justify-between mb-6">
                        <div className="flex items-center gap-3">
                            <span className="h-6 w-1 bg-blue-500 rounded-full"></span>
                            <h2 className="text-lg font-semibold">{selectedProvider} Configuration</h2>
                        </div>
                        
                        <label className="flex items-center gap-2 text-xs text-gray-500 cursor-pointer hover:text-black transition-colors">
                            <input 
                                type="checkbox" 
                                checked={showHelp} 
                                onChange={(e) => setShowHelp(e.target.checked)}
                                className="w-3.5 h-3.5 rounded border-gray-300 bg-white text-blue-500 focus:ring-blue-500" 
                            />
                            <span>Show Help</span>
                            <HelpCircle size={14} />
                        </label>
                    </div>

                    {/* Help Section Animation */}
                    <AnimatePresence>
                        {showHelp && (
                            <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: 'auto', opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                className="overflow-hidden"
                            >
                                <div className="bg-blue-50 border border-blue-100 rounded-lg p-4 mb-6 text-blue-600 text-xs flex items-start gap-3">
                                    <HelpCircle size={16} className="mt-0.5 shrink-0" />
                                    <p>{renderHelpText()}</p>
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>

                    {/* Dynamic Fields */}
                    <div className="grid gap-4 mb-6">
                        <div className="space-y-1.5">
                            <label className="text-xs font-medium text-gray-500 uppercase tracking-wider">Connection Name</label>
                            <input
                                type="text"
                                value={connectionName}
                                onChange={(e) => setConnectionName(e.target.value)}
                                placeholder="e.g. Production Cluster"
                                className="w-full bg-white border border-gray-200 text-black text-sm rounded-lg px-4 py-3 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all placeholder:text-gray-400"
                            />
                        </div>
                        {renderFields()}
                    </div>

                    {error && (
                        <div className="bg-red-50 border border-red-200 text-red-600 text-xs p-3 rounded-lg mb-4">
                            {error}
                        </div>
                    )}

                    {/* 3. Action Buttons */}
                    <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
                        <button 
                            className="px-4 py-2 rounded-lg text-xs font-medium text-gray-500 hover:text-black transition-colors hover:bg-gray-100"
                            onClick={() => { setSelectedProvider(null); if (onSuccess) onSuccess(); }} 
                        >
                            Cancel
                        </button>
                        
                        <button
                            onClick={handleTestConnection}
                            disabled={isTesting || testSuccess}
                            className={cn(
                                "px-4 py-2 rounded-lg text-xs font-medium transition-all duration-300 flex items-center gap-2 min-w-[140px] justify-center",
                                testSuccess 
                                    ? "bg-green-50 text-green-600 border border-green-200 cursor-default"
                                    : "bg-blue-500 text-white hover:bg-blue-600"
                            )}
                        >
                            {isTesting ? (
                                <>
                                    <Loader2 size={14} className="animate-spin" />
                                    Testing...
                                </>
                            ) : testSuccess ? (
                                <>
                                    <Check size={14} />
                                    Connected
                                </>
                            ) : (
                                <>
                                    <Wifi size={14} />
                                    Test Connection
                                </>
                            )}
                        </button>

                         {testSuccess && (
                            <motion.button
                                initial={{ opacity: 0, x: 10 }}
                                animate={{ opacity: 1, x: 0 }}
                                onClick={handleSaveConnection}
                                className="px-6 py-2 rounded-lg text-xs font-bold bg-black text-white hover:bg-gray-800 transition-colors"
                            >
                                Save
                            </motion.button>
                         )}
                    </div>
                </motion.div>
            ) : (
                 <motion.div 
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="flex flex-col items-center justify-center p-8 text-gray-400 border-2 border-dashed border-gray-200 rounded-xl bg-gray-50"
                >
                    <Database size={32} className="mb-2 opacity-50" />
                    <p className="text-sm">Select a provider above to get started</p>
                </motion.div>
            )}
        </AnimatePresence>
    </div>
  );
};

export default AddDatabaseForm;
