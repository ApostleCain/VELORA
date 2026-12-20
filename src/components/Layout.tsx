import { BookOpen, ChevronDown, Menu, PenLine, Search, UserRound, X } from "lucide-react";
import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { requireSupabase } from "../supabase";
import type { User } from "../types";

export function Header({ user, onSignOut }: { user: User | null; onSignOut: () => void }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  async function signOut() {
    try {
      const { error } = await requireSupabase().auth.signOut();
      if (error) throw error;
      onSignOut();
      navigate("/");
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Could not sign out.");
    }
  }

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" to="/" aria-label="VELORA home">
          <span className="brand-mark"><BookOpen size={18} strokeWidth={1.6} /></span>
          <span>VELORA<span className="brand-period">.</span></span>
        </Link>
        <button className="mobile-menu-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? "Close menu" : "Open menu"}>
          {menuOpen ? <X size={21} /> : <Menu size={21} />}
        </button>
        <nav className={`main-nav ${menuOpen ? "main-nav--open" : ""}`} aria-label="Main navigation">
          <NavLink to="/discover" onClick={() => setMenuOpen(false)}>Explore</NavLink>
          <a href="/#authors" onClick={() => setMenuOpen(false)}>For authors</a>
        </nav>
        <div className="header-actions">
          <button className="icon-button header-search" onClick={() => navigate("/discover")} aria-label="Search books"><Search size={18} /></button>
          {user ? (
            <div className="header-user">
              <Link to={user.role === "admin" ? "/admin" : "/dashboard"} className="header-user__profile">
                <span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span>
                <span className="header-user__name">{user.name.split(" ")[0]}</span>
                <ChevronDown size={14} />
              </Link>
              <div className="header-user__menu">
                <Link to="/dashboard"><PenLine size={15} /> Author studio</Link>
                {user.role === "admin" && <Link to="/admin"><UserRound size={15} /> Administration</Link>}
                <button onClick={signOut}><X size={15} /> Sign out</button>
              </div>
            </div>
          ) : (
            <>
              <Link className="header-login" to="/login">Sign in</Link>
              <Link className="button button--small button--gold" to="/signup">Start publishing <span>↗</span></Link>
            </>
          )}
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-brand">
          <Link className="brand" to="/"><span className="brand-mark"><BookOpen size={18} /></span><span>VELORA<span className="brand-period">.</span></span></Link>
          <p>For stories that stay with you.<br />An independent home for remarkable books.</p>
        </div>
        <div className="footer-links">
          <div><span className="footer-heading">Discover</span><Link to="/discover">All books</Link><Link to="/discover?sort=popular">Reader favorites</Link></div>
          <div><span className="footer-heading">Create</span><Link to="/signup">Publish with us</Link><Link to="/login">Author studio</Link></div>
          <div><span className="footer-heading">VELORA</span><Link to="/discover">For readers</Link><Link to="/#about">Our story</Link></div>
        </div>
      </div>
      <div className="footer-bottom"><span>© {new Date().getFullYear()} VELORA Publishing. For the love of the written word.</span><span>Made for readers, everywhere.</span></div>
    </footer>
  );
}
