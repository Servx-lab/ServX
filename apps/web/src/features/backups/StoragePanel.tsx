import { useState, type FormEvent } from 'react';
import { KeyRound, Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Panel, Status } from '@/components/drawing';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Keys, Store, StoreKind } from './api';
import { useBackupActions } from './hooks';

export const reasonOf = (err: any): string => err?.response?.data?.message ?? 'ServX could not be reached. Try again in a moment.';

const KINDS: Record<StoreKind, { label: string; endpoint?: { label: string; placeholder: string }; region?: string; help: string }> = {
  s3: { label: 'Amazon S3', region: 'eu-central-1', help: 'Make an access key in IAM for a user that may only use this bucket.' },
  r2: {
    label: 'Cloudflare R2',
    endpoint: { label: 'Account ID or S3 API address', placeholder: 'https://….r2.cloudflarestorage.com' },
    help: 'In Cloudflare, open R2, then “Manage API tokens”, and make one with “Object Read & Write” for this bucket only.',
  },
  b2: {
    label: 'Backblaze B2',
    endpoint: { label: 'Endpoint', placeholder: 's3.us-east-005.backblazeb2.com' },
    help: 'In Backblaze, open “Application Keys” and add one for this bucket only. The endpoint is shown with the bucket.',
  },
  other: { label: 'Another S3 storage', endpoint: { label: 'Endpoint', placeholder: 'https://s3.example.com' }, region: 'us-east-1', help: 'Any storage that speaks the S3 protocol.' },
};

function KeyFields({ id, keys, onChange }: { id: string; keys: Keys; onChange: (keys: Keys) => void }) {
  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-key`}>Access key ID</Label>
        <Input id={`${id}-key`} required autoComplete="off" autoCapitalize="none" spellCheck={false} value={keys.accessKeyId} onChange={(e) => onChange({ ...keys, accessKeyId: e.target.value })} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${id}-secret`}>Secret key</Label>
        <Input id={`${id}-secret`} required type="password" autoComplete="new-password" value={keys.secretAccessKey} onChange={(e) => onChange({ ...keys, secretAccessKey: e.target.value })} />
      </div>
    </>
  );
}

const NO_KEYS: Keys = { accessKeyId: '', secretAccessKey: '' };

