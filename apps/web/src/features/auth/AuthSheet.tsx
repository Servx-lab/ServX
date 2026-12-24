import * as React from "react";
import ServXLogo from "@/components/ServXLogo";
import { ThemeToggle } from "@/components/kit";
import { cn } from "@/lib/utils";

/**
 * Standalone auth screens (no dock): one panel in the middle of the page, with a headline like the landing page's.
 */
export function AuthSheet({
  title,
  subtitle,
  icon,
  alert = false,
  children,
  width = "max-w-lg",
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Optional mark above the title. */
  icon?: React.ReactNode;
  /** Turns the mark red: the screen is reporting a refusal. */
  alert?: boolean;
  children: React.ReactNode;
  width?: string;
}) {
  return (
    <div className="flex min-h-[100dvh] w-full flex-col text-foreground">
      <header className="flex items-center justify-between px-4 py-4 md:px-8">
        <ServXLogo size="sm" wordmark className="items-start" />
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-start justify-center px-4 pb-12 pt-4 md:items-center md:pt-0">
        <div className={cn("w-full animate-rise-in", width)}>
          <div className="min-w-0 overflow-clip rounded-3xl border bg-card">
            <div className="px-5 pb-1 pt-6 md:px-6 md:pt-7">
              {icon && (
                <span
                  className={cn(
                    "mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-brand/10 text-brand [&>svg]:h-6 [&>svg]:w-6",
                    alert && "bg-redline/10 text-redline",
                  )}
                >
                  {icon}
                </span>
              )}
              <div className="min-w-0">
                <h1 className="display text-3xl md:text-4xl">
                  {title}
                </h1>
                {subtitle && <p className="mt-3 max-w-[60ch] text-[15px] leading-relaxed text-muted-foreground">{subtitle}</p>}
              </div>
            </div>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

/** Label and value rows. */
export function KeyRows({
  rows,
  className,
}: {
  rows: { k: string; v: React.ReactNode; plain?: boolean }[];
  className?: string;
}) {
  return (
    <dl className={cn("divide-y rounded-2xl bg-secondary/60 px-4", className)}>
      {rows.map((r) => (
        <div key={r.k} className="grid grid-cols-[104px_minmax(0,1fr)] items-baseline gap-3 py-3">
          <dt className="label">{r.k}</dt>
          <dd className={cn("min-w-0 break-words text-foreground", r.plain ? "text-sm" : "break-all text-[13px]")}>{r.v}</dd>
        </div>
      ))}
    </dl>
  );
}
