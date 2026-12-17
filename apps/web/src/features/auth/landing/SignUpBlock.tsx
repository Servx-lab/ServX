import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff, Github } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";

export const GoogleIcon = ({ className = "h-4 w-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4" />
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05" />
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
  </svg>
);

/**
 * The working sign-up / sign-in form, set into the sheet's title block.
 * Same Supabase calls the old landing form made; nothing new on the server.
 */
export function SignUpBlock({
  className,
  idPrefix = "hero",
  defaultSignIn = false,
}: {
  className?: string;
  idPrefix?: string;
  defaultSignIn?: boolean;
}) {
  const { signInWithGitHub, signInWithGoogle } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [signIn, setSignIn] = useState(defaultSignIn);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agree, setAgree] = useState(false);
  const [agreeMissing, setAgreeMissing] = useState(false);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!signIn && !agree) {
      setAgreeMissing(true);
      return;
    }
    setBusy(true);
    try {
      if (signIn) {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { full_name: email.split("@")[0] } },
        });
        if (error) throw error;
        toast({ title: "Account created", description: "If we asked you to confirm your email, check your inbox." });
      }
      navigate("/dashboard");
    } catch (err: any) {
      toast({ variant: "destructive", title: signIn ? "Could not sign in" : "Could not create the account", description: err?.message || "Something went wrong. Try again." });
    } finally {
      setBusy(false);
    }
  };

  const oauth = async (provider: "github" | "google") => {
    setBusy(true);
    try {
      await (provider === "github" ? signInWithGitHub() : signInWithGoogle());
    } catch (err: any) {
      toast({ variant: "destructive", title: "Could not sign in", description: err?.message || `Could not reach ${provider === "github" ? "GitHub" : "Google"}.` });
      setBusy(false);
    }
  };

  const id = (n: string) => `${idPrefix}-${n}`;

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <div>
        <h2 className="font-display text-xl font-bold leading-tight tracking-[-0.01em] [font-stretch:108%]">
          {signIn ? "Sign in to ServX" : "Create your free account"}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {signIn ? "Welcome back." : "No card needed. Connect your first system in a minute."}
        </p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => oauth("github")}>
          <Github /> GitHub
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => oauth("google")}>
          <GoogleIcon /> Google
        </Button>
      </div>

      <div className="flex items-center gap-3 text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        <span className="label-caps">or email</span>
        <span className="h-px flex-1 bg-border" />
      </div>

      <form onSubmit={submit} className="flex flex-col gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor={id("email")}>Email</Label>
          <Input id={id("email")} type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={id("password")}>Password</Label>
          <div className="relative">
            <Input
              id={id("password")}
              type={show ? "text" : "password"}
              autoComplete={signIn ? "current-password" : "new-password"}
              required
              minLength={signIn ? undefined : 6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="pr-10"
            />
            <button
              type="button"
              onClick={() => setShow((v) => !v)}
              className="absolute right-1 top-1 grid h-8 w-8 place-items-center rounded-sm text-muted-foreground hover:text-foreground"
              aria-label={show ? "Hide password" : "Show password"}
            >
              {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
        </div>
        {!signIn && (
          <label htmlFor={id("terms")} className="flex items-start gap-2 text-[13px] leading-snug text-muted-foreground">
            <input
              id={id("terms")}
              type="checkbox"
              checked={agree}
              onChange={(e) => {
                setAgree(e.target.checked);
                if (e.target.checked) setAgreeMissing(false);
              }}
              aria-invalid={agreeMissing}
              aria-describedby={agreeMissing ? id("terms-error") : undefined}
              className="mt-0.5 h-4 w-4 accent-[hsl(var(--foreground))]"
            />
            <span>
              I agree to the{" "}
              <Link to="/terms" className="text-foreground underline decoration-line-strong underline-offset-4">Terms</Link>{" "}
              and{" "}
              <Link to="/privacy" className="text-foreground underline decoration-line-strong underline-offset-4">Privacy Policy</Link>.
            </span>
          </label>
        )}
        {!signIn && agreeMissing && (
          <p id={id("terms-error")} role="alert" className="-mt-1 text-[13px] font-medium text-redline">
            Tick the box to agree to the Terms and Privacy Policy, then create your account.
          </p>
        )}
        <Button type="submit" size="lg" disabled={busy} className="w-full">
          {busy ? "Working…" : signIn ? "Sign in" : "Create account"}
        </Button>
      </form>

      <p className="text-[13px] text-muted-foreground">
        {signIn ? "New to ServX? " : "Already have an account? "}
        <button type="button" onClick={() => setSignIn((v) => !v)} className="font-medium text-foreground underline decoration-line-strong underline-offset-4 hover:decoration-foreground">
          {signIn ? "Create an account" : "Sign in"}
        </button>
      </p>
    </div>
  );
}
