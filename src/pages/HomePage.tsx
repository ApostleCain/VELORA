import { ArrowDownRight, ArrowRight, ArrowUpRight, Feather, Headphones, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import BookCard from "../components/BookCard";
import type { Book } from "../types";

const genres = [
  { name: "Literary fiction", index: "01", description: "Stories that linger" },
  { name: "Fantasy", index: "02", description: "Worlds beyond ours" },
  { name: "Mystery", index: "03", description: "Follow the clues" },
  { name: "Poetry", index: "04", description: "A few words, a whole world" },
  { name: "Memoir", index: "05", description: "Lives in the telling" },
  { name: "Science fiction", index: "06", description: "Tomorrow, imagined" },
];

export default function HomePage() {
  const [books, setBooks] = useState<Book[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get<{ books: Book[] }>("/api/books?sort=featured")
      .then(({ books: found }) => setBooks(found))
      .catch((reason: Error) => setError(reason.message));
  }, []);

  const featured = books.filter((book) => book.featured).slice(0, 3);
  const recent = [...books].sort((a, b) => Date.parse(b.publishedAt ?? "") - Date.parse(a.publishedAt ?? "")).slice(0, 4);
  const authors = Object.values(books.reduce<Record<string, { id: string; name: string; titles: number; reads: number }>>((result, book) => {
    const author = result[book.authorId] ?? { id: book.authorId, name: book.authorName, titles: 0, reads: 0 };
    author.titles += 1;
    author.reads += book.reads;
    result[book.authorId] = author;
    return result;
  }, {})).sort((a, b) => b.reads - a.reads).slice(0, 4);

  return (
    <>
      <section className="hero">
        <div className="hero-grain" />
        <div className="hero-content">
          <div className="eyebrow"><span className="eyebrow-rule" /> Independent publishing, beautifully read</div>
          <h1>Your Stories<br />Deserve to Be <em>Read.</em></h1>
          <p className="hero-copy">A considered home for the books you can’t put down — and the voices you haven’t heard yet.</p>
          <div className="hero-actions">
            <Link to="/signup" className="button button--gold">Begin your story <ArrowUpRight size={16} /></Link>
            <Link to="/discover" className="button button--outline">Explore the library <ArrowRight size={15} /></Link>
          </div>
          <div className="hero-footnote"><span><span className="live-dot" /> Open to every storyteller</span><span>Independent by nature. Unbound by design.</span></div>
        </div>
        <div className="hero-art" aria-label="An illustrated stack of books" role="img">
          <div className="hero-art__halo" />
          <div className="hero-quote-card"><span className="quote-mark">“</span><p>Every great book<br />begins with the courage<br />to write the first line.</p><span className="quote-by">THE VELORA EDIT</span></div>
          <div className="hero-book hero-book--back"><div className="hero-book__ornament">✳</div><span>THE SHAPE<br />OF ELSEWHERE</span><small>A NOVEL</small></div>
          <div className="hero-book hero-book--front"><div className="hero-book__line" /><span>THE ART<br />OF BEGINNING</span><small>VELORA / NO. 01</small></div>
          <span className="hero-art__caption">A WORLD OF YOUR OWN<br /><ArrowDownRight size={20} /></span>
          <span className="hero-art__spark hero-art__spark--one">✳</span><span className="hero-art__spark hero-art__spark--two">✳</span>
        </div>
        <a className="hero-scroll" href="#featured">Scroll to discover <span /></a>
      </section>

      <section className="intro-strip" id="about">
        <span className="section-kicker">A different kind of bookshelf</span>
        <p>Made for people who love the feeling of finding a book <em>before everyone else does.</em></p>
        <span className="intro-mark">V.</span>
      </section>

      <section className="content-section section-featured" id="featured">
        <div className="section-heading">
          <div><span className="section-kicker">Handpicked for you</span><h2>Worth your <em>time.</em></h2></div>
          <Link to="/discover" className="text-link">Browse all books <ArrowRight size={16} /></Link>
        </div>
        {error ? <div className="inline-error" role="alert">{error}</div> : featured.length ? (
          <div className="book-grid book-grid--featured">{featured.map((book) => <BookCard key={book.id} book={book} />)}</div>
        ) : <div className="empty-shelf"><div className="empty-shelf__symbol"><Sparkles size={23} /></div><div><h3>A shelf worth returning to.</h3><p>VELORA’s editors will feature standout books here as the collection grows.</p><Link to="/discover" className="text-link">Explore the library <ArrowRight size={15} /></Link></div></div>}
      </section>

      <section className="editorial-band">
        <div className="editorial-band__number">01 / 03</div>
        <div className="editorial-band__body"><span className="section-kicker">Reading, rediscovered</span><h2>Good books don’t<br />need a <em>gatekeeper.</em></h2><p>Just an open door, a thoughtful reader, and a story worth sharing. VELORA gives independent authors the tools to reach their people — on their own terms.</p><Link to="/discover" className="button button--light">Find your next read <ArrowRight size={16} /></Link></div>
        <div className="editorial-band__seal"><Feather size={37} strokeWidth={1} /><span>READ<br />WIDELY</span></div>
        <div className="editorial-band__line" />
      </section>

      <section className="content-section section-recent">
        <div className="section-heading"><div><span className="section-kicker">Fresh off the press</span><h2>Just <em>published.</em></h2></div><Link to="/discover?sort=newest" className="text-link">See the latest <ArrowRight size={16} /></Link></div>
        {recent.length ? <div className="book-grid">{recent.map((book) => <BookCard key={book.id} book={book} compact />)}</div> : <div className="empty-shelf empty-shelf--slim"><p>New releases will find their place here. <Link to="/signup" className="text-link">Write yours <ArrowRight size={14} /></Link></p></div>}
      </section>

      <section className="popular-authors">
        <div className="popular-authors__heading"><span className="section-kicker">The voices behind the pages</span><h2>Meet the <em>storytellers.</em></h2><p>Independent voices. Entire worlds.</p></div>
        {authors.length ? <div className="author-grid">{authors.map((author, index) => <Link className="author-tile" to={`/discover?search=${encodeURIComponent(author.name)}`} key={author.id}><span className="author-tile__number">0{index + 1}</span><span className="author-tile__monogram">{author.name.charAt(0).toUpperCase()}</span><strong>{author.name}</strong><small>{author.titles} {author.titles === 1 ? "book" : "books"} · {author.reads.toLocaleString()} reads</small><ArrowUpRight size={16} /></Link>)}</div> : <div className="author-empty">A new generation of authors is finding its readers here. <Link to="/signup" className="text-link">Introduce yourself <ArrowRight size={14} /></Link></div>}
      </section>

      <section className="genre-section">
        <div className="genre-heading"><span className="section-kicker">Follow your curiosity</span><h2>There’s a world<br />in every <em>genre.</em></h2><p>One shelf is never enough.</p></div>
        <div className="genre-list">{genres.map((genre) => <Link key={genre.name} to={`/discover?genre=${encodeURIComponent(genre.name.replace(/\b\w/g, (letter) => letter.toUpperCase()))}`} className="genre-row"><span className="genre-number">{genre.index}</span><span className="genre-name">{genre.name}</span><span className="genre-description">{genre.description}</span><ArrowUpRight size={18} /></Link>)}</div>
      </section>

      <section className="authors-section" id="authors">
        <div className="authors-copy"><span className="section-kicker">For the ones who write</span><h2>Make room<br />for your <em>words.</em></h2><p>Write at your own pace. Publish when you’re ready. Your next reader is already out there.</p><Link className="button button--gold" to="/signup">Meet your readers <ArrowUpRight size={16} /></Link></div>
        <div className="authors-note"><div className="authors-note__mark"><Headphones size={22} /></div><span className="section-kicker">Your work, your way</span><p>Draft privately.<br />Publish on your terms.<br /><em>Always yours.</em></p><span className="authors-note__signature">The VELORA promise</span></div>
      </section>
    </>
  );
}