function AddStore({ onDone, first }: { onDone: () => void; first: boolean }) {
  const { addStore } = useBackupActions();
  const [kind, setKind] = useState<StoreKind>('r2');
  const [endpoint, setEndpoint] = useState('');
  const [region, setRegion] = useState('');
  const [bucket, setBucket] = useState('');
  const [keys, setKeys] = useState(NO_KEYS);
  const about = KINDS[kind];
  const submit = (event: FormEvent) => {
    event.preventDefault();
    addStore.mutate(
      { kind, bucket, ...keys, ...(about.endpoint && { endpoint }), ...(about.region && { region }) },
      { onSuccess: (store) => { toast.success(`${store.bucket} is connected`, { description: 'ServX wrote a small file there to try it.' }); onDone(); } },
    );
  };
  return (
    <form onSubmit={submit} className="space-y-3" autoComplete="off">
      <div className="space-y-1.5">
        <Label htmlFor="store-kind">Where the backups go</Label>
        <Select value={kind} onValueChange={(value: StoreKind) => { setKind(value); setEndpoint(''); setRegion(''); addStore.reset(); }}>
          <SelectTrigger id="store-kind"><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(KINDS).map(([value, { label }]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {about.endpoint && (
        <div className="space-y-1.5">
          <Label htmlFor="store-endpoint">{about.endpoint.label}</Label>
          <Input id="store-endpoint" required autoCapitalize="none" spellCheck={false} value={endpoint} onChange={(e) => setEndpoint(e.target.value)} placeholder={about.endpoint.placeholder} />
        </div>
      )}
      {about.region && (
        <div className="space-y-1.5">
          <Label htmlFor="store-region">Region</Label>
          <Input id="store-region" required={kind === 's3'} autoCapitalize="none" spellCheck={false} value={region} onChange={(e) => setRegion(e.target.value)} placeholder={about.region} />
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="store-bucket">Bucket</Label>
        <Input id="store-bucket" required autoCapitalize="none" spellCheck={false} value={bucket} onChange={(e) => setBucket(e.target.value)} placeholder="my-backups" />
      </div>
      <KeyFields id="store" keys={keys} onChange={setKeys} />
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        {about.help} It has to write. If it may also read, ServX tests each backup; if it may delete, old ones make room. The key is stored encrypted.
      </p>
      {addStore.isError && <p role="alert" className="text-[13px] text-redline">{reasonOf(addStore.error)}</p>}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={addStore.isPending}>
          {addStore.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          {addStore.isPending ? 'Trying it' : 'Connect'}
        </Button>
        {!first && <Button type="button" variant="outline" onClick={onDone}>Cancel</Button>}
      </div>
    </form>
  );
}

function StoreRow({ store, plans }: { store: Store; plans: number }) {
  const { changeKeys, removeStore } = useBackupActions();
  const [editing, setEditing] = useState(false);
  const [keys, setKeys] = useState(NO_KEYS);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    changeKeys.mutate({ id: store.id, ...keys }, { onSuccess: () => { toast.success('The new key works'); setEditing(false); setKeys(NO_KEYS); } });
  };
  return (
    <li className="border-b py-3 first:pt-0 last:border-b-0 last:pb-0">
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-semibold">{store.bucket}</span>
          <span className="block break-words text-[13px] text-muted-foreground">{store.name} · key …{store.hint}</span>
        </span>
        <Button size="sm" variant="outline" className="px-2" aria-label={`Change the key of ${store.bucket}`} aria-expanded={editing} onClick={() => setEditing(!editing)}>
          <KeyRound className="h-4 w-4" />
        </Button>
        <Button
          size="sm"
          variant="outline"
          aria-label={`Disconnect ${store.bucket}`}
          disabled={removeStore.isPending}
          className="px-2 text-redline hover:border-redline hover:bg-redline/10 hover:text-redline"
          onClick={() => {
            const stops = plans ? ` ${plans === 1 ? 'The backup' : `${plans} backups`} into it will stop.` : '';
            if (window.confirm(`Disconnect ${store.bucket}?${stops} The files stay in your storage.`)) removeStore.mutate(store.id, { onError: (err) => toast.error('Not disconnected', { description: reasonOf(err) }) });
          }}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      {(!store.canRead || !store.canRemove) && (
        <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
          <Status tone="hold" className="mr-1.5">{store.canRead ? 'Keeps all' : 'Not tested'}</Status>
          {!store.canRead && 'This key may not read, so ServX cannot test the backups. '}
          {!store.canRemove && 'Old files cannot be deleted here. Let the storage delete them by its own rule.'}
        </p>
      )}
      {editing && (
        <form onSubmit={submit} className="mt-3 space-y-3 rounded-sm border bg-background p-3" autoComplete="off">
          <KeyFields id={store.id} keys={keys} onChange={setKeys} />
          {changeKeys.isError && <p role="alert" className="text-[13px] text-redline">{reasonOf(changeKeys.error)}</p>}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={changeKeys.isPending}>{changeKeys.isPending ? 'Trying it' : 'Save'}</Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </form>
      )}
    </li>
  );
}

/** The buckets of the user, and the form for another one. */
export function StoragePanel({ stores, plansIn }: { stores: Store[]; plansIn: (id: string) => number }) {
  const [adding, setAdding] = useState(false);
  const first = !stores.length;
  return (
    <Panel title={first ? 'First, your storage' : 'Storage'} description={first ? 'Backups go into a bucket of your own. ServX keeps no copy.' : undefined}>
      {!first && <ul>{stores.map((store) => <StoreRow key={store.id} store={store} plans={plansIn(store.id)} />)}</ul>}
      {first || adding ? (
        <div className={first ? undefined : 'mt-4 border-t pt-4'}><AddStore first={first} onDone={() => setAdding(false)} /></div>
      ) : (
        <Button variant="outline" size="sm" className="mt-4" onClick={() => setAdding(true)}>Add another storage</Button>
      )}
    </Panel>
  );
}
