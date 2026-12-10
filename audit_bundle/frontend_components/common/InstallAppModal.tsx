import React from 'react';
import { X, Smartphone, CheckCircle, ShieldCheck, Download, AlertTriangle, ArrowRight, Chrome, Apple } from 'lucide-react';
import { usePWAInstall } from '../../lib/usePWAInstall';

interface InstallAppModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({ isOpen, onClose }) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();

  if (!isOpen) return null;

  const handleInstallClick = async () => {
    const success = await install();
    if (success) {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl relative my-8 border border-stone-100 text-stone-900 animate-in fade-in zoom-in duration-200">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-stone-400 hover:text-stone-700 p-2 rounded-xl hover:bg-stone-100 transition"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Modal Header */}
        <div className="flex items-center gap-3 mb-4">
          <div className="w-12 h-12 rounded-2xl bg-orange-600 text-white flex items-center justify-center font-bold shadow-md shadow-orange-600/20 shrink-0">
            <Smartphone className="w-6 h-6" />
          </div>
          <div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-orange-50 border border-orange-200 text-orange-700 text-[11px] font-semibold">
              <span>Android &amp; Tablet Ready</span>
            </div>
            <h2 className="text-lg font-bold text-stone-900">
              Install VSW OS on Android
            </h2>
          </div>
        </div>

        {/* Status / Parse Problem Notice */}
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 mb-5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-800 leading-relaxed">
              <span className="font-bold block text-amber-900 mb-0.5">
                Fixing Android &quot;Problem while parsing the package&quot;
              </span>
              Modern Android devices reject manual raw APK file downloads due to security signature checks. The official, secure method for VSW OS is installing via <strong>Android WebAPK (PWA)</strong>, which installs a genuine Android app onto your home screen and app drawer in 1 tap without any parse errors.
            </div>
          </div>
        </div>

        {/* If Installable directly via Chrome prompt */}
        {isInstallable && !isInstalled && (
          <div className="mb-5">
            <button
              onClick={handleInstallClick}
              className="w-full py-3.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-orange-600/20 transition"
            >
              <Download className="w-4 h-4" />
              <span>Install Official Android App Now</span>
            </button>
            <p className="text-[11px] text-center text-stone-500 mt-2">
              Installs direct from Google Chrome &bull; Zero configuration &bull; Instant offline launch
            </p>
          </div>
        )}

        {/* Step-by-Step for Android Chrome */}
        <div className="space-y-3 mb-5">
          <h3 className="text-xs font-bold text-stone-800 uppercase tracking-wider flex items-center gap-1.5">
            <Chrome className="w-3.5 h-3.5 text-stone-600" />
            <span>How to Install on Android in 3 Seconds</span>
          </h3>

          <div className="grid grid-cols-1 gap-2.5">
            <div className="flex items-start gap-3 bg-stone-50 p-3 rounded-xl border border-stone-200/80">
              <div className="w-6 h-6 rounded-lg bg-orange-100 text-orange-700 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                1
              </div>
              <div className="text-xs text-stone-700">
                Open this app in <strong>Google Chrome</strong> or <strong>Samsung Internet</strong> on your phone.
              </div>
            </div>

            <div className="flex items-start gap-3 bg-stone-50 p-3 rounded-xl border border-stone-200/80">
              <div className="w-6 h-6 rounded-lg bg-orange-100 text-orange-700 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                2
              </div>
              <div className="text-xs text-stone-700">
                Tap the <strong>three dots menu (&#8942;)</strong> in the top right corner of Chrome.
              </div>
            </div>

            <div className="flex items-start gap-3 bg-stone-50 p-3 rounded-xl border border-stone-200/80">
              <div className="w-6 h-6 rounded-lg bg-orange-100 text-orange-700 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                3
              </div>
              <div className="text-xs text-stone-700">
                Tap <strong>&quot;Install app&quot;</strong> (or &quot;Add to Home screen&quot;) and confirm <strong>Install</strong>.
              </div>
            </div>
          </div>
        </div>

        {/* App benefits checklist */}
        <div className="bg-stone-50/80 rounded-2xl p-4 border border-stone-100 mb-5">
          <span className="text-[11px] font-bold text-stone-600 uppercase tracking-wider block mb-2">
            Why Use Android WebAPK over raw APK:
          </span>
          <div className="grid grid-cols-2 gap-2 text-[11px] text-stone-600">
            <div className="flex items-center gap-1.5">
              <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Full-screen standalone UI</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Instant automatic updates</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Zero parse error risk</span>
            </div>
            <div className="flex items-center gap-1.5">
              <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Offline menu caching</span>
            </div>
          </div>
        </div>

        {/* Dismiss Button */}
        <button
          onClick={onClose}
          className="w-full py-2.5 px-4 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-semibold transition"
        >
          Got it, Close
        </button>
      </div>
    </div>
  );
};
