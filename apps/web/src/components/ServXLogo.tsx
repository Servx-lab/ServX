import React from 'react';
import { cn } from '@/lib/utils';

interface ServXLogoProps {
  /** Show tagline below the logo */
  showTagline?: boolean;
  /** Show the "ServX" wordmark next to the mark */
  wordmark?: boolean;
  /** Size variant */
  size?: 'sm' | 'md' | 'lg';
  /** Optional className for the container */
  className?: string;
}

const MARK = { sm: 'h-7 w-7', md: 'h-12 w-12', lg: 'h-20 w-20' };
const WORD = { sm: 'text-[17px]', md: 'text-2xl', lg: 'text-4xl' };

export const ServXLogo: React.FC<ServXLogoProps> = ({
  showTagline = false,
  wordmark = false,
  size = 'md',
  className = '',
}) => (
  <div className={cn('flex flex-col items-center justify-center', className)}>
    <div className="flex items-center gap-2.5">
      <img src="/Servx.webp" alt={wordmark ? '' : 'ServX'} className={cn(MARK[size], 'select-none rounded-full object-contain dark:ring-1 dark:ring-line-strong')} />
      {wordmark && (
        <span className={cn(WORD[size], 'font-display font-extrabold leading-none tracking-[-0.02em] [font-stretch:112%]')}>
          ServX
        </span>
      )}
    </div>
    {showTagline && <p className="mt-2 text-xs font-medium text-muted-foreground">we're making servers work</p>}
  </div>
);

export default ServXLogo;
