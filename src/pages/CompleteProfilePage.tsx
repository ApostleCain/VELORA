import { ArrowRight, BookOpen } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import type { User } from "../types";

export default function CompleteProfilePage({ user, onUserChange }: { user: User; onUserChange: (user: User) => void }) {
  const suggestion = user.name.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 24);
  const [username, setUsername] = useState(suggestion.length >= 3 ? suggestion : "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const result = await api.patch<{ user: User }>("/api/auth/profile", {
        name: user.name,
        username,
        bio: user.bio,
      });
      onUserChange(result.user);
      navigate(result.user.role === "admin" ? "/admin" : "/dashboard", { replace: true });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save your username.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="username-setup">
      <section className="username-setup__panel">
        <span className="username-setup__mark"><BookOpen size={18} /></span>
        <span className="section-kicker">One last step</span>
        <h1>Choose your<br /><em>VELORA name.</em></h1>
        <p>Your Google account is connected. Pick a unique username for your author profile before entering the reading room.</p>
        <form className="form-stack" onSubmit={(event) => void submit(event)}>
          <label className="form-field">
            <span>Username</span>
            <input
              autoFocus
              autoCapitalize="none"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="your_author_name"
              required
              minLength={3}
              maxLength={24}
              pattern="[A-Za-z0-9_]{3,24}"
              aria-describedby="username-help"
            />
            <small id="username-help">3–24 characters: letters, numbers, and underscores. Usernames are unique.</small>
          </label>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="button button--gold button--wide" disabled={saving}>
            {saving ? "Saving your username…" : "Continue to VELORA"} {!saving && <ArrowRight size={16} />}
          </button>
        </form>
        <p className="auth-terms">Signed in as {user.email}</p>
      </section>
    </div>
  );
}
