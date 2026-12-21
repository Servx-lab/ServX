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
    <main className="sheet-grid flex min-h-screen flex-col items-center justify-center gap-8 bg-background px-5 py-10 text-foreground">
      <a href="/" aria-label="ServX home">
        <ServXLogo size="sm" wordmark />
      </a>

      <div className="w-full max-w-sm rounded-md border border-line-strong bg-card">
        <svg
          viewBox="0 0 320 200"
          role="img"
          aria-label="An empty drawing sheet with a dashed outline and an unknown dimension"
          className="block w-full p-4 text-line-strong"
        >
          <defs>
            <pattern id="notfound-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
              <line x1="0" y1="0" x2="0" y2="6" stroke="currentColor" strokeWidth="1" />
            </pattern>
          </defs>
          <rect x="20" y="16" width="280" height="140" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="6 4" />
          <polygon points="246,16 300,16 300,70" fill="url(#notfound-hatch)" />
          <text x="160" y="98" textAnchor="middle" fontSize="44" fontWeight="600" className="fill-foreground font-mono">
            404
          </text>
          <g stroke="currentColor" strokeWidth="1">
            <line x1="20" y1="178" x2="300" y2="178" />
            <line x1="20" y1="170" x2="20" y2="186" />
            <line x1="300" y1="170" x2="300" y2="186" />
          </g>
          <rect x="148" y="170" width="24" height="16" className="fill-card" />
          <text x="160" y="182" textAnchor="middle" fontSize="11" className="fill-muted-foreground font-mono">
            ?
          </text>
        </svg>

        <dl className="grid grid-cols-[auto_1fr] border-t border-line-strong text-sm">
          <dt className="border-b border-r px-3 py-2"><Caps>Path</Caps></dt>
          <dd className="min-w-0 break-all border-b px-3 py-2 font-mono text-[12px]">{location.pathname}</dd>
          <dt className="border-r px-3 py-2"><Caps>Result</Caps></dt>
          <dd className="px-3 py-2 font-mono text-[12px]">Not found</dd>
        </dl>
      </div>

      <div className="flex flex-col items-center gap-4 text-center">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-[-0.02em] [font-stretch:108%]">Page not found</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">There is no sheet at this address.</p>
        </div>
        <Button asChild>
          <a href="/">Return to Home</a>
        </Button>
      </div>
    </main>
  );
};

export default NotFound;
