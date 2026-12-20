import { ArrowLeft, ArrowRight, Bookmark, BookmarkCheck, ChevronDown, Download, Moon, Sun, Type, X } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { api } from "../api";
import BookCard from "../components/BookCard";
import type { Book } from "../types";
import type { EpubBook, EpubRendition } from "epubjs";

interface BookDetail extends Book { profileName: string; profileBio: string }

function EpubReader({ book, onClose }: { book: Book; onClose: () => void }) {
  const mount = useRef<HTMLDivElement>(null);
  const rendition = useRef<EpubRendition | null>(null);
  const bookmarkCfi = useRef<string | null>(null);
  const [chapters, setChapters] = useState<{ label: string; href: string }[]>([]);
  const [chapter, setChapter] = useState("");
  const [fontSize, setFontSize] = useState(100);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [storageNotice, setStorageNotice] = useState("");
  const [bookmarked, setBookmarked] = useState(false);
  const [hasBookmark, setHasBookmark] = useState(false);

  useEffect(() => {
    let active = true;
    let epub: EpubBook | null = null;
    void import("epubjs").then(async ({ default: ePub }) => {
      if (!active) return;
      if (!mount.current) {
        setError("The reading page could not be prepared. Please try again.");
        return;
      }
      epub = ePub(`/api/books/${book.id}/file/book.epub`);
      const view = epub.renderTo(mount.current, { width: "100%", height: "100%", spread: "none" });
      rendition.current = view;
      epub.on("openFailed", (reason) => {
        if (active) setError(`This EPUB could not be opened: ${reason.message}`);
      });
      view.themes.register("velora-light", { body: { color: "#292722 !important", background: "#f5f0e5 !important", "font-family": "Georgia, serif !important", "line-height": "1.8 !important" } });
      view.themes.register("velora-dark", { body: { color: "#e5ded0 !important", background: "#24231f !important", "font-family": "Georgia, serif !important", "line-height": "1.8 !important" } });
      view.themes.select("velora-light");
      view.themes.fontSize(`${fontSize}%`);
      const bookmarkKey = `velora-bookmark-${book.id}`;
      const progressKey = `velora-progress-${book.id}`;
      let savedBookmark: string | null = null;
      let savedProgress: string | null = null;
      try {
        savedBookmark = localStorage.getItem(bookmarkKey);
        savedProgress = localStorage.getItem(progressKey);
        bookmarkCfi.current = savedBookmark;
        setHasBookmark(Boolean(savedBookmark));
      } catch {
        setStorageNotice("Reading progress and bookmarks are unavailable in this browser.");
      }
      view.on("relocated", (location) => {
        if (!active) return;
        const percentage = Math.round((location.start?.percentage ?? 0) * 100);
        setProgress(percentage);
        setBookmarked(Boolean(bookmarkCfi.current && location.start?.cfi === bookmarkCfi.current));
        if (location.start?.cfi) {
          try {
            localStorage.setItem(progressKey, location.start.cfi);
          } catch {
            setStorageNotice("Reading progress could not be saved in this browser.");
          }
        }
      });
      await epub.ready;
      const navigation = await epub.navigation;
      if (!active) return;
      setChapters(navigation.toc);
      if (mount.current) {
        await view.display(savedProgress ?? savedBookmark ?? undefined);
        await epub.locations.generate(1000);
      }
    }).catch((reason: Error) => { if (active) setError(`This EPUB could not be opened: ${reason.message}`); });
    return () => {
      active = false;
      epub?.destroy();
      rendition.current = null;
    };
  }, [book.id]);

  useEffect(() => {
    rendition.current?.themes.fontSize(`${fontSize}%`);
  }, [fontSize]);

  function changeTheme() {
    const next = theme === "light" ? "dark" : "light";
    rendition.current?.themes.select(next === "light" ? "velora-light" : "velora-dark");
    setTheme(next);
  }

  function saveBookmark() {
    const cfi = rendition.current?.currentLocation().start?.cfi;
    if (!cfi) {
      setStorageNotice("The bookmark will be available once the book has opened.");
      return;
    }
    try {
      localStorage.setItem(`velora-bookmark-${book.id}`, cfi);
      bookmarkCfi.current = cfi;
      setHasBookmark(true);
      setBookmarked(true);
      setStorageNotice("");
    } catch {
      setStorageNotice("Bookmarks could not be saved in this browser.");
    }
  }

  function returnToBookmark() {
    if (bookmarkCfi.current) void rendition.current?.display(bookmarkCfi.current);
  }

  return <section className={`reader reader--epub reader--${theme}`}><div className="reader-toolbar"><button className="reader-back" onClick={onClose}><ArrowLeft size={16} /> Book details</button><div className="reader-title"><span>NOW READING</span><strong>{book.title}</strong></div><div className="reader-actions"><button title="Decrease font size" aria-label="Decrease font size" onClick={() => setFontSize((size) => Math.max(80, size - 10))}><Type size={15} />−</button><span className="reader-size">{fontSize}%</span><button title="Increase font size" aria-label="Increase font size" onClick={() => setFontSize((size) => Math.min(150, size + 10))}><Type size={15} />+</button><button title={theme === "light" ? "Switch to dark theme" : "Switch to light theme"} aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"} onClick={changeTheme}>{theme === "light" ? <Moon size={16} /> : <Sun size={16} />}</button>{hasBookmark && !bookmarked && <button title="Return to bookmark" aria-label="Return to bookmark" onClick={returnToBookmark}><BookmarkCheck size={16} /></button>}<button title={bookmarked ? "Update bookmark" : "Save bookmark"} aria-label={bookmarked ? "Update bookmark" : "Save bookmark"} className={bookmarked ? "reader-bookmarked" : ""} onClick={saveBookmark}><Bookmark size={16} /></button><button title="Close reader" aria-label="Close reader" onClick={onClose}><X size={17} /></button></div></div>
    {chapters.length > 0 && <div className="reader-chapter"><label htmlFor="chapter-select">Chapter</label><select id="chapter-select" value={chapter} onChange={(event) => { setChapter(event.target.value); void rendition.current?.display(event.target.value); }}><option value="">Choose a chapter</option>{chapters.map((item) => <option value={item.href} key={item.href}>{item.label}</option>)}</select><ChevronDown size={14} /></div>}
    {error ? <div className="reader-error">{error}</div> : <div className="epub-page" ref={mount} style={{ "--reader-size": `${fontSize}%` } as CSSProperties} />}
    <div className="reader-progress"><span style={{ width: `${progress}%` }} /><div><span>{progress}% read</span><span>{storageNotice || (bookmarked ? "Bookmark saved" : "Progress saves on this device")}</span></div></div>
  </section>;
}

