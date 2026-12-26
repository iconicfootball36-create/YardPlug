import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { MarketplaceProvider } from './app/MarketplaceContext';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AdminPage } from './features/admin/AdminPage';
import { AuthPage } from './features/authentication/AuthPage';
import { BookingsPage } from './features/bookings/BookingsPage';
import { CartPage } from './features/cart/CartPage';
import { CheckoutPage } from './features/checkout/CheckoutPage';
import { ExplorePage } from './features/home/ExplorePage';
import { HomePage } from './features/home/HomePage';
import { MessagesPage } from './features/messages/MessagesPage';
import { NotificationCentrePage } from './features/notifications/NotificationCentrePage';
import { NotificationSettingsPage } from './features/notifications/NotificationSettingsPage';
import {
  ONBOARDING_STORAGE_KEY,
  OnboardingExperience,
} from './features/onboarding/OnboardingExperience';
import { OrdersPage } from './features/orders/OrdersPage';
import { ProductDetailsPage } from './features/products/ProductDetailsPage';
import { ProfilePage } from './features/profile/ProfilePage';
import { ServiceDetailsPage } from './features/services/ServiceDetailsPage';
import { SellPage } from './features/vendors/SellPage';

const ScrollToTop: React.FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
};

const AppContent: React.FC = () => {
  const navigate = useNavigate();
  const [showOnboarding, setShowOnboarding] = useState(false);

  useEffect(() => {
    const handleReplay = () => setShowOnboarding(true);
    window.addEventListener('yardplug:replay-onboarding', handleReplay);
    return () => window.removeEventListener('yardplug:replay-onboarding', handleReplay);
  }, []);

  const markSeen = () => {
    try {
      localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
    setShowOnboarding(false);
  };

  if (showOnboarding) {
    return (
      <OnboardingExperience
        onSkip={() => {
          markSeen();
          navigate('/');
        }}
        onGetStarted={() => {
          markSeen();
          navigate('/');
        }}
        onLogin={() => {
          markSeen();
          navigate('/auth');
        }}
      />
    );
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/explore" element={<ExplorePage />} />
        <Route path="/products/:productId" element={<ProductDetailsPage />} />
        <Route path="/services/:serviceId" element={<ServiceDetailsPage />} />
        <Route path="/cart" element={<CartPage />} />
        <Route path="/checkout" element={<CheckoutPage />} />
        <Route path="/orders" element={<OrdersPage />} />
        <Route path="/bookings" element={<BookingsPage />} />
        <Route path="/notifications" element={<NotificationCentrePage />} />
        <Route path="/settings/notifications" element={<NotificationSettingsPage />} />
        <Route path="/messages" element={<MessagesPage />} />
        <Route path="/messages/:conversationId" element={<MessagesPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/sell" element={<SellPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <MarketplaceProvider>
        <BrowserRouter>
          <ScrollToTop />
          <AppContent />
        </BrowserRouter>
      </MarketplaceProvider>
    </ErrorBoundary>
  );
}
