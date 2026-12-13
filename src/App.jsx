import { lazy, Suspense, useEffect, useState } from 'react'
import { Routes, Route, Outlet, Navigate, Link } from 'react-router-dom'
import { STATIC_MODE } from './config.js'
import { api } from './api.js'
import { CartProvider } from './context/CartContext.jsx'
import Navbar from './components/Navbar.jsx'
import Home from './pages/Home.jsx'
import About from './pages/About.jsx'
import Branches from './pages/Branches.jsx'
import Book from './pages/Book.jsx'
import Pharmacy from './pages/Pharmacy.jsx'
import Track from './pages/Track.jsx'
import Ask from './pages/Ask.jsx'
import PharmacyStatic from './pages/static/PharmacyStatic.jsx'
/* The staff console loads only when someone opens /admin, so patients never download it. */
const AdminRoutes = lazy(() => import('./pages/admin/AdminRoutes.jsx'))
import './App.css'
import './pages.css'
import './mobile.css'
import './senior-ui.css'

/* Site-wide bar for the announcement the superadmin pinned (one at a time) */
function AnnouncementBar() {
  const [pinned, setPinned] = useState(null)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    if (STATIC_MODE) return
    api
      .get('/announcements?pinned=1&limit=1')
      .then((items) => setPinned(items[0] || null))
      .catch(() => {})
  }, [])

  if (!pinned || dismissed || sessionStorage.getItem(`ls-ann-${pinned.id}`)) return null

  const dismiss = () => {
    sessionStorage.setItem(`ls-ann-${pinned.id}`, '1')
    setDismissed(true)
  }

  return (
    <div className="ann-bar" role="status">
      <Link to="/#news" className="ann-bar-text">
        <strong>{pinned.category === 'hiring' ? "We're hiring" : 'Announcement'}:</strong> {pinned.title}
      </Link>
      <button type="button" className="ann-bar-close" onClick={dismiss} aria-label="Dismiss announcement">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
          <path d="M18 6 6 18M6 6l12 12" />
        </svg>
      </button>
    </div>
  )
}

function PublicLayout() {
  return (
    <div className="pub-shell">
      <AnnouncementBar />
      <Navbar />
      <main>
        <Outlet />
      </main>
    </div>
  )
}

/* Pre-approval informational site: no bookings, ordering, tracking, or admin.
   Flip STATIC_MODE in src/config.js to restore the full system. */
function StaticApp() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/branches" element={<Branches />} />
        <Route path="/pharmacy" element={<PharmacyStatic />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}

function FullApp() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<About />} />
        <Route path="/branches" element={<Branches />} />
        <Route path="/book" element={<Book />} />
        <Route path="/pharmacy" element={<Pharmacy />} />
        <Route path="/track" element={<Track />} />
        <Route path="/ask" element={<Ask />} />
      </Route>
      <Route
        path="/admin/*"
        element={
          <Suspense fallback={<p className="adm-loading">Loading the console…</p>}>
            <AdminRoutes />
          </Suspense>
        }
      />
    </Routes>
  )
}

function App() {
  return <CartProvider>{STATIC_MODE ? <StaticApp /> : <FullApp />}</CartProvider>
}

export default App
