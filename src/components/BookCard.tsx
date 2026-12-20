import { ArrowUpRight, BookOpen, Eye } from "lucide-react";
import { Link } from "react-router-dom";
import type { Book } from "../types";

export default function BookCard({ book, compact = false }: { book: Book; compact?: boolean }) {
  return (
    <article className={`book-card ${compact ? "book-card--compact" : ""}`}>
      <Link to={`/books/${book.id}`} className="book-card__cover-link" aria-label={`View ${book.title}`}>
        <div className="book-cover">
          <img src={book.coverUrl} alt={`Cover of ${book.title}`} loading="lazy" />
          {book.featured && <span className="cover-ribbon">Editor's pick</span>}
          <span className="cover-format">{book.fileType.toUpperCase()}</span>
          <span className="cover-open"><ArrowUpRight size={17} /></span>
        </div>
      </Link>
      <div className="book-card__body">
        <div className="book-card__eyebrow">{book.genre}<span>·</span>{book.language}</div>
        <h3><Link to={`/books/${book.id}`}>{book.title}</Link></h3>
        {book.subtitle && <p className="book-card__subtitle">{book.subtitle}</p>}
        <p className="book-card__author">by {book.authorName}</p>
        <div className="book-card__meta">
          <span><Eye size={14} /> {book.reads.toLocaleString()} reads</span>
          <span><BookOpen size={14} /> {book.fileType.toUpperCase()}</span>
        </div>
      </div>
    </article>
  );
}
