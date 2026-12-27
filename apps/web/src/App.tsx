import React, { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes, Navigate } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "next-themes";
import { MotionConfig } from "framer-motion";
import Landing from "./features/auth/Landing";
import { AuthProvider } from "@/contexts/AuthContext";
import { RequireAuth } from "./features/auth/RequireAuth";
import DashboardLayout from "@/components/DashboardLayout";
import ApprovalDrawer from "./features/auth/ApprovalDrawer";

// ---------------------------------------------------------------------------
// Lazy-loaded pages/features — each becomes its own JS chunk loaded on demand
// ---------------------------------------------------------------------------
const Index            = lazy(() => import("./pages/Index"));
const Databases        = lazy(() => import("./features/databases"));
const GitHub           = lazy(() => import("./features/github"));
const HostingRender    = lazy(() => import("./features/hosting"));
const Uptime           = lazy(() => import("./features/uptime"));
const Backups          = lazy(() => import("./features/backups"));
const Packages         = lazy(() => import("./features/packages"));
const ProfileSettings  = lazy(() => import("./pages/ProfileSettings"));
const AutoMedic        = lazy(() => import("./pages/AutoMedic"));
const Operations       = lazy(() => import("./features/operations"));
const NotFound         = lazy(() => import("./pages/NotFound"));
const AuthPage         = lazy(() => import("./features/auth"));
const Bridge           = lazy(() => import("./features/auth/Bridge"));
const Onboarding       = lazy(() => import("./features/auth/Onboarding"));
const DeviceOnboarding = lazy(() => import("./features/auth/DeviceOnboarding"));
const Administrator    = lazy(() => import("./features/admin"));
const AuthCallback     = lazy(() => import("./features/auth/AuthCallback"));
const AttackPath       = lazy(() => import("./pages/AttackPath"));
const ComingSoon       = lazy(() => import("./pages/ComingSoon"));
const ExposureAnalysis = lazy(() => import("./pages/ExposureAnalysis"));
const Emails           = lazy(() => import("./features/emails"));
const Privacy          = lazy(() => import("./pages/Privacy"));
const Terms            = lazy(() => import("./pages/Terms"));
const SdkTest          = lazy(() => import("./pages/SdkTest"));

// ---------------------------------------------------------------------------
// QueryClient — cached for 60 s, no refetch-on-focus, max 1 retry on failure
// ---------------------------------------------------------------------------
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,           // stay fresh 60 s → no redundant refetches on nav
      gcTime: 5 * 60_000,          // keep unused cache for 5 min
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

// Full-screen fallback shown while a lazy chunk downloads
const PageLoader = () => (
  <div className="flex h-[100dvh] w-full items-center justify-center bg-background" role="status" aria-live="polite">
    <div className="flex flex-col items-center gap-3">
      <svg viewBox="0 0 48 12" className="h-3 w-12 text-foreground" aria-hidden>
        <line x1="0" y1="6" x2="48" y2="6" stroke="currentColor" strokeWidth="1.5" strokeDasharray="48" className="animate-[draw-line_1.1s_cubic-bezier(0.16,1,0.3,1)_infinite]" style={{ ["--len" as string]: 48 }} />
      </svg>
      <span className="label-caps text-muted-foreground">Loading</span>
    </div>
  </div>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
  {/* framer-motion animates in JS, out of reach of the CSS reduced-motion rule: honour the setting here */}
  <MotionConfig reducedMotion="user">
    <ThemeProvider attribute="class" storageKey="servx-theme" defaultTheme="system" enableSystem disableTransitionOnChange>
    <TooltipProvider>
      <BrowserRouter>
          <Toaster />
          <AuthProvider>
            <ApprovalDrawer />
            <Suspense fallback={<PageLoader />}>
              <Routes>
                {/* Public Routes */}
                <Route path="/"                element={<Landing />} />
                <Route path="/auth"            element={<AuthPage />} />
                <Route path="/privacy"         element={<Privacy />} />
                <Route path="/terms"           element={<Terms />} />
                <Route path="/auth/v1/callback" element={<AuthCallback />} />
                {/* A fake shop for trying the SDK: never in production */}
                {import.meta.env.DEV && <Route path="/sdk-test" element={<SdkTest />} />}

                {/* Protected routes — share the persistent Sidebar via DashboardLayout */}
                <Route
                  element={
                    <RequireAuth>
                      <DashboardLayout />
                    </RequireAuth>
                  }
                >
                  <Route path="/dashboard"            element={<Index />} />
                  <Route path="/databases"            element={<Databases />} />
                  <Route path="/backups"              element={<Backups />} />
                  <Route path="/github"               element={<GitHub />} />
                  <Route path="/hosting/:providerId/:connectionId?"  element={<HostingRender />} />
                  <Route path="/uptime"               element={<Uptime />} />
                  <Route path="/auto-medic"           element={<AutoMedic />} />
                  <Route path="/operations"           element={<Operations />} />
                  <Route path="/admin"                element={<Administrator />} />
                  <Route path="/packages"             element={<Packages />} />
                  <Route path="/attack"               element={<AttackPath />} />
                  <Route path="/attack-paths"         element={<Navigate to="/attack" replace />} />
                  <Route path="/exposure"             element={<ExposureAnalysis />} />
                  <Route path="/scenarios"            element={<ComingSoon />} />
                  <Route path="/emails"               element={<Emails />} />
                  <Route path="/reports"              element={<ComingSoon />} />
                  <Route path="/settings" element={<ProfileSettings />} />
                </Route>

                {/* Protected routes without sidebar */}
                <Route
                  path="/mobile"
                  element={
                    <RequireAuth>
                      <DeviceOnboarding />
                    </RequireAuth>
                  }
                />
                <Route
                  path="/onboarding"
                  element={
                    <RequireAuth>
                      <Onboarding />
                    </RequireAuth>
                  }
                />
                {/* Requires Auth but allows no GitHub link */}
                <Route
                  path="/bridge"
                  element={
                    <RequireAuth requireGitHub={false}>
                      <Bridge />
                    </RequireAuth>
                  }
                />

                {/* Catch-all */}
                <Route path="*" element={<NotFound />} />
              </Routes>
            </Suspense>
          </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
    </ThemeProvider>
  </MotionConfig>
  </QueryClientProvider>
);

export default App;
