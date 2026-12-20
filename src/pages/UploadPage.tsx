import { ArrowLeft, ArrowRight, Check, CircleHelp, FileText, ImagePlus, UploadCloud, X } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { deleteBookAsset, uploadBookAsset } from "../storage";
import type { Book, User } from "../types";

interface Fields {
  title: string; subtitle: string; authorName: string; authorBio: string; description: string;
  genre: string; language: string; tags: string; status: "draft" | "published"; allowDownload: boolean;
}

const initialFields = (user: User): Fields => ({
  title: "", subtitle: "", authorName: user.name, authorBio: user.bio, description: "",
  genre: "", language: "English", tags: "", status: "draft", allowDownload: true,
});

export default function UploadPage({ user }: { user: User }) {
  const { id } = useParams();
  const editing = Boolean(id);
  const navigate = useNavigate();
  const [fields, setFields] = useState<Fields>(() => initialFields(user));
  const [genres, setGenres] = useState<string[]>([]);
  const [cover, setCover] = useState<File | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [existing, setExisting] = useState<Book | null>(null);
  const [limits, setLimits] = useState({ book: 60, cover: 10 });
  const [loading, setLoading] = useState(editing);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const coverPreview = useMemo(() => cover ? URL.createObjectURL(cover) : existing?.coverUrl ?? "", [cover, existing]);

  useEffect(() => {
    api.get<{ genres: string[] }>("/api/genres").then((result) => {
      setGenres(result.genres);
      setFields((current) => ({ ...current, genre: current.genre || result.genres[0] || "" }));
    }).catch((reason: Error) => setError(reason.message));
    api.get<{ maxBookSizeMb: number; maxCoverSizeMb: number }>("/api/config")
      .then(({ maxBookSizeMb, maxCoverSizeMb }) => setLimits({ book: maxBookSizeMb, cover: maxCoverSizeMb }))
      .catch((reason: Error) => setError(reason.message));
    if (id) {
      api.get<{ books: Book[] }>("/api/my/books")
        .then(({ books }) => {
          const book = books.find((item) => item.id === id);
          if (!book) { navigate("/dashboard", { replace: true }); return; }
          setExisting(book);
          setFields({
            title: book.title, subtitle: book.subtitle, authorName: book.authorName, authorBio: book.authorBio,
            description: book.description, genre: book.genre, language: book.language, tags: book.tags.join(", "),
            status: book.status, allowDownload: book.allowDownload,
          });
        })
        .catch((reason: Error) => setError(reason.message))
        .finally(() => setLoading(false));
    }
  }, [id, navigate]);

  useEffect(() => () => {
    if (coverPreview.startsWith("blob:")) URL.revokeObjectURL(coverPreview);
  }, [coverPreview]);

  function update<K extends keyof Fields>(key: K, value: Fields[K]) {
    setFields((current) => ({ ...current, [key]: value }));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!editing && !cover) { setError("Choose a cover image before continuing."); return; }
    if (!editing && !file) { setError("Choose the PDF or EPUB file for your book."); return; }
    if (cover && !["image/jpeg", "image/png", "image/webp"].includes(cover.type)) { setError("Cover images must be PNG, JPG, or WebP."); return; }
    if (file && !["application/pdf", "application/epub+zip", "application/epub"].includes(file.type)) { setError("Your book file must be a PDF or EPUB."); return; }
    if (cover && cover.size > limits.cover * 1024 * 1024) { setError(`Cover images must be ${limits.cover} MB or smaller.`); return; }
    if (file && file.size > limits.book * 1024 * 1024) { setError(`Book files must be ${limits.book} MB or smaller.`); return; }

    const totalBytes = (cover?.size ?? 0) + (file?.size ?? 0);
    let uploadedBytes = 0;
    const stagedPaths: string[] = [];
    setProgress(0);
    try {
      const upload = async (asset: File, kind: "cover" | "book") => {
        const path = await uploadBookAsset(asset, user.id, kind, (loaded) => {
          setProgress(totalBytes ? Math.round(((uploadedBytes + loaded) / totalBytes) * 100) : 0);
        });
        stagedPaths.push(path);
        uploadedBytes += asset.size;
        return path;
      };
      const coverPath = cover ? await upload(cover, "cover") : undefined;
      const filePath = file ? await upload(file, "book") : undefined;
      setProgress(100);
      const body = {
        ...fields,
        tags: JSON.stringify(fields.tags.split(",").map((tag) => tag.trim()).filter(Boolean)),
        allowDownload: String(fields.allowDownload),
        ...(coverPath ? { coverPath } : {}),
        ...(filePath ? { filePath } : {}),
      };
      await api.post<{ book: Book }>(editing ? `/api/books/${id}` : "/api/books", body);
      navigate("/dashboard", { state: { notice: fields.status === "published" ? "Your book is now published." : "Your draft has been saved." } });
    } catch (reason) {
      const cleanup = await Promise.allSettled(stagedPaths.map((path) => deleteBookAsset(path)));
      const cleanupFailed = cleanup.some((result) => result.status === "rejected");
      const message = reason instanceof Error ? reason.message : "The book could not be uploaded.";
      setError(cleanupFailed ? `${message} Some temporary files could not be removed; please contact support.` : message);
      setProgress(null);
    }
  }

  if (loading) return <div className="page-loading"><span className="loader-mark">V</span>Opening your manuscript…</div>;

  return <div className="upload-page">
    <div className="upload-top"><Link to="/dashboard" className="back-link"><ArrowLeft size={15} /> Author studio</Link><span className="section-kicker">{editing ? "The next revision" : "A new story begins"}</span><h1>{editing ? <>Make it <em>yours.</em></> : <>Put your words<br /><em>out there.</em></>}</h1><p>Every detail matters. Take your time — you can always save as a draft.</p></div>
    <form className="upload-form" onSubmit={(event) => void submit(event)}>
      <div className="upload-form__main">
        <section className="form-section"><div className="form-section__heading"><span>01</span><div><h2>The book</h2><p>The details readers will remember.</p></div></div>
          <label className="form-field"><span>Book title <i>Required</i></span><input value={fields.title} onChange={(event) => update("title", event.target.value)} required minLength={1} maxLength={180} placeholder="A title worth turning the page for" /></label>
          <label className="form-field"><span>Subtitle <small>Optional</small></span><input value={fields.subtitle} onChange={(event) => update("subtitle", event.target.value)} maxLength={240} placeholder="A little more about the story" /></label>
          <label className="form-field"><span>Description <i>Required</i></span><textarea value={fields.description} onChange={(event) => update("description", event.target.value)} required minLength={20} maxLength={6000} rows={6} placeholder="What will readers discover between the covers?" /><small className="field-counter">{fields.description.length} / 6000</small></label>
          <div className="form-row"><label className="form-field"><span>Genre <i>Required</i></span><select value={fields.genre} onChange={(event) => update("genre", event.target.value)} required>{genres.map((genre) => <option key={genre}>{genre}</option>)}</select></label><label className="form-field"><span>Language</span><input value={fields.language} onChange={(event) => update("language", event.target.value)} required maxLength={60} /></label></div>
          <label className="form-field"><span>Tags <small>Optional · comma separated</small></span><input value={fields.tags} onChange={(event) => update("tags", event.target.value)} placeholder="slow-burn, found family, coastal" /><small className="field-hint">Up to 12 tags help the right readers find you.</small></label>
        </section>
        <section className="form-section"><div className="form-section__heading"><span>02</span><div><h2>The author</h2><p>A little context behind the pages.</p></div></div>
          <div className="form-row"><label className="form-field"><span>Author name <i>Required</i></span><input value={fields.authorName} onChange={(event) => update("authorName", event.target.value)} required maxLength={100} /></label><label className="form-field"><span>Author bio <small>Optional</small></span><input value={fields.authorBio} onChange={(event) => update("authorBio", event.target.value)} maxLength={1200} placeholder="A line or two about you" /></label></div>
        </section>
        <section className="form-section"><div className="form-section__heading"><span>03</span><div><h2>The files</h2><p>Give your book a face and a format.</p></div></div>
          <div className="file-upload-grid">
            <label className={`upload-dropzone upload-dropzone--cover ${cover ? "upload-dropzone--selected" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); if (event.dataTransfer.files[0]) setCover(event.dataTransfer.files[0]); }}>
              <input type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" onChange={(event) => setCover(event.target.files?.[0] ?? null)} />
              {coverPreview ? <><img className="cover-preview" src={coverPreview} alt="Cover preview" /><span className="upload-replace"><ImagePlus size={14} /> Replace cover</span></> : <><span className="upload-icon"><ImagePlus size={20} /></span><strong>Book cover</strong><small>PNG, JPG, WebP · up to {limits.cover} MB</small><span className="upload-browse">Choose image</span></>}
            </label>
            <label className={`upload-dropzone upload-dropzone--file ${dragging ? "upload-dropzone--dragging" : ""} ${file ? "upload-dropzone--selected" : ""}`} onDragOver={(event) => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={(event) => { event.preventDefault(); setDragging(false); if (event.dataTransfer.files[0]) setFile(event.dataTransfer.files[0]); }}>
              <input type="file" accept=".pdf,.epub,application/pdf,application/epub+zip" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
              {file ? <><span className="upload-icon"><FileText size={20} /></span><strong>{file.name}</strong><small>{(file.size / (1024 * 1024)).toFixed(1)} MB · Ready to upload</small><span className="upload-browse">Choose another</span></> : <><span className="upload-icon"><UploadCloud size={20} /></span><strong>Manuscript file</strong><small>PDF or EPUB · up to {limits.book} MB</small><span className="upload-browse">Choose file</span></>}
            </label>
          </div>
          <div className="upload-security"><CircleHelp size={15} /><span>Your manuscript stays yours. Files are stored securely and only published books are available to readers.</span></div>
        </section>
      </div>
      <aside className="upload-form__aside"><div className="publish-card"><span className="section-kicker">When you're ready</span><h3>Choose your<br /><em>next step.</em></h3><p>You can share your book with readers now, or keep it in your studio while you work on it.</p><label className={`publish-choice ${fields.status === "draft" ? "publish-choice--selected" : ""}`}><input type="radio" name="status" checked={fields.status === "draft"} onChange={() => update("status", "draft")} /><span><strong>Save as a draft</strong><small>Only you can see this book.</small></span><span className="choice-indicator" /></label><label className={`publish-choice ${fields.status === "published" ? "publish-choice--selected" : ""}`}><input type="radio" name="status" checked={fields.status === "published"} onChange={() => update("status", "published")} /><span><strong>Publish publicly</strong><small>Let readers discover your work.</small></span><span className="choice-indicator" /></label><label className="download-choice"><input type="checkbox" checked={fields.allowDownload} onChange={(event) => update("allowDownload", event.target.checked)} /><span>Allow reader downloads</span></label>{error && <div className="form-error" role="alert">{error}</div>}{progress !== null && <div className="upload-progress"><div><span>{progress < 100 ? "Uploading your book" : "Finishing up"}</span><span>{progress}%</span></div><span className="upload-progress__track"><i style={{ width: `${progress}%` }} /></span></div>}<button className="button button--gold button--wide" disabled={progress !== null}>{progress !== null ? <>Uploading · {progress}%</> : <>{fields.status === "published" ? "Publish your book" : "Save this draft"} <ArrowRight size={16} /></>}</button><p className="publish-note"><Check size={13} /> You can change these settings at any time.</p><Link className="cancel-upload" to="/dashboard"><X size={14} /> Cancel and go back</Link></div></aside>
    </form>
  </div>;
}
