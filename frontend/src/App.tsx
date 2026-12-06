import React from 'react';
import { RouterProvider, useRouter } from './lib/router';
import { AuthProvider } from './context/AuthContext';
import { Navbar } from './components/layout/Navbar';
import { Footer } from './components/layout/Footer';
import { LandingPage } from './pages/marketing/LandingPage';
import { FeaturesPage } from './pages/marketing/FeaturesPage';
import { PricingPage } from './pages/marketing/PricingPage';
import { AboutPage } from './pages/marketing/AboutPage';
import { ContactPage } from './pages/marketing/ContactPage';
import { LoginPage } from './pages/auth/LoginPage';
import { SignupPage } from './pages/auth/SignupPage';
import { RestaurantApp } from './pages/app/RestaurantApp';
import { WaiterAppPage } from './pages/app/WaiterAppPage';
import { KitchenAppPage } from './pages/app/KitchenAppPage';
import { SuperAdminPage } from './pages/app/SuperAdminPage';
import { WaiterLoginPage } from './pages/auth/WaiterLoginPage';
import { CustomerMenu } from './pages/customer/CustomerMenu';
import { OrderStatusPage } from './pages/customer/OrderStatusPage';

const AppContent: React.FC = () => {
  const { path } = useRouter();

  // 1. Customer-facing Table QR Menu route
  if (path.startsWith('/menu') || path.startsWith('/r/')) {
    return <CustomerMenu />;
  }

  // 2. Customer-facing Live Order Status Tracker
  if (path.startsWith('/order-status')) {
    return <OrderStatusPage />;
  }

  // 3. VSW Super 360 Full-Access Root Admin Console
  if (path.startsWith('/super-admin')) {
    return <SuperAdminPage />;
  }

  // 4. Separate Waiter Login & Dedicated Floor Waiter Order-Ready App
  if (path.startsWith('/waiter-login')) {
    return <WaiterLoginPage />;
  }
  if (path.startsWith('/waiter')) {
    return <WaiterAppPage />;
  }

  // 5. Separate Kitchen KDS Display Terminal
  if (path.startsWith('/kitchen')) {
    return <KitchenAppPage />;
  }

  // 6. Restaurant Owner & Manager Admin Dashboard
  if (path.startsWith('/app') || path.startsWith('/dashboard')) {
    return <RestaurantApp />;
  }

  // 7. Marketing & Public Pages with Navbar + Footer
  const renderPublicPage = () => {
    switch (path) {
      case '/features':
        return <FeaturesPage />;
      case '/pricing':
        return <PricingPage />;
      case '/about':
        return <AboutPage />;
      case '/contact':
        return <ContactPage />;
      case '/login':
        return <LoginPage />;
      case '/signup':
        return <SignupPage />;
      case '/':
      default:
        return <LandingPage />;
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-white text-stone-900 selection:bg-orange-100 selection:text-orange-900 font-sans">
      <Navbar />
      <div className="flex-1">{renderPublicPage()}</div>
      <Footer />
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <RouterProvider>
        <AppContent />
      </RouterProvider>
    </AuthProvider>
  );
}
