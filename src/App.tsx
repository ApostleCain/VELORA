import { lazy, Suspense, useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { api, type UserResponse } from "./api";
import { isSupabaseConfigured, supabase } from "./supabase";
import { Footer, Header } from "./components/Layout";
import type { User } from "./types";
const AdminPage = lazy(() => import("./pages/AdminPage"));
const AuthPage = lazy(() => import("./pages/AuthPage"));
const BookPage = lazy(() => import("./pages/BookPage"));
const CompleteProfilePage = lazy(() => import("./pages/CompleteProfilePage"));
const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const DiscoverPage = lazy(() => import("./pages/DiscoverPage"));
const HomePage = lazy(() => import("./pages/HomePage"));
const UploadPage = lazy(() => import("./pages/UploadPage"));

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const location = useLocation();

  useEffect(() => {
    let active = true;
    const authClient = supabase;
    if (!isSupabaseConfigured || !authClient) {
      setAuthLoading(false);
      return;
    }

    const loadUser = async () => {
      try {
        const { data: { session }, error } = await authClient.auth.getSession();
        if (error) throw error;
        const current = session ? (await api.get<UserResponse>("/api/auth/me")).user : null;
        if (active) {
          setUser(current);
          setAuthError("");
        }
      } catch (reason) {
        if (active) {
          setUser(null);
          if (window.location.pathname === "/auth/callback") {
            const detail = reason instanceof Error ? `: ${reason.message}` : "";
            setAuthError(`Google sign-in succeeded, but VELORA couldn't load your profile${detail}`);
          }
        }
      } finally {
        if (active) setAuthLoading(false);
      }
    };
    void loadUser();
    const { data: { subscription } } = authClient.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session) {
        setUser(null);
        setAuthLoading(false);
      } else if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        if (event === "SIGNED_IN") setAuthLoading(true);
        window.setTimeout(() => {
          void api.get<UserResponse>("/api/auth/me")
            .then(({ user: current }) => {
              if (!active) return;
              setUser(current);
              setAuthError("");
            })
            .catch((reason: unknown) => {
              if (!active) return;
              setUser(null);
              if (window.location.pathname === "/auth/callback") {
                const detail = reason instanceof Error ? `: ${reason.message}` : "";
                setAuthError(`Google sign-in succeeded, but VELORA couldn't load your profile${detail}`);
              }
            })
            .finally(() => { if (active) setAuthLoading(false); });
        }, 0);
      }
    });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [location.pathname]);

  if (authLoading) return <div className="app-loader"><span className="loader-mark">V</span><span>Opening the reading room…</span></div>;
  if (user && !user.username && location.pathname !== "/complete-profile") {
    return <Navigate to="/complete-profile" replace />;
  }

  return (
    <>
      <Header user={user} onSignOut={() => setUser(null)} />
      <main>
        <Suspense fallback={<div className="page-loading"><span className="loader-mark">V</span>Turning the page…</div>}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/discover" element={<DiscoverPage />} />
            <Route path="/books/:id" element={<BookPage />} />
            <Route path="/login" element={user ? <Navigate to={user.role === "admin" ? "/admin" : "/dashboard"} replace /> : <AuthPage mode="login" />} />
            <Route path="/signup" element={user ? <Navigate to={user.role === "admin" ? "/admin" : "/dashboard"} replace /> : <AuthPage mode="signup" />} />
            <Route path="/auth/callback" element={user ? <Navigate to={user.role === "admin" ? "/admin" : "/dashboard"} replace /> : <AuthPage mode="login" initialError={authError} />} />
            <Route path="/complete-profile" element={user && !user.username ? <CompleteProfilePage user={user} onUserChange={setUser} /> : <Navigate to={user?.role === "admin" ? "/admin" : user ? "/dashboard" : "/login"} replace />} />
            <Route path="/dashboard" element={user ? <DashboardPage user={user} onUserChange={setUser} /> : <Navigate to="/login" replace state={{ from: location.pathname }} />} />
            <Route path="/dashboard/books/new" element={user ? <UploadPage user={user} /> : <Navigate to="/login" replace />} />
            <Route path="/dashboard/books/:id/edit" element={user ? <UploadPage user={user} /> : <Navigate to="/login" replace />} />
            <Route path="/admin" element={user?.role === "admin" ? <AdminPage /> : <Navigate to={user ? "/dashboard" : "/login"} replace />} />
            <Route path="*" element={<div className="not-found"><span>404 / A quiet page</span><h1>This page wandered off.</h1><p>We couldn't find what you were looking for.</p><a className="button button--gold" href="/">Back to the reading room</a></div>} />
          </Routes>
        </Suspense>
      </main>
      <Footer />
    </>
  );
}
