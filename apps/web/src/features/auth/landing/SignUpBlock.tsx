import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { useToast } from "@/components/ui/use-toast";
import { cn } from "@/lib/utils";
import { SocialButton } from "@/components/vendor/boardui/social-button";

/**
 * The working sign-up / sign-in form, on the landing page and at /auth. Both set it on the night sheet.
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
        <SocialButton brand="github" disabled={busy} onClick={() => oauth("github")} aria-label="Continue with GitHub">
          GitHub
        </SocialButton>
        <SocialButton brand="google" disabled={busy} onClick={() => oauth("google")} aria-label="Continue with Google">
          Google
        </SocialButton>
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
            <Checkbox
              id={id("terms")}
              checked={agree}
              onCheckedChange={(value) => {
                const on = value === true;
                setAgree(on);
                if (on) setAgreeMissing(false);
              }}
              aria-invalid={agreeMissing}
              aria-describedby={agreeMissing ? id("terms-error") : undefined}
              className="mt-0.5 rounded-[4px]"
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
        <Button type="submit" size="lg" disabled={busy} className="w-full rounded-full font-semibold hover:bg-ring">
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
