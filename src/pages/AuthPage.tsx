import { ArrowLeft, ArrowRight, BookOpen, Eye, EyeOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { requireSupabase } from "../supabase";
import type { User } from "../types";

export default function AuthPage({ mode, onAuth }: { mode: "login" | "signup"; onAuth: (user: User) => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [verificationCode, setVerificationCode] = useState("");
  const [verificationSent, setVerificationSent] = useState(false);
  const [notice, setNotice] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const signup = mode === "signup";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    try {
      if (signup && !verificationSent) {
        const { data, error: signupError } = await requireSupabase().auth.signUp({
          email: email.trim(),
          password,
          options: { data: { name: name.trim() }, emailRedirectTo: `${window.location.origin}/signup` },
        });
        if (signupError) throw signupError;
        if (data.session) {
          const { user } = await api.get<{ user: User }>("/api/auth/me");
          onAuth(user);
          navigate(user.role === "admin" ? "/admin" : "/dashboard");
          return;
        }
        setVerificationSent(true);
        setNotice(`We sent a six-digit verification code to ${email}. It expires in 10 minutes.`);
        return;
      }
      if (signup) {
        const { error: verifyError } = await requireSupabase().auth.verifyOtp({
          email: email.trim(),
          token: verificationCode,
          type: "signup",
        });
        if (verifyError) throw verifyError;
        const { user } = await api.get<{ user: User }>("/api/auth/me");
        onAuth(user);
        navigate(user.role === "admin" ? "/admin" : "/dashboard");
        return;
      }
      const { error: loginError } = await requireSupabase().auth.signInWithPassword({ email: email.trim(), password });
      if (loginError) throw loginError;
      const { user } = await api.get<{ user: User }>("/api/auth/me");
      onAuth(user);
      navigate(user.role === "admin" ? "/admin" : "/dashboard");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We couldn't sign you in.");
    } finally {
      setBusy(false);
    }
  }

  async function resendCode() {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      const { error: resendError } = await requireSupabase().auth.resend({ type: "signup", email: email.trim() });
      if (resendError) throw resendError;
      setNotice(`A new verification code was sent to ${email}. It expires in 10 minutes.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We couldn't resend the verification code.");
    } finally {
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
        <form className="form-stack" onSubmit={submit}>
          {signup && !verificationSent && <label className="form-field"><span>Your name</span><input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="How should readers know you?" required minLength={2} maxLength={80} /></label>}
          <label className="form-field"><span>Email address</span><input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required readOnly={verificationSent} /></label>
          {signup && verificationSent ? (
            <label className="form-field"><span>Six-digit email code</span><input inputMode="numeric" autoComplete="one-time-code" value={verificationCode} onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" required minLength={6} maxLength={6} pattern="[0-9]{6}" /></label>
          ) : (
            <label className="form-field"><span>Password</span><div className="password-input"><input type={showPassword ? "text" : "password"} autoComplete={signup ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={signup ? "At least 10 characters" : "Your password"} required minLength={signup ? 10 : 1} maxLength={128} /><button type="button" className="password-toggle" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
          )}
          {!signup && <Link className="forgot-link" to="/forgot-password">Forgot your password?</Link>}
          {error && <div className="form-error" role="alert">{error}</div>}
          {notice && <div className="form-success" role="status">{notice}</div>}
          <button className="button button--gold button--wide" disabled={busy || (signup && verificationSent && verificationCode.length !== 6)}>{busy ? "One moment…" : signup ? verificationSent ? "Verify email & continue" : "Send verification code" : "Sign in"} <ArrowRight size={16} /></button>
        </form>
        {signup && verificationSent ? (
          <div className="auth-switch">
            <button type="button" className="forgot-link" onClick={resendCode} disabled={busy}>Resend code</button>
            <button type="button" className="forgot-link" onClick={() => { setVerificationSent(false); setVerificationCode(""); setNotice(""); setError(""); }}>Use a different email</button>
          </div>
        ) : <p className="auth-switch">{signup ? "Already have an account?" : "New to VELORA?"} <Link to={signup ? "/login" : "/signup"}>{signup ? "Sign in" : "Create your account"}</Link></p>}
        <p className="auth-terms">By continuing, you agree to our community standards and promise to be kind to the stories you find here.</p>
      </section>
    </div>
  );
}
