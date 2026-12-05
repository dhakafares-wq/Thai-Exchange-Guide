import { MotionConfig } from 'motion/react';
import { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ThemeProvider } from './lib/theme.tsx';
import { AdminDashboardPage } from './pages/AdminDashboardPage.tsx';
import { BookingStatusPage } from './pages/BookingStatusPage.tsx';
import { BranchDetailPage } from './pages/BranchDetailPage.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { OnlinePage } from './pages/OnlinePage.tsx';
import { PartnerPortalPage } from './pages/PartnerPortalPage.tsx';
import { ShopsPage } from './pages/ShopsPage.tsx';

function ScrollManager() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const targetId = hash.slice(1);
      window.requestAnimationFrame(() => {
        const el = document.getElementById(targetId);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
      return;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash]);

  return null;
}

export default function App() {
  return (
    <ThemeProvider>
      <MotionConfig reducedMotion="user">
        <BrowserRouter>
          <ScrollManager />
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/shops" element={<ShopsPage />} />
            <Route path="/shops/:slug" element={<BranchDetailPage />} />
            <Route path="/online" element={<OnlinePage />} />
            <Route path="/booking/:token" element={<BookingStatusPage />} />
            <Route path="/partner" element={<PartnerPortalPage />} />
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </MotionConfig>
    </ThemeProvider>
  );
}