export default function BookPage() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const [book, setBook] = useState<BookDetail | null>(null);
  const [related, setRelated] = useState<Book[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const reading = params.get("read") === "1";

  useEffect(() => {
    api.get<{ book: BookDetail; related: Book[] }>(`/api/books/${id}`)
      .then((result) => { setBook(result.book); setRelated(result.related); })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setLoading(false));
  }, [id]);

  function closeReader() { setParams({}, { replace: true }); }

  if (loading) return <div className="page-loading"><span className="loader-mark">V</span>Opening this book…</div>;
  if (error || !book) return <div className="not-found"><span className="section-kicker">A missing chapter</span><h1>{error || "This book is not available."}</h1><Link to="/discover" className="button button--gold">Back to the library <ArrowRight size={16} /></Link></div>;
  if (reading && book.fileType === "epub") return <EpubReader book={book} onClose={closeReader} />;
  if (reading) return <section className="pdf-reader"><div className="reader-toolbar"><button className="reader-back" onClick={closeReader}><ArrowLeft size={16} /> Book details</button><div className="reader-title"><span>NOW READING</span><strong>{book.title}</strong></div>{book.allowDownload && <a className="reader-download" href={`/api/books/${book.id}/file?download=1`}><Download size={15} /> Download</a>}</div><iframe title={`Read ${book.title}`} src={`/api/books/${book.id}/file#toolbar=1&navpanes=0`} /><p className="reader-note">If the document does not appear, use your browser’s PDF controls to continue reading.</p></section>;

  return <div className="book-detail-page">
    <div className="book-detail-top"><Link to="/discover" className="back-link"><ArrowLeft size={15} /> Back to the library</Link><span>THE VELORA COLLECTION <i>·</i> {book.genre.toUpperCase()}</span></div>
    <div className="book-detail">
      <div className="book-detail__visual"><div className="book-detail__cover"><img src={book.coverUrl} alt={`Cover of ${book.title}`} /></div><div className="book-detail__visual-note"><span>AN OPEN BOOK</span><span>FOR EVERY KIND OF READER</span></div></div>
      <div className="book-detail__copy"><span className="section-kicker">{book.genre} <i>·</i> {book.language}</span><h1>{book.title}</h1>{book.subtitle && <p className="book-detail__subtitle">{book.subtitle}</p>}<p className="book-detail__byline">Words by <strong>{book.authorName}</strong></p><div className="book-detail__rule" /><p className="book-detail__description">{book.description}</p>
        <div className="book-detail__tags">{book.tags.map((tag) => <span key={tag}>#{tag}</span>)}</div>
        <div className="book-detail__actions"><button className="button button--gold" onClick={() => setParams({ read: "1" })}>Open the book <ArrowRight size={16} /></button>{book.allowDownload && <a className="button button--outline" href={`/api/books/${book.id}/file?download=1`}><Download size={15} /> Download {book.fileType.toUpperCase()}</a>}</div>
        <div className="book-detail__stats"><div><strong>{book.reads.toLocaleString()}</strong><span>READS</span></div><div><strong>{book.fileType.toUpperCase()}</strong><span>FORMAT</span></div><div><strong>{book.publishedAt ? new Date(book.publishedAt).toLocaleDateString(undefined, { month: "short", year: "numeric" }) : "—"}</strong><span>PUBLISHED</span></div></div>
        <Link className="author-profile" to={`/discover?search=${encodeURIComponent(book.authorName)}`}><span className="author-profile__avatar">{book.authorName.charAt(0)}</span><span><small>A STORY BY</small><strong>{book.profileName || book.authorName}</strong><em>{book.authorBio || book.profileBio || "Independent author, published with VELORA."}</em></span><ArrowRight size={16} /></Link>
      </div>
    </div>
    {related.length > 0 && <section className="related-books"><div className="section-heading"><div><span className="section-kicker">Stay a little longer</span><h2>More from this <em>shelf.</em></h2></div><Link to={`/discover?genre=${encodeURIComponent(book.genre)}`} className="text-link">Explore {book.genre} <ArrowRight size={15} /></Link></div><div className="book-grid">{related.map((item) => <BookCard key={item.id} book={item} compact />)}</div></section>}
  </div>;
}
