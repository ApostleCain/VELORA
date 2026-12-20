import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { requireSupabase } from "../supabase";

export default function PasswordPage({ mode }: { mode: "forgot" | "reset" }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      if (mode === "forgot") {
        const { error: resetError } = await requireSupabase().auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (resetError) throw resetError;
        setSuccess("If an account exists for that email, password reset instructions will be sent.");
      } else {
        const { error: updateError } = await requireSupabase().auth.updateUser({ password });
        if (updateError) throw updateError;
        setSuccess("Your password has been updated. You can now sign in.");
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update your password.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="password-page"><div className="password-panel"><Link to="/login" className="back-link"><ArrowLeft size={15} /> Back to sign in</Link><span className="password-mark"><Check size={18} /></span><span className="section-kicker">{mode === "forgot" ? "A fresh start" : "Almost home"}</span><h1>{mode === "forgot" ? <>Let’s get you<br /><em>back in.</em></> : <>Choose a new<br /><em>password.</em></>}</h1><p>{mode === "forgot" ? "Enter the email you use with VELORA. We'll send a link to reset your password." : "Use at least 10 characters for your new password."}</p>
      <form className="form-stack" onSubmit={submit}>{mode === "forgot" ? <label className="form-field"><span>Email address</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" placeholder="you@example.com" /></label> : <label className="form-field"><span>New password</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={10} maxLength={128} autoComplete="new-password" placeholder="At least 10 characters" /></label>}
        {error && <div className="form-error" role="alert">{error}</div>}{success && <div className="form-success" role="status">{success}</div>}<button className="button button--gold button--wide" disabled={busy}>{busy ? "Please wait…" : mode === "forgot" ? "Send reset link" : "Update password"} <ArrowRight size={16} /></button></form>
      </div></div>
  );
}
