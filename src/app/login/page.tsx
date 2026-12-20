"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { modelCounts } from "@/lib/registry";
import { AppErrorBoundary } from "@/components/AppErrorBoundary";

/**
 * Google sign-in via Supabase OAuth.
 *
 * Opens Google's consent screen and returns to /auth/callback, which exchanges
 * the code for a session cookie. Nothing about the user is stored client-side.
 */
export default function LoginPage() {
  // useSearchParams needs a Suspense boundary or the whole route opts out of
  // static prerendering. The fallback must render the page shell — with
  // `fallback={null}` the server HTML was empty, so a slow or blocked script
  // bundle left a completely blank screen at exactly the moment people try to
  // sign in.
  return (
    <AppErrorBoundary>
      <Suspense fallback={<LoginShell>Loading sign-in…</LoginShell>}>
        <LoginForm />
      </Suspense>
    </AppErrorBoundary>
  );
}

function LoginForm() {
  const params = useSearchParams();
  const next = params.get("next") ?? "/dashboard";
  // The callback redirects here with ?error=auth_failed&detail=… on a failed
  // exchange. The page used to ignore both, so a failed sign-in looked exactly
  // like a blank page with no explanation.
  const oauthDetail = params.get("detail");
  const oauthError = params.get("error");
  const [busy, setBusy] = useState<"google" | "email" | null>(null);
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(
    oauthDetail ?? (oauthError ? "Sign-in failed. Please try again." : null)
  );

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  async function signInWithGoogle() {
    setBusy("google");
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error) {
      setError(error.message);
      setBusy(null);
    }
  }

  async function signInWithEmail(e: React.FormEvent) {
    e.preventDefault();
    setBusy("email");
    setError(null);
    const supabase = createClient();
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error) setError(error.message);
    else setSent(true);
    setBusy(null);
  }

  return (
    <main className="a2e-auth-shell grid min-h-screen min-h-[100dvh] w-full md:grid-cols-2">
      <div className="mx-auto flex w-full max-w-sm flex-col justify-center gap-6 px-6 py-12">
      <div className="space-y-1 text-center">
        <h1 className="text-2xl font-semibold">Sign in to A2E Flow</h1>
        <p className="text-xs text-mute">Sign in to open your canvas and sync workflows across devices. Want to explore first? The simulated demo is open without an account.</p>
      </div>

      <button
        onClick={signInWithGoogle}
        disabled={busy !== null}
        className="flex h-11 items-center justify-center gap-3 rounded-lg border border-line bg-panel px-4 text-sm font-medium shadow-sm transition hover:border-accent/40 hover:bg-panel2 disabled:opacity-50"
      >
        <GoogleMark />
        {busy === "google" ? "Redirecting…" : "Continue with Google"}
      </button>

      <div className="flex items-center gap-3 text-xs text-mute">
        <span className="h-px flex-1 bg-line" />
        or
        <span className="h-px flex-1 bg-line" />
      </div>

      {sent ? (
        <p className="a2e-card-soft p-3 text-center text-xs">
          Check your inbox for a sign-in link.
        </p>
      ) : (
        <form onSubmit={signInWithEmail} className="space-y-2">
          <input
            type="email"
            required
            id="sign-in-email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label="Email address"
            placeholder="you@example.com"
            className="a2e-field !h-11 !px-3 text-sm"
          />
          <button
            type="submit"
            disabled={busy !== null}
            className="h-11 w-full rounded-lg border border-line bg-panel px-4 text-sm font-medium transition hover:border-accent/40 hover:bg-panel2 disabled:opacity-50"
          >
            {busy === "email" ? "Sending…" : "Email me a sign-in link"}
          </button>
        </form>
      )}

      {error && <p id="sign-in-error" role="alert" className="text-center text-xs text-red-400">{error}</p>}
      </div>
      <LoginPreview />
    </main>
  );
}

/** Page shell shown before the form hydrates — the page must never render empty. */
function LoginShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="a2e-auth-shell grid min-h-screen min-h-[100dvh] w-full md:grid-cols-2">
      <div className="mx-auto flex w-full max-w-sm flex-col justify-center gap-6 px-6 py-12">
        <div className="space-y-1 text-center">
          <h1 className="text-2xl font-semibold">Sign in to A2E Flow</h1>
          <p className="text-xs text-mute">Sign in to open your canvas and sync workflows across devices. Want to explore first? The simulated demo is open without an account.</p>
        </div>
        {children}
      </div>
      <LoginPreview />
    </main>
  );
}

const LOGIN_CSS = `
@keyframes login-float-a { 0% { transform: translateY(0); } 100% { transform: translateY(-10px); } }
@keyframes login-float-b { 0% { transform: translateY(-8px); } 100% { transform: translateY(4px); } }
@keyframes login-flow { to { stroke-dashoffset: -220; } }
@keyframes login-glow { 0%, 100% { opacity: 0.35; } 50% { opacity: 0.8; } }
.login-wire { stroke-dasharray: 7 9; animation: login-flow 3.2s linear infinite; }
`;

