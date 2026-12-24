import { useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Caps } from "@/components/drawing";
import ServXLogo from "@/components/ServXLogo";

/** Standalone 404, outside the console shell: an empty drawing sheet with a link home. */
const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-8 bg-background px-5 py-10 text-foreground">
      <a href="/" aria-label="ServX home">
        <ServXLogo size="sm" wordmark />
      </a>

      <div className="w-full max-w-sm overflow-hidden rounded-2xl border bg-card">
        <p aria-hidden className="py-12 text-center font-display text-7xl font-extrabold tracking-[-0.04em] [font-stretch:125%]">404</p>

        <dl className="grid grid-cols-[auto_1fr] border-t text-sm">
          <dt className="border-b border-r px-3 py-2"><Caps>Path</Caps></dt>
          <dd className="min-w-0 break-all border-b px-3 py-2 font-mono text-[12px]">{location.pathname}</dd>
          <dt className="border-r px-3 py-2"><Caps>Result</Caps></dt>
          <dd className="px-3 py-2 font-mono text-[12px]">Not found</dd>
        </dl>
      </div>

      <div className="flex flex-col items-center gap-4 text-center">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] [font-stretch:108%]">Page not found</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">There is no page at this address.</p>
        </div>
        <Button asChild>
          <a href="/">Return to Home</a>
        </Button>
      </div>
    </main>
  );
};

export default NotFound;
