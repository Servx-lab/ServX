import React from 'react';
import { Link, NavLink } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import ServXLogo from './ServXLogo';
import { ThemeToggle } from '@/components/kit';
import { cn } from '@/lib/utils';

interface LegalLayoutProps {
  title: string;
  children: React.ReactNode;
}

const navLink = ({ isActive }: { isActive: boolean }) =>
  cn(
    'rounded-full px-3 py-1.5 text-sm transition-colors duration-150',
    isActive
      ? 'bg-secondary font-semibold text-foreground'
      : 'text-muted-foreground hover:text-foreground',
  );

const footerLink =
  'underline decoration-line-strong underline-offset-4 transition-colors duration-150 hover:decoration-brand hover:text-foreground';

/**
 * A public legal document, read at a 70-character measure. The text itself lives in the page; this only sets it.
 */
const LegalLayout: React.FC<LegalLayoutProps> = ({ title, children }) => (
  <div className="flex min-h-screen flex-col text-foreground">
    <header className="border-b">
      <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-5">
        <Link to="/" aria-label="ServX home" className="rounded-full">
          <ServXLogo wordmark size="sm" />
        </Link>
        <nav aria-label="Legal documents" className="flex items-center gap-1 sm:gap-2">
          <NavLink to="/privacy" className={navLink}>
            Privacy<span className="hidden sm:inline"> Policy</span>
          </NavLink>
          <NavLink to="/terms" className={navLink}>
            Terms<span className="hidden sm:inline"> of Service</span>
          </NavLink>
          <ThemeToggle className="ml-1" />
        </nav>
      </div>
    </header>

    <main className="mx-auto w-full max-w-3xl flex-1 px-3 py-8 sm:px-5 md:py-12">
      <article className="px-1 sm:px-0">
        <header>
          <h1 className="display text-[clamp(2.25rem,6vw,4rem)]">
            {title}
          </h1>
        </header>

        <div
          className={cn(
            'mt-9 text-base leading-7',
            '[&_p]:max-w-[70ch] [&_ul]:max-w-[70ch]',
            '[&_section]:mt-10',
            '[&_h2]:mb-3 [&_h2]:font-display [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:leading-snug [&_h2]:tracking-tight',
            '[&_p+p]:mt-4 [&_ul+p]:mt-4',
            '[&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5',
            '[&_strong]:font-semibold',
            '[&_a]:underline [&_a]:decoration-line-strong [&_a]:underline-offset-4 [&_a:hover]:decoration-brand',
            '[&_p]:[overflow-wrap:anywhere]',
          )}
        >
          {children}
        </div>
      </article>
    </main>

    <footer className="border-t">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-6 text-sm text-muted-foreground sm:px-5">
        <Link to="/" className={cn(footerLink, 'inline-flex items-center gap-1.5')}>
          <ArrowLeft className="h-3.5 w-3.5" /> Back to home
        </Link>
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link to="/privacy" className={footerLink}>Privacy Policy</Link>
          <Link to="/terms" className={footerLink}>Terms of Service</Link>
          <a href="https://github.com/Servx-lab/ServX" target="_blank" rel="noreferrer" className={footerLink}>Source code</a>
          <a href="mailto:servx.lab@gmail.com" className={footerLink}>Contact</a>
        </nav>
        <p className="w-full text-[13px] sm:w-auto">© {new Date().getFullYear()} ServX. Source available.</p>
      </div>
    </footer>
  </div>
);

export default LegalLayout;
