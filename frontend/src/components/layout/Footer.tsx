import React, { useState } from 'react';
import { useRouter } from '../../lib/router';
import { QrCode, Shield, MapPin, Phone, Mail, Sparkles, Smartphone, Download } from 'lucide-react';
import { DEMO_RESTAURANT_ID, DEMO_TABLES } from '../../lib/demoData';
import { InstallAppModal } from '../common/InstallAppModal';

export const Footer: React.FC = () => {
  const { navigate } = useRouter();
  const [isInstallModalOpen, setIsInstallModalOpen] = useState(false);

  return (
    <footer className="bg-stone-900 text-stone-300 pt-16 pb-12 border-t border-stone-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10 pb-12 border-b border-stone-800">
          {/* Company & Product column */}
          <div className="space-y-4 md:col-span-1">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-xl bg-orange-600 text-white flex items-center justify-center font-bold">
                <QrCode className="w-5 h-5" />
              </div>
              <div>
                <span className="font-bold text-white text-base tracking-tight block">
                  VSW QR Restaurant OS
                </span>
                <span className="text-[11px] text-stone-400">
                  By VSW Data Solutions
                </span>
              </div>
            </div>
            <p className="text-xs text-stone-400 leading-relaxed">
              India-ready table QR ordering, digital menus, and live kitchen management built for independent restaurants, cafés, and QSRs.
            </p>
            <div className="pt-2 flex items-center gap-2 text-xs text-stone-400">
              <MapPin className="w-3.5 h-3.5 text-orange-500" />
              <span>Bengaluru, Karnataka, India</span>
            </div>
          </div>

          {/* Product links */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-white uppercase tracking-wider">
              Product &amp; Technology
            </h4>
            <ul className="space-y-2 text-xs text-stone-400">
              <li>
                <button
                  onClick={() => navigate('/features')}
                  className="hover:text-white transition"
                >
                  Core Features
                </button>
              </li>
              <li>
                <button
                  onClick={() => navigate(`/menu/${DEMO_RESTAURANT_ID}/Table%201?t=${encodeURIComponent(DEMO_TABLES[0].qrToken)}`)}
                  className="hover:text-white transition flex items-center gap-1.5"
                >
                  <span>Customer QR Experience</span>
                  <span className="bg-orange-500/20 text-orange-400 text-[10px] px-1 rounded">Live Demo</span>
                </button>
              </li>
              <li>
                <button
                  onClick={() => navigate('/app')}
                  className="hover:text-white transition"
                >
                  Kitchen Display (KDS) &amp; Dashboard
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => setIsInstallModalOpen(true)}
                  className="hover:text-white transition flex items-center gap-1.5 text-stone-400 text-left"
                  title="Install Android App / Fix APK Parse Issue"
                >
                  <Smartphone className="w-3.5 h-3.5 text-stone-400" />
                  <span>Android App (APK / PWA)</span>
                </button>
              </li>
            </ul>
          </div>

          {/* Company & Role Portals */}
          <div className="space-y-3">
            <h4 className="text-xs font-semibold text-white uppercase tracking-wider">
              Role Portals &amp; Support
            </h4>
            <ul className="space-y-2 text-xs text-stone-400">
              <li>
                <button
                  onClick={() => navigate('/about')}
                  className="hover:text-white transition"
                >
                  About Our Mission
                </button>
              </li>
              <li>
                <button
                  onClick={() => navigate('/contact')}
                  className="hover:text-white transition"
                >
                  Book a Restaurant Demo
                </button>
              </li>
              <li>
                <button
                  onClick={() => navigate('/login')}
                  className="hover:text-white transition"
                >
                  Restaurant Owner Sign In
                </button>
              </li>
              <li>
                <button
                  onClick={() => navigate('/waiter-login')}
                  className="hover:text-white transition"
                >
                  Separate Waiter Login
                </button>
              </li>
              <li>
                <button
                  onClick={() => navigate('/kitchen')}
                  className="hover:text-white transition"
                >
                  Kitchen KDS Terminal
                </button>
              </li>
              <li>
                <button
                  onClick={() => navigate('/super-admin')}
                  className="hover:text-orange-400 transition font-medium"
                >
                  VSW Super 360 Console
                </button>
              </li>
            </ul>
          </div>

          {/* Operational Trust & Indian Context */}
          <div className="space-y-3 bg-stone-800/40 p-4 rounded-xl border border-stone-800">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <Shield className="w-4 h-4 text-emerald-400" />
              <span>Dine-In Architecture</span>
            </div>
            <p className="text-[11px] text-stone-400 leading-normal">
              Designed specifically for counter-settled dine-in service in India. Stored in integer paise with zero floating-point error, operating on Asia/Kolkata day boundaries.
            </p>
            <div className="text-[11px] text-amber-400/90 font-medium">
              Notice: Pilot version for evaluation and partner trial.
            </div>
          </div>
        </div>

        {/* Bottom copyright */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-stone-500">
          <div>
            &copy; {new Date().getFullYear()} VSW Data Solutions. All rights reserved.
          </div>
          <div className="flex flex-wrap items-center gap-4 sm:gap-6">
            <span>Currency: INR (₹)</span>
            <span>Timezone: Asia/Kolkata</span>
            <span>Pure Dine-In OS</span>
            <button
              type="button"
              onClick={() => setIsInstallModalOpen(true)}
              className="hover:text-stone-300 transition flex items-center gap-1 text-[11px] text-stone-400"
              title="Install Android App / Fix APK Parse Issue"
            >
              <Smartphone className="w-3 h-3" />
              <span>Android App</span>
            </button>
          </div>
        </div>
      </div>

      <InstallAppModal
        isOpen={isInstallModalOpen}
        onClose={() => setIsInstallModalOpen(false)}
      />
    </footer>
  );
};
