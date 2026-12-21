import { ArrowRight, BookOpen, Check, Eye, FilePlus2, PenLine, Settings2, Trash2 } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation } from "react-router-dom";
import { api } from "../api";
import type { Book, User } from "../types";

export default function DashboardPage({ user, onUserChange }: { user: User; onUserChange: (user: User) => void }) {
  const [books, setBooks] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingProfile, setEditingProfile] = useState(false);
  const [name, setName] = useState(user.name);
  const [username, setUsername] = useState(user.username ?? "");
  const [bio, setBio] = useState(user.bio);
  const [savingProfile, setSavingProfile] = useState(false);
  const location = useLocation();

  useEffect(() => {
    const state = location.state as { notice?: string } | null;
    if (state?.notice) {
      setNotice(state.notice);
      window.history.replaceState({}, document.title);
    }
  }, [location.state]);

  async function loadBooks() {
    try {
      const result = await api.get<{ books: Book[] }>("/api/my/books");
      setBooks(result.books);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load your library.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void loadBooks(); }, []);

  async function deleteBook(book: Book) {
    if (!window.confirm(`Delete “${book.title}” and its uploaded files? This cannot be undone.`)) return;
    try {
      await api.delete(`/api/books/${book.id}`);
      setBooks((current) => current.filter((item) => item.id !== book.id));
      setNotice(`“${book.title}” has been removed from your library.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete this book.");
    }
  }

  async function saveProfile(event: FormEvent) {
    event.preventDefault();
    setSavingProfile(true);
    setError("");
    try {
      const result = await api.patch<{ user: User }>("/api/auth/profile", { name, username, bio });
      onUserChange(result.user);
      setEditingProfile(false);
      setNotice("Your author profile has been updated.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update your profile.");
    } finally {
      setSavingProfile(false);
    }
  }

  const published = books.filter((book) => book.status === "published").length;
  const reads = books.reduce((total, book) => total + book.reads, 0);

  return <div className="dashboard-page">
    <div className="dashboard-top"><div><span className="section-kicker">Your author studio</span><h1>Good things take <em>chapters.</em></h1><p>Welcome back, {user.name.split(" ")[0]}. Your stories are in good company.</p></div><Link to="/dashboard/books/new" className="button button--gold"><FilePlus2 size={16} /> New book</Link></div>
    {notice && <div className="notice-banner" role="status"><Check size={16} />{notice}<button onClick={() => setNotice("")}>Dismiss</button></div>}
    {error && <div className="form-error" role="alert">{error}</div>}
    <div className="dashboard-stats"><div className="dashboard-stat dashboard-stat--accent"><span><BookOpen size={17} /> YOUR LIBRARY</span><strong>{books.length}</strong><small>{books.length === 1 ? "book in progress" : "books in progress"}</small></div><div className="dashboard-stat"><span><Check size={17} /> PUBLISHED</span><strong>{published.toString().padStart(2, "0")}</strong><small>out in the world</small></div><div className="dashboard-stat"><span><Eye size={17} /> TOTAL READS</span><strong>{reads.toLocaleString()}</strong><small>and counting</small></div><div className="dashboard-stat"><span><PenLine size={17} /> DRAFTS</span><strong>{(books.length - published).toString().padStart(2, "0")}</strong><small>whenever you’re ready</small></div></div>
    <section className="dashboard-library">
      <div className="dashboard-section-heading"><div><span className="section-kicker">The work so far</span><h2>Your <em>bookshelf.</em></h2></div><Link to="/dashboard/books/new" className="text-link">Create a new book <ArrowRight size={15} /></Link></div>
      {loading ? <div className="dashboard-loading">Gathering your books…</div> : books.length ? <div className="library-table-wrap"><table className="library-table"><thead><tr><th>Title</th><th>Status</th><th>Reads</th><th>Last updated</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{books.map((book) => <tr key={book.id}><td><div className="library-book"><img src={book.coverUrl} alt="" /><span><strong>{book.title}</strong><small>{book.genre} · {book.fileType.toUpperCase()}</small></span></div></td><td><span className={`status-pill status-pill--${book.status}`}>{book.status === "published" ? <><span /> Published</> : <><span /> Draft</>}</span></td><td className="table-reads">{book.reads.toLocaleString()}</td><td className="table-date">{new Date(book.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</td><td><div className="table-actions">{book.status === "published" && <Link to={`/books/${book.id}`} aria-label={`View ${book.title}`} className="table-action"><Eye size={16} /></Link>}<Link to={`/dashboard/books/${book.id}/edit`} aria-label={`Edit ${book.title}`} className="table-action"><PenLine size={16} /></Link><button className="table-action table-action--delete" aria-label={`Delete ${book.title}`} onClick={() => void deleteBook(book)}><Trash2 size={16} /></button></div></td></tr>)}</tbody></table></div> : <div className="dashboard-empty"><div className="dashboard-empty__icon"><BookOpen size={22} /></div><h3>Your bookshelf is waiting.</h3><p>Every great book starts somewhere. Begin with a title, an idea, or a few pages.</p><Link to="/dashboard/books/new" className="button button--gold">Upload your first book <ArrowRight size={15} /></Link></div>}
    </section>
    <section className="account-settings"><div className="account-settings__heading"><div><span className="section-kicker">The person behind the pages</span><h2>Author <em>profile.</em></h2></div><button className="text-link" onClick={() => setEditingProfile(!editingProfile)}><Settings2 size={15} /> {editingProfile ? "Cancel" : "Edit profile"}</button></div>
      {editingProfile ? <form className="profile-form" onSubmit={(event) => void saveProfile(event)}><label className="form-field"><span>Display name</span><input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={80} /></label><label className="form-field"><span>Username</span><input value={username} onChange={(event) => setUsername(event.target.value)} required minLength={3} maxLength={24} pattern="[A-Za-z0-9_]{3,24}" autoCapitalize="none" autoComplete="username" /><small>3–24 letters, numbers, or underscores. Usernames are unique.</small></label><label className="form-field"><span>Short author bio</span><textarea value={bio} onChange={(event) => setBio(event.target.value)} rows={3} maxLength={1200} placeholder="What should readers know about you?" /></label><button className="button button--gold" disabled={savingProfile}>{savingProfile ? "Saving…" : "Save profile"} <Check size={15} /></button></form> : <div className="profile-preview"><span className="profile-avatar">{user.name[0].toUpperCase()}</span><div><strong>{user.name}</strong><p>@{user.username}</p><p>{user.bio || "Add a few words about yourself to give readers a window into your world."}</p><small>{user.email}</small></div></div>}
    </section>
  </div>;
}
