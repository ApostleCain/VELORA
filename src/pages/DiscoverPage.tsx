import { ArrowDownWideNarrow, Search, SlidersHorizontal, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api";
import BookCard from "../components/BookCard";
import type { Book } from "../types";

export default function DiscoverPage() {
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("search") ?? "");
  const [genre, setGenre] = useState(params.get("genre") ?? "");
  const [sort, setSort] = useState(params.get("sort") === "popular" ? "popular" : "newest");
  const [books, setBooks] = useState<Book[]>([]);
  const [genres, setGenres] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get<{ genres: string[] }>("/api/genres").then((result) => setGenres(result.genres)).catch((reason: Error) => setError(reason.message));
  }, []);
  useEffect(() => {
    setSearch(params.get("search") ?? "");
    setGenre(params.get("genre") ?? "");
    setSort(params.get("sort") === "popular" ? "popular" : "newest");
  }, [params]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      const query = new URLSearchParams();
      if (search.trim()) query.set("search", search.trim());
      if (genre) query.set("genre", genre);
      if (sort === "popular") query.set("sort", "popular");
      setParams(query, { replace: true });
      api.get<{ books: Book[] }>(`/api/books?${query.toString()}`)
        .then((result) => setBooks(result.books))
        .catch((reason: Error) => setError(reason.message))
        .finally(() => setLoading(false));
    }, search ? 180 : 0);
    return () => window.clearTimeout(timer);
  }, [search, genre, sort, setParams]);

  return (
    <div className="discovery-page">
      <section className="page-intro discovery-intro">
        <div className="page-intro__top"><span className="section-kicker">The VELORA library</span><span className="intro-index">INDEPENDENTLY PUBLISHED · THOUGHTFULLY READ</span></div>
        <h1>A good book is<br />closer than you <em>think.</em></h1>
        <p>Find your next favorite in a library shaped by curious authors and open-minded readers.</p>
      </section>
      <section className="discovery-tools" aria-label="Book search and filters">
        <label className="search-field"><Search size={19} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by title, author, or a feeling…" aria-label="Search books" />{search && <button aria-label="Clear search" onClick={() => setSearch("")}><X size={16} /></button>}</label>
        <div className="filter-field"><SlidersHorizontal size={16} /><label htmlFor="genre-filter">Genre</label><select id="genre-filter" value={genre} onChange={(event) => setGenre(event.target.value)}><option value="">All genres</option>{genres.map((item) => <option key={item}>{item}</option>)}</select></div>
        <div className="filter-field"><ArrowDownWideNarrow size={16} /><label htmlFor="sort-books">Sort</label><select id="sort-books" value={sort} onChange={(event) => setSort(event.target.value)}><option value="newest">Newest first</option><option value="popular">Most read</option></select></div>
      </section>
      <section className="discovery-results">
        <div className="results-heading"><h2>{search ? <>Results for <em>“{search}”</em></> : genre ? <>{genre} <em>books.</em></> : <>The open <em>shelf.</em></>}</h2><span>{loading ? "Finding your next read…" : `${books.length} ${books.length === 1 ? "book" : "books"}`}</span></div>
        {error ? <div className="inline-error" role="alert">{error}</div> : loading ? <div className="loading-grid">{[1, 2, 3, 4].map((item) => <div className="skeleton-book" key={item}><span /><i /><i /></div>)}</div> : books.length ? <div className="book-grid">{books.map((book) => <BookCard key={book.id} book={book} />)}</div> : <div className="empty-results"><Search size={25} /><h3>Nothing on this shelf — yet.</h3><p>Try another title or genre, or clear your filters and wander a little.</p><button className="text-link" onClick={() => { setSearch(""); setGenre(""); }}>Clear all filters <X size={15} /></button></div>}
      </section>
    </div>
  );
}
