import { useLocation } from "react-router-dom";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import ServXLogo from "@/components/ServXLogo";

/** Standalone 404, outside the console shell. */
const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <main className="flex min-h-screen flex-col px-5 py-6 text-foreground md:px-10 md:py-8">
      <a href="/" aria-label="ServX home" className="self-start rounded-full">
        <ServXLogo size="sm" wordmark />
      </a>
      <div className="m-auto w-full max-w-3xl py-16">
        <h1 className="display text-[clamp(2.75rem,8vw,6rem)]">Page not found</h1>
        <p className="mt-6 text-lg leading-relaxed text-muted-foreground">
          Nothing is plugged in at{" "}
          <code className="break-all rounded-lg bg-secondary px-2 py-1 font-mono text-[15px] text-foreground">{location.pathname}</code>
        </p>
        <Button asChild size="lg" className="mt-9">
          <a href="/">Back to home</a>
        </Button>
      </div>
    </main>
  );
};

export default NotFound;
