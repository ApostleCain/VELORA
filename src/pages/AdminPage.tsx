import { ArrowRight, BookOpen, Check, Eye, Flag, Plus, Trash2, Users } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { api } from "../api";
import type { Book } from "../types";

interface Overview { users: number; books: number; reads: number; drafts: number }
interface AdminUser { id: string; name: string; email: string; role: string; created_at: string; book_count: number }

export default function AdminPage() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [books, setBooks] = useState<(Book & { profileName: string })[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [newGenre, setNewGenre] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [stats, allBooks, allUsers, allGenres] = await Promise.all([
        api.get<Overview>("/api/admin/overview"),
        api.get<{ books: (Book & { profileName: string })[] }>("/api/admin/books"),
        api.get<{ users: AdminUser[] }>("/api/admin/users"),
        api.get<{ genres: string[] }>("/api/genres"),
      ]);
      setOverview(stats);
      setBooks(allBooks.books);
      setUsers(allUsers.users);
      setGenres(allGenres.genres);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The admin workspace could not be loaded.");
    }
  }
  useEffect(() => { void load(); }, []);

  async function toggleFeatured(book: Book) {
    try {
      await api.patch(`/api/admin/books/${book.id}/feature`, { featured: !book.featured });
      setBooks((current) => current.map((item) => item.id === book.id ? { ...item, featured: !item.featured } : item));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update this book.");
    }
  }

  async function removeBook(book: Book) {
    if (!window.confirm(`Remove “${book.title}” from VELORA? This deletes the uploaded files.`)) return;
    try {
      await api.delete(`/api/admin/books/${book.id}`);
      setBooks((current) => current.filter((item) => item.id !== book.id));
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not remove this book.");
    }
  }

  async function addGenre(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api.post<{ genre: string }>("/api/admin/genres", { name: newGenre.trim() });
      setGenres((current) => [...current, result.genre].sort((a, b) => a.localeCompare(b)));
      setNewGenre("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not add that genre.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteGenre(genre: string) {
    if (!window.confirm(`Remove the “${genre}” genre?`)) return;
    try {
      await api.delete(`/api/admin/genres/${encodeURIComponent(genre)}`);
      setGenres((current) => current.filter((item) => item !== genre));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not remove that genre.");
    }
  }

  return <div className="admin-page"><div className="admin-top"><div><span className="section-kicker">VELORA / ADMINISTRATION</span><h1>The whole <em>picture.</em></h1><p>Keep the shelves thoughtful and the community thriving.</p></div><div className="admin-seal"><Flag size={17} /> STEWARD'S DESK</div></div>
    {error && <div className="form-error" role="alert">{error}</div>}
    {overview && <div className="admin-stats"><div><span><Users size={16} /> AUTHORS</span><strong>{overview.users.toLocaleString()}</strong></div><div><span><BookOpen size={16} /> PUBLISHED</span><strong>{overview.books.toLocaleString()}</strong></div><div><span><Eye size={16} /> TOTAL READS</span><strong>{overview.reads.toLocaleString()}</strong></div><div><span><Flag size={16} /> DRAFTS</span><strong>{overview.drafts.toLocaleString()}</strong></div></div>}
    <section className="admin-section"><div className="dashboard-section-heading"><div><span className="section-kicker">The VELORA collection</span><h2>Published <em>books.</em></h2></div><span className="admin-count">{books.length} entries</span></div>
      <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>BOOK</th><th>AUTHOR</th><th>READS</th><th>FEATURED</th><th>ACTIONS</th></tr></thead><tbody>{books.map((book) => <tr key={book.id}><td><div className="library-book"><img src={book.coverUrl} alt="" /><span><strong>{book.title}</strong><small>{book.genre} · {book.status}</small></span></div></td><td>{book.profileName}</td><td>{book.reads.toLocaleString()}</td><td><button className={`feature-toggle ${book.featured ? "feature-toggle--on" : ""}`} onClick={() => void toggleFeatured(book)} aria-label={`${book.featured ? "Remove" : "Feature"} ${book.title}`}>{book.featured ? "Featured" : "Feature"} <Check size={13} /></button></td><td><div className="table-actions"><a className="table-action" href={`/books/${book.id}`} aria-label={`View ${book.title}`}><Eye size={15} /></a><button className="table-action table-action--delete" onClick={() => void removeBook(book)} aria-label={`Remove ${book.title}`}><Trash2 size={15} /></button></div></td></tr>)}</tbody></table>{books.length === 0 && <div className="admin-empty">Published books will appear here when the community begins sharing.</div>}</div>
    </section>
    <div className="admin-columns"><section className="admin-section"><div className="dashboard-section-heading"><div><span className="section-kicker">The people behind the pages</span><h2>Our <em>authors.</em></h2></div><span className="admin-count">{users.length}</span></div><div className="admin-user-list">{users.map((author) => <div className="admin-user" key={author.id}><span className="profile-avatar">{author.name[0].toUpperCase()}</span><div><strong>{author.name}{author.role === "admin" && <em>ADMIN</em>}</strong><small>{author.email}</small></div><span>{author.book_count} books</span></div>)}{users.length === 0 && <p className="admin-empty">New authors will appear here.</p>}</div></section>
      <section className="admin-section admin-genres"><div className="dashboard-section-heading"><div><span className="section-kicker">Shape the bookshelves</span><h2>Manage <em>genres.</em></h2></div></div><form className="genre-add-form" onSubmit={(event) => void addGenre(event)}><input value={newGenre} onChange={(event) => setNewGenre(event.target.value)} placeholder="Add a genre" minLength={2} maxLength={80} required /><button className="button button--gold" disabled={busy} aria-label="Add genre"><Plus size={16} /></button></form><div className="genre-admin-list">{genres.map((genre) => <div key={genre}><span>{genre}</span><button className="table-action table-action--delete" aria-label={`Remove ${genre}`} onClick={() => void deleteGenre(genre)}><Trash2 size={14} /></button></div>)}</div></section></div>
    <p className="admin-footnote">All changes here affect the public VELORA library. Content is only removed by an administrator or its author.</p>
    <a className="admin-back-link" href="/dashboard">Return to author studio <ArrowRight size={14} /></a>
  </div>;
}
