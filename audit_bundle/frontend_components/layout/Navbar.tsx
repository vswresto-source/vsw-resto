import React, { useState } from 'react';
import { useRouter } from '../../lib/router';
import { useAuth } from '../../context/AuthContext';
import { QrCode, Menu as MenuIcon, X, UtensilsCrossed, ArrowRight, ShieldCheck } from 'lucide-react';
import { DEMO_RESTAURANT_ID } from '../../lib/demoData';
import { ScanQRModal } from '../common/ScanQRModal';

export const Navbar: React.FC = () => {
  const { path, navigate } = useRouter();
  const { user, isDemoUser, signOut } = useAuth();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isScanModalOpen, setIsScanModalOpen] = useState(false);

  const navLinks = [
    { label: 'Product & Features', path: '/features' },
    { label: 'Pricing & Plans', path: '/pricing' },
    { label: 'About', path: '/about' },
    { label: 'Contact', path: '/contact' },
  ];

  const handleNav = (targetPath: string) => {
    navigate(targetPath);
    setMobileMenuOpen(false);
  };

  const isLoggedIn = !!user || isDemoUser;

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-stone-200">
      {/* Pilot Release Notice Banner */}
      <div className="bg-amber-500/10 border-b border-amber-500/20 text-amber-950 text-xs px-4 py-1.5 flex items-center justify-center gap-2 font-medium">
        <span className="inline-block w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
        <span>
          <strong>Pilot &amp; Development Release:</strong> Testing in progress with select partner restaurants in Bengaluru &amp; South India.
        </span>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16">
          {/* Brand Logo */}
          <div
            onClick={() => handleNav('/')}
            className="flex items-center gap-3 cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-orange-600 text-white flex items-center justify-center shadow-sm group-hover:bg-orange-700 transition">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-stone-900 tracking-tight text-lg">
                  VSW QR
                </span>
                <span className="text-xs uppercase tracking-wider font-semibold px-1.5 py-0.5 rounded bg-orange-100 text-orange-800">
                  Restaurant OS
                </span>
              </div>
              <div className="text-[11px] text-stone-500 tracking-wide">
                VSW Data Solutions
              </div>
            </div>
          </div>

          {/* Desktop Navigation Links */}
          <nav className="hidden md:flex items-center gap-1 text-sm font-medium text-stone-600">
            {navLinks.map((link) => {
              const active = path === link.path;
              return (
                <button
                  key={link.path}
                  onClick={() => handleNav(link.path)}
                  className={`px-3.5 py-2 rounded-lg transition ${
                    active
                      ? 'text-orange-600 bg-orange-50 font-semibold'
                      : 'hover:text-stone-900 hover:bg-stone-100'
                  }`}
                >
                  {link.label}
                </button>
              );
            })}
          </nav>

          {/* Action CTAs */}
          <div className="hidden md:flex items-center gap-3">
            {/* Quick Demo Customer Menu button */}
            <button
              onClick={() => setIsScanModalOpen(true)}
              className="text-xs font-semibold text-orange-950 bg-orange-50 hover:bg-orange-100 px-3 py-2 rounded-lg flex items-center gap-1.5 transition border border-orange-200 shadow-2xs"
              title="Scan Table QR to test ordering"
            >
              <QrCode className="w-3.5 h-3.5 text-orange-600" />
              <span>Scan QR Code</span>
            </button>

            {isLoggedIn ? (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleNav('/app')}
                  className="bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold px-4 py-2 rounded-lg transition flex items-center gap-1.5 shadow-sm"
                >
                  <span>Restaurant Dashboard</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={signOut}
                  className="text-stone-500 hover:text-stone-800 text-xs px-2.5 py-2"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleNav('/login')}
                  className="text-xs font-semibold text-stone-700 hover:text-stone-900 px-3 py-2 rounded-lg hover:bg-stone-50 transition"
                >
                  Sign In
                </button>
                <button
                  onClick={() => handleNav('/contact')}
                  className="bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold px-4 py-2 rounded-lg transition shadow-sm flex items-center gap-1.5"
                >
                  <span>Book a Demo</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Mobile hamburger button */}
          <div className="flex md:hidden items-center gap-2">
            <button
              onClick={() => setIsScanModalOpen(true)}
              className="text-[11px] font-semibold text-orange-700 bg-orange-50 border border-orange-200 px-2 py-1 rounded flex items-center gap-1"
            >
              <QrCode className="w-3 h-3 text-orange-600" />
              <span>Scan QR</span>
            </button>
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 rounded-lg text-stone-600 hover:text-stone-900 hover:bg-stone-100"
              aria-label="Toggle Menu"
            >
              {mobileMenuOpen ? <X className="w-6 h-6" /> : <MenuIcon className="w-6 h-6" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-stone-200 bg-white px-4 pt-2 pb-6 space-y-2">
          {navLinks.map((link) => (
            <button
              key={link.path}
              onClick={() => handleNav(link.path)}
              className="block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium text-stone-700 hover:bg-stone-100"
            >
              {link.label}
            </button>
          ))}
          <div className="pt-3 border-t border-stone-200 space-y-2">
            <button
              onClick={() => {
                setMobileMenuOpen(false);
                setIsScanModalOpen(true);
              }}
              className="w-full text-left px-3 py-2.5 rounded-lg text-sm font-semibold text-orange-950 bg-orange-50 border border-orange-200 flex items-center justify-between"
            >
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-orange-600" />
                <span>Scan Table QR Code</span>
              </div>
              <span className="text-[10px] bg-orange-600 text-white font-bold px-1.5 py-0.5 rounded">
                Live Demo
              </span>
            </button>

            {isLoggedIn ? (
              <>
                <button
                  onClick={() => handleNav('/app')}
                  className="w-full py-2.5 text-center text-sm font-semibold rounded-lg bg-stone-900 text-white"
                >
                  Restaurant Dashboard
                </button>
                <button
                  onClick={signOut}
                  className="w-full py-2 text-center text-xs text-stone-500"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  onClick={() => handleNav('/login')}
                  className="py-2.5 text-center text-sm font-medium rounded-lg border border-stone-300 text-stone-700"
                >
                  Sign In
                </button>
                <button
                  onClick={() => handleNav('/contact')}
                  className="py-2.5 text-center text-sm font-semibold rounded-lg bg-orange-600 text-white"
                >
                  Book Demo
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Live Scan QR Code Modal */}
      <ScanQRModal
        isOpen={isScanModalOpen}
        onClose={() => setIsScanModalOpen(false)}
      />
    </header>
  );
};
