import { ArrowLeft, ArrowRight, BookOpen } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { requireSupabase } from "../supabase";

export default function AuthPage({ mode, initialError = "" }: { mode: "login" | "signup"; initialError?: string }) {
  const [searchParams] = useSearchParams();
  const callbackParams = new URLSearchParams(window.location.hash.slice(1));
  const callbackError = searchParams.get("error_description")
    ?? callbackParams.get("error_description")
    ?? searchParams.get("error")
    ?? callbackParams.get("error");
  const [error, setError] = useState(() => initialError || callbackError || "");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  useEffect(() => {
    if (initialError) setError(initialError);
  }, [initialError]);

  async function continueWithGoogle() {
    setError("");
    setBusy(true);
    try {
      const { error: authError } = await requireSupabase().auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: { prompt: "select_account" },
        },
      });
      if (authError) throw authError;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We couldn't start Google sign-in.");
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-art">
        <Link className="auth-back" to="/"><ArrowLeft size={16} /> Back to VELORA</Link>
        <div className="auth-art__copy"><span className="section-kicker">A home for your next chapter</span><p>“Write the thing you can’t stop thinking about. Someone out there is waiting to read it.”</p><span className="auth-quote-credit">— THE VELORA NOTE</span></div>
        <div className="auth-art__folio"><span>VELORA / AUTHOR'S EDITION</span><BookOpen size={22} /><span>YOUR NEXT<br />CHAPTER</span><i>2026</i></div>
        <span className="auth-art__vertical">INDEPENDENTLY YOURS</span>
      </div>
      <section className="auth-form-panel">
        <div className="auth-heading"><span className="section-kicker">{signup ? "Begin your story" : "Welcome back"}</span><h1>{signup ? <>Make a little<br /><em>room for wonder.</em></> : <>Good to see<br /><em>you again.</em></>}</h1><p>{signup ? "Create your free author account. Your next reader is closer than you think." : "Your reading room is right where you left it."}</p></div>
        <div className="form-stack">
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="button button--google button--wide" type="button" onClick={continueWithGoogle} disabled={busy}>
            <span className="google-mark" aria-hidden="true">G</span>
            {busy ? "Connecting to Google…" : "Continue with Google"}
            {!busy && <ArrowRight size={16} />}
          </button>
        </div>
        <p className="auth-switch">{signup ? "Already have an account?" : "New to VELORA?"} <Link to={signup ? "/login" : "/signup"}>{signup ? "Sign in" : "Create your account"}</Link></p>
        <p className="auth-terms">Continue securely with your Google account. Your email is used to create your VELORA author profile.</p>
      </section>
    </div>
  );
}
