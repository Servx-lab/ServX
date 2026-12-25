import { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export interface Target {
    id: string;
    label: string;
    /** Targets with the same group stand together under this heading. */
    group?: string;
}

interface TargetSelectProps {
    label: string;
    options: Target[];
    value: string;
    onChange: (id: string) => void;
    placeholder: string;
    disabled?: boolean;
    /** What the closed field shows in place of the placeholder, for example while loading. */
    children?: React.ReactNode;
}

/** A list to pick from, with a search field: an account can have hundreds of repositories. */
export const TargetSelect = ({ label, options, value, onChange, placeholder, disabled, children }: TargetSelectProps) => {
    const [open, setOpen] = useState(false);
    const selected = options.find((o) => o.id === value);
    const groups = [...new Set(options.map((o) => o.group))];

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    disabled={disabled}
                    aria-label={`${label}: ${selected?.label ?? 'nothing selected'}`}
                    className={cn(
                        'flex h-10 w-full min-w-0 items-center justify-between gap-2 rounded-md border bg-card px-3 text-left text-sm transition-colors',
                        'hover:border-line-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
                        open ? 'border-foreground' : 'border-input',
                        !selected && 'text-muted-foreground',
                    )}
                >
                    {children || <span className="truncate">{selected?.label ?? placeholder}</span>}
                    <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] p-0">
                {/* By name only: the ids would match too */}
                <Command filter={(_, search, names) => (names?.[0]?.toLowerCase().includes(search.trim().toLowerCase()) ? 1 : 0)}>
                    <CommandInput placeholder="Search…" aria-label={`Search: ${label}`} />
                    <CommandList className="max-h-[240px]">
                        <CommandEmpty>No matches found</CommandEmpty>
                        {groups.map((group) => (
                            <CommandGroup key={group ?? ''} heading={group}>
                                {options.filter((o) => o.group === group).map((o) => (
                                    <CommandItem
                                        key={o.id}
                                        value={o.id}
                                        keywords={[o.label]}
                                        onSelect={() => {
                                            onChange(o.id);
                                            setOpen(false);
                                        }}
                                        className="gap-2"
                                    >
                                        <Check className={cn('h-4 w-4 shrink-0', o.id !== value && 'invisible')} />
                                        <span className="truncate">{o.label}</span>
                                    </CommandItem>
                                ))}
                            </CommandGroup>
                        ))}
                    </CommandList>
                </Command>
            </PopoverContent>
        </Popover>
    );
};
