import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { MarketplaceProvider } from './app/MarketplaceContext';
import { AppShell } from './components/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomePage } from './features/home/HomePage';
import {
  ONBOARDING_STORAGE_KEY,
  OnboardingExperience,
} from './features/onboarding/OnboardingExperience';

const AdminPage = lazy(() => import('./features/admin/AdminPage').then((m) => ({ default: m.AdminPage })));
const AuthPage = lazy(() => import('./features/authentication/AuthPage').then((m) => ({ default: m.AuthPage })));
const BookingsPage = lazy(() => import('./features/bookings/BookingsPage').then((m) => ({ default: m.BookingsPage })));
const CartPage = lazy(() => import('./features/cart/CartPage').then((m) => ({ default: m.CartPage })));
const CheckoutPage = lazy(() => import('./features/checkout/CheckoutPage').then((m) => ({ default: m.CheckoutPage })));
const ExplorePage = lazy(() => import('./features/home/ExplorePage').then((m) => ({ default: m.ExplorePage })));
const MessagesPage = lazy(() => import('./features/messages/MessagesPage').then((m) => ({ default: m.MessagesPage })));
const NotificationCentrePage = lazy(() =>
  import('./features/notifications/NotificationCentrePage').then((m) => ({ default: m.NotificationCentrePage }))
);
const NotificationSettingsPage = lazy(() =>
  import('./features/notifications/NotificationSettingsPage').then((m) => ({ default: m.NotificationSettingsPage }))
);
const OrdersPage = lazy(() => import('./features/orders/OrdersPage').then((m) => ({ default: m.OrdersPage })));
const ProductDetailsPage = lazy(() =>
  import('./features/products/ProductDetailsPage').then((m) => ({ default: m.ProductDetailsPage }))
);
const ProfilePage = lazy(() => import('./features/profile/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const ServiceDetailsPage = lazy(() =>
  import('./features/services/ServiceDetailsPage').then((m) => ({ default: m.ServiceDetailsPage }))
);
const SellPage = lazy(() => import('./features/vendors/SellPage').then((m) => ({ default: m.SellPage })));
const StoreProfilePage = lazy(() =>
  import('./features/vendors/StoreProfilePage').then((m) => ({ default: m.StoreProfilePage }))
);
const WhySellPage = lazy(() =>
  import('./features/vendors/WhySellPage').then((m) => ({ default: m.WhySellPage }))
);

const RouteFallback: React.FC = () => (
  <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-8 pb-12">
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3 animate-pulse">
      <div className="h-5 w-40 bg-slate-200 rounded" />
      <div className="h-4 w-72 bg-slate-100 rounded" />
      <div className="h-28 w-full bg-slate-100 rounded-xl" />
    </div>
  </div>
);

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
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/explore" element={<ExplorePage />} />
          <Route path="/products/:productId" element={<ProductDetailsPage />} />
          <Route path="/services/:serviceId" element={<ServiceDetailsPage />} />
          <Route path="/stores/:storeId" element={<StoreProfilePage />} />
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
          <Route path="/why-sell" element={<WhySellPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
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
