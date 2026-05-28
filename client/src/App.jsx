import React, { useState } from 'react';
import { Routes, Route, NavLink, useLocation } from 'react-router-dom';
import Tour, { useTourNeeded } from './components/Tour.jsx';
import DemoTour from './components/DemoTour.jsx';
import Home from './pages/Home.jsx';
import Library from './pages/Library.jsx';
import NodeDetail from './pages/NodeDetail.jsx';
import NodeMap from './pages/NodeMap.jsx';
import Admin from './pages/Admin.jsx';
import Visualize from './pages/Visualize.jsx';
import AddArticle from './pages/AddArticle.jsx';
import Import from './pages/Import.jsx';
import Connect from './pages/Connect.jsx';
import LivingEssay from './pages/LivingEssay.jsx';
import EssayView from './pages/EssayView.jsx';
import EssayViewSimple from './pages/EssayViewSimple.jsx';
import EmbedDaily from './pages/EmbedDaily.jsx';
import EmbedAddArticle from './pages/EmbedAddArticle.jsx';
import DailyArchive from './pages/DailyArchive.jsx';
import ShelfPage from './pages/ShelfPage.jsx';
import EmbedShelf from './pages/EmbedShelf.jsx';
import GalleryPage from './pages/GalleryPage.jsx';
import EmbedGallery from './pages/EmbedGallery.jsx';
import EmbedMap from './pages/EmbedMap.jsx';
import Pictorial from './pages/Pictorial.jsx';
import Jigsaw from './pages/Jigsaw.jsx';
import Lineage from './pages/Lineage.jsx';
import Span from './pages/Span.jsx';
import useAuth from './useAuth.js';
import { signIn, signOut } from './firebase.js';

function AuthButton() {
  const { user, ready, canWrite } = useAuth();
  if (!ready) return null;
  if (!user) {
    return (
      <button
        type="button"
        onClick={() => signIn().catch(e => alert(e.message))}
        style={{
          background: 'transparent',
          border: '1px solid var(--border)',
          color: 'var(--text-muted)',
          fontFamily: 'var(--font-mono)',
          fontSize: '0.7rem',
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          padding: '0.3rem 0.7rem',
          borderRadius: 3,
          cursor: 'pointer',
        }}
      >Sign in</button>
    );
  }
  const label = canWrite ? (user.email || 'signed in') : `${user.email} · view only`;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
      <span style={{
        fontFamily: 'var(--font-mono)',
        fontSize: '0.65rem',
        color: canWrite ? 'var(--gold-dim)' : 'var(--text-muted)',
        letterSpacing: '0.05em',
      }}>{label}</span>
      <button
        type="button"
        onClick={() => signOut()}
        style={{
          background: 'transparent',
          border: '1px solid var(--border)',
          color: 'var(--text-muted)',
          fontFamily: 'var(--font-mono)',
          fontSize: '0.65rem',
          letterSpacing: '0.05em',
          padding: '0.25rem 0.55rem',
          borderRadius: 3,
          cursor: 'pointer',
        }}
      >Sign out</button>
    </div>
  );
}

function AppShell({ children }) {
  const tourNeeded = useTourNeeded();
  const [showTour, setShowTour] = useState(tourNeeded);

  return (
    <div className="app">
      {showTour && <Tour onComplete={() => setShowTour(false)} />}
      <nav className="nav">
        <NavLink to="/" end className="nav-brand">Chapel</NavLink>
        <div className="nav-links">
          <NavLink to="/library" className={({ isActive }) => isActive ? 'active' : ''}>Chapel</NavLink>
          <NavLink to="/shelf" className={({ isActive }) => isActive ? 'active' : ''}>Shelf</NavLink>
          <NavLink to="/gallery" className={({ isActive }) => isActive ? 'active' : ''}>Gallery</NavLink>
          <NavLink to="/map" className={({ isActive }) => isActive ? 'active' : ''}>Constellation</NavLink>
          <NavLink to="/visualize" className={({ isActive }) => isActive ? 'active' : ''}>Visualize</NavLink>
          <NavLink to="/pictorial" className={({ isActive }) => isActive ? 'active' : ''}>Pictorial</NavLink>
          <NavLink to="/jigsaw" className={({ isActive }) => isActive ? 'active' : ''}>Jigsaw</NavLink>
          <NavLink to="/lineage" className={({ isActive }) => isActive ? 'active' : ''}>Lineage</NavLink>
          <NavLink to="/span" className={({ isActive }) => isActive ? 'active' : ''}>Span</NavLink>
          <NavLink to="/daily" className={({ isActive }) => isActive ? 'active' : ''}>Daily</NavLink>
          <NavLink to="/connect" className={({ isActive }) => isActive ? 'active' : ''}>Connect</NavLink>
          <NavLink to="/essay" className={({ isActive }) => isActive ? 'active' : ''}>Essay</NavLink>
        </div>
        <AuthButton />
      </nav>
      <main className="main">{children}</main>
    </div>
  );
}

export default function App() {
  const location = useLocation();
  const [demoActive, setDemoActive] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('demo') === '1') {
      sessionStorage.setItem('chapel-demo', '1');
      // Always start a fresh run when ?demo=1 is hit — don't resume from a stale step
      sessionStorage.removeItem('chapel-demo-step');
      return true;
    }
    return sessionStorage.getItem('chapel-demo') === '1';
  });

  // Clear session storage when demo ends
  const endDemo = () => {
    sessionStorage.removeItem('chapel-demo');
    setDemoActive(false);
  };

  // Embeddable daily visualization — render bare, no nav, iframe-friendly
  if (location.pathname.startsWith('/embed/')) {
    return (
      <Routes>
        <Route path="/embed/daily" element={<EmbedDaily />} />
        <Route path="/embed/add-article" element={<EmbedAddArticle />} />
        <Route path="/embed/shelf" element={<EmbedShelf />} />
        <Route path="/embed/gallery" element={<EmbedGallery />} />
        <Route path="/embed/map" element={<EmbedMap />} />
      </Routes>
    );
  }

  // Public essay view — render WITHOUT the nav bar
  if (location.pathname.startsWith('/read/')) {
    return (
      <>
        {demoActive && <DemoTour onEnd={endDemo} />}
        <Routes>
          <Route path="/read/:essayId" element={<EssayViewSimple />} />
          <Route path="/read/:essayId/canvas" element={<EssayView />} />
        </Routes>
      </>
    );
  }

  return (
    <AppShell>
      {demoActive && <DemoTour onEnd={endDemo} />}
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/library" element={<Library />} />
        <Route path="/node/:id" element={<NodeDetail />} />
        <Route path="/map" element={<NodeMap />} />
        <Route path="/visualize" element={<Visualize />} />
        <Route path="/pictorial" element={<Pictorial />} />
        <Route path="/jigsaw" element={<Jigsaw />} />
        <Route path="/lineage" element={<Lineage />} />
        <Route path="/span" element={<Span />} />
        <Route path="/daily" element={<DailyArchive />} />
        <Route path="/shelf" element={<ShelfPage />} />
        <Route path="/gallery" element={<GalleryPage />} />
        <Route path="/article" element={<AddArticle />} />
        <Route path="/connect" element={<Connect />} />
        <Route path="/essay" element={<LivingEssay />} />
        <Route path="/essay/:essayId" element={<LivingEssay />} />
        <Route path="/import" element={<Import />} />
        <Route path="/admin" element={<Admin />} />
      </Routes>
    </AppShell>
  );
}
