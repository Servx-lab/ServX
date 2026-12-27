import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, Check, ChevronsUpDown, ExternalLink, Loader2 } from 'lucide-react';

import { Status } from '@/components/drawing';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { CopyButton } from '@/components/vendor/arc/copy-button';
import { cn } from '@/lib/utils';
import { compareSettings, getSettingsPlaces } from '../api';
import { guessPair, isWorthALook, missingLines, noteText, placeId, placeName, shortNames, stateOf, summary } from '../compareWords';
import type { SettingsPlaceInfo, SettingsSide } from '../types';

const reasonOf = (error: unknown, otherwise: string) => (error as { response?: { data?: { message?: string } } } | null)?.response?.data?.message ?? otherwise;

const Busy = ({ children }: { children: string }) => (
  <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground" role="status">
    <Loader2 className="h-5 w-5 animate-spin" aria-hidden /> {children}
  </div>
);

/** One of the two places: a service, and on Vercel one of its environments. */
function PlacePicker({ label, places, value, onChange }: { label: string; places: SettingsPlaceInfo[]; value?: SettingsPlaceInfo; onChange: (place: SettingsPlaceInfo) => void }) {
  const [open, setOpen] = useState(false);
  const accounts = [...new Set(places.map((p) => p.account))];
  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" role="combobox" aria-expanded={open} aria-label={value ? `${label}: ${placeName(value)}` : label} className="h-9 w-full min-w-0 justify-between gap-2 px-3 text-[13px]">
          <span className={cn('truncate', !value && 'text-muted-foreground')}>{value ? placeName(value) : 'Choose a service'}</span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-3rem)] p-0">
        <Command filter={(_, search, keywords) => (search.toLowerCase().split(/\s+/).every((word) => keywords?.join(' ').toLowerCase().includes(word)) ? 1 : 0)}>
          <CommandInput placeholder="Search services…" />
          <CommandList>
            <CommandEmpty>No service of that name.</CommandEmpty>
            {accounts.map((account) => (
              <CommandGroup key={account} heading={account}>
                {places.filter((p) => p.account === account).map((p) => (
                  <CommandItem key={placeId(p)} value={placeId(p)} keywords={[placeName(p), account]} onSelect={() => { onChange(p); setOpen(false); }}>
                    <span className="min-w-0 flex-1 break-words">{p.name}{p.environmentName && <span className="text-muted-foreground"> · {p.environmentName}</span>}</span>
                    {value && placeId(value) === placeId(p) && <Check className="h-3.5 w-3.5" aria-hidden />}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/** Which variables are missing or different between two places. Values stay on the server. */
export function SettingsCompare({ connectionId, serviceId }: { connectionId: string; serviceId: string }) {
  const [picked, setPicked] = useState<Partial<Record<SettingsSide, SettingsPlaceInfo>>>({});
  const [all, setAll] = useState(false);

  const list = useQuery({ queryKey: ['hosting', 'settings', 'places'], queryFn: getSettingsPlaces, retry: false, staleTime: 60_000 });
  const places = list.data?.places ?? [];
  const guess = guessPair(places, connectionId, serviceId);
  const left = picked.left ?? guess.left;
  const right = picked.right ?? guess.right;
  const same = !!left && !!right && placeId(left) === placeId(right);
  const ready = !!left && !!right && !same;

  const result = useQuery({
    queryKey: ['hosting', 'settings', 'compare', left && placeId(left), right && placeId(right)],
    queryFn: () => compareSettings(left!, right!),
    enabled: ready,
    retry: false,
    // Always what is set now
    staleTime: 0,
    gcTime: 0,
  });

  if (list.isPending) return <Busy>Looking for your services…</Busy>;
  if (list.error) return <p className="px-6 py-8 text-sm text-redline" role="alert">{reasonOf(list.error, 'Your services could not be loaded.')}</p>;

  const names = ready ? shortNames(left, right) : { left: '', right: '' };
  const rows = result.data?.rows ?? [];
  const look = rows.filter(isWorthALook);
  const shown = all ? rows : look;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid gap-2 border-b px-6 py-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center">
        <PlacePicker label="First" places={places} value={left} onChange={(place) => setPicked({ left: place, right })} />
        <Button variant="ghost" size="icon" className="hidden h-9 w-9 sm:inline-flex" aria-label="Swap" disabled={!left || !right} onClick={() => setPicked({ left: right, right: left })}>
          <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />
        </Button>
        <PlacePicker label="Second" places={places} value={right} onChange={(place) => setPicked({ left, right: place })} />
      </div>

      <div className="min-h-0 flex-1 overflow-auto px-6 py-4">
        {!!list.data?.unread.length && <p className="mb-3 text-[13px] text-hold">These accounts could not be read: {list.data.unread.join(', ')}.</p>}
        {!ready ? (
          <p className="py-8 text-center text-sm text-muted-foreground">{same ? 'Both are the same place. Choose another one.' : 'Choose what to compare with.'}</p>
        ) : result.isFetching ? (
          <Busy>Comparing…</Busy>
        ) : result.error ? (
          <div className="space-y-3 py-4">
            <p className="text-sm text-redline" role="alert">{reasonOf(result.error, 'The variables could not be compared.')}</p>
            <Button variant="outline" size="sm" onClick={() => result.refetch()}>Try again</Button>
          </div>
        ) : result.data ? (
          <>
            <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="min-w-0 flex-1 basis-60 text-[13px] font-medium" role="status">{summary(rows, names)}</p>
              {look.length > 0 && look.length < rows.length && (
                <Button variant="link" size="sm" className="h-auto px-0 py-0.5" onClick={() => setAll(!all)}>{all ? 'Only what differs' : `Show all ${rows.length}`}</Button>
              )}
            </div>
            {result.data.notices.map((n) => <p key={n.side} className="mb-3 text-[13px] text-hold">{names[n.side]}: {n.text}</p>)}

            {(look.length ? shown : rows).length > 0 && (
              <ul className="rounded-sm border">
                {(look.length ? shown : rows).map((row) => {
                  const { tone, word } = stateOf(row, names);
                  return (
                    <li key={row.key} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1.5 border-b px-3 py-2 last:border-b-0">
                      <div className="min-w-0 flex-1 basis-52">
                        <p className="break-all font-mono text-[12px] font-semibold">{row.key}</p>
                        {row.notes.map((note) => <p key={`${note.kind} ${note.side}`} className="mt-0.5 break-words text-[12.5px] text-muted-foreground">{noteText(note, names)}</p>)}
                      </div>
                      <Status tone={tone} className="max-w-full whitespace-normal break-words">{word}</Status>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              {(['left', 'right'] as const).map((side) => {
                const lines = missingLines(rows, side);
                const place = side === 'left' ? left : right;
                return lines ? (
                  <span key={side} className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <CopyButton value={lines} label={`Copy names missing in ${names[side]}`} />
                    {place.consoleUrl && (
                      <a href={place.consoleUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[12.5px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">
                        Open {place.name} <ExternalLink className="h-3 w-3" aria-hidden />
                      </a>
                    )}
                  </span>
                ) : null;
              })}
            </div>
            <p className="mt-3 text-[12px] text-muted-foreground">
              Values are compared on the server and are not sent to this page or stored.
              {result.data.leftOut > 0 && ` ${result.data.leftOut} that the provider sets itself ${result.data.leftOut === 1 ? 'is' : 'are'} left out.`}
            </p>
          </>
        ) : null}
      </div>
    </div>
  );
}
