import { Caps } from '@/components/drawing';
import { CopyButton } from '@/components/vendor/arc/copy-button';

/** A command or config line with a copy button, in the code-block style of the drawing set. */
export const CodeLine = ({ label, text, copyLabel }: { label?: string; text: string; copyLabel: string }) => (
    <div className="min-w-0">
        {label && <Caps className="mb-1.5 block">{label}</Caps>}
        <div className="flex items-start gap-2 rounded-sm border bg-secondary p-3">
            <pre className="min-w-0 flex-1 select-all overflow-x-auto whitespace-pre font-mono text-[12px] leading-5">{text}</pre>
            <CopyButton value={text} label={copyLabel} iconOnly variant="plain" className="-m-1 shrink-0" />
        </div>
    </div>
);