/**
 * The right half: a miniature canvas wiring itself, in motion. The first screen
 * should say what the product IS before asking anyone to authenticate.
 */
function LoginPreview() {
  return (
    <div className="relative hidden overflow-hidden border-l border-line bg-panel md:block">
      <style>{LOGIN_CSS}</style>
      <div
        aria-hidden
        className="absolute inset-0"
        style={{ background: "radial-gradient(ellipse at 70% 20%, rgba(139,92,246,0.18), transparent 60%), radial-gradient(ellipse at 20% 85%, rgba(34,211,238,0.12), transparent 55%)" }}
      />
      <div className="relative z-10 flex h-full flex-col items-center justify-center gap-10 px-10">
        <div className="max-w-xs text-center">
          <h2 className="text-xl font-semibold">Compatible AI APIs. One visual canvas.</h2>
          <p className="mt-2 text-xs leading-relaxed text-mute">
            Wire prompts, images and videos through {modelCounts().total} models — price every run before
            you spend, and keep every result in one place.
          </p>
        </div>
        <svg viewBox="0 0 420 190" className="w-full max-w-md" aria-hidden>
          {/* wires first, nodes on top */}
          <path className="login-wire" d="M118 58 C160 58 170 95 208 95" fill="none" stroke="#34d399" strokeWidth="2" opacity="0.7" />
          <path className="login-wire" d="M118 132 C160 132 170 95 208 95" fill="none" stroke="#a78bfa" strokeWidth="2" opacity="0.7" style={{ animationDelay: "0.7s" }} />
          <path className="login-wire" d="M312 95 C345 95 350 95 372 95" fill="none" stroke="#f472b6" strokeWidth="2" opacity="0.7" style={{ animationDelay: "1.2s" }} />
          <g style={{ animation: "login-float-a 4.5s ease-in-out infinite alternate" }}>
            <rect x="18" y="36" width="100" height="44" rx="12" fill="#171b24" stroke="#252a37" />
            <text x="34" y="63" fill="#e8ebf3" fontSize="12" fontFamily="inherit">Prompt</text>
            <circle cx="118" cy="58" r="4" fill="#34d399" />
          </g>
          <g style={{ animation: "login-float-b 5.2s ease-in-out infinite alternate" }}>
            <rect x="18" y="110" width="100" height="44" rx="12" fill="#171b24" stroke="#252a37" />
            <text x="34" y="137" fill="#e8ebf3" fontSize="12" fontFamily="inherit">Image set</text>
            <circle cx="118" cy="132" r="4" fill="#a78bfa" />
          </g>
          <g style={{ animation: "login-float-a 5.8s ease-in-out infinite alternate-reverse" }}>
            <rect x="208" y="67" width="104" height="56" rx="14" fill="#171b24" stroke="#8b5cf6" strokeWidth="1.5" />
            <text x="226" y="92" fill="#e8ebf3" fontSize="12" fontFamily="inherit">A2E Image</text>
            <text x="226" y="108" fill="#8a93a8" fontSize="9" fontFamily="inherit">Z-Image · v3</text>
            <circle cx="208" cy="95" r="4" fill="#34d399" />
            <circle cx="312" cy="95" r="4" fill="#f472b6" />
          </g>
          <g style={{ animation: "login-float-b 4.8s ease-in-out infinite alternate-reverse" }}>
            <rect x="330" y="72" width="72" height="46" rx="12" fill="#171b24" stroke="#252a37" />
            <text x="346" y="99" fill="#e8ebf3" fontSize="12" fontFamily="inherit">Preview</text>
            <circle cx="372" cy="95" r="3" fill="#f472b6" />
            <circle cx="330" cy="95" r="4" fill="#f472b6" />
          </g>
          <circle cx="164" cy="95" r="3" fill="#8b5cf6" style={{ animation: "login-glow 2.4s ease-in-out infinite" }} />
        </svg>
        <p className="text-[10px] uppercase tracking-wider text-mute">
          Sign in required for your canvas · simulated demo available without an account
        </p>
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.6 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.2 17.6 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.1 24.6c0-1.6-.1-2.8-.4-4.1H24v7.8h12.5c-.3 2.1-1.6 5.2-4.6 7.3l7.6 5.9c4.4-4.1 6.6-10.1 6.6-16.9z" />
      <path fill="#FBBC05" d="M10.4 28.7a14.4 14.4 0 0 1 0-9.4l-7.8-6.1a24 24 0 0 0 0 21.6l7.8-6.1z" />
      <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2 1.4-4.7 2.4-8.3 2.4-6.4 0-11.7-3.7-13.6-8.9l-7.8 6.1C6.5 42.6 14.6 48 24 48z" />
    </svg>
  );
}
