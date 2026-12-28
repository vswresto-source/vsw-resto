import React from 'react';
import { useRouter } from '../../lib/router';
import { QrCode, Shield, MapPin, Target, CheckCircle, ArrowRight } from 'lucide-react';
import { DEMO_RESTAURANT_ID, DEMO_TABLES } from '../../lib/demoData';

export const AboutPage: React.FC = () => {
  const { navigate } = useRouter();

  return (
    <div className="bg-white text-stone-900 py-16 sm:py-24">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-16">
          <span className="text-xs font-bold uppercase tracking-wider text-orange-600 bg-orange-50 px-3 py-1 rounded-full border border-orange-200">
            About VSW Data Solutions
          </span>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-stone-900 mt-4 tracking-tight">
            Building Practical Restaurant Tech for India
          </h1>
          <p className="mt-4 text-sm sm:text-base text-stone-600 leading-relaxed">
            VSW Data Solutions builds focused, reliable software systems designed around the real-world operational realities of independent Indian food businesses.
          </p>
        </div>

        {/* Narrative */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-10 items-center mb-16">
          <div className="space-y-4 text-xs sm:text-sm text-stone-600 leading-relaxed">
            <h2 className="text-xl sm:text-2xl font-bold text-stone-900 tracking-tight">
              Why We Built VSW QR Restaurant OS
            </h2>
            <p>
              Independent Indian restaurants, Darshinis, family dining establishments, and cafés operate in fast-paced environments with rapid turnover, diverse customer preferences, and thin margins.
            </p>
            <p>
              Many existing software tools force restaurants into complex delivery aggregators taking 20-30% commissions, or demand expensive proprietary POS terminals costing tens of thousands of rupees.
            </p>
            <p>
              We created VSW QR Restaurant OS to give the restaurateur full control over their dine-in guest experience. With a simple printed QR standee on each table, guests order seamlessly while chefs and cashiers stay coordinated in real time.
            </p>
          </div>

          <div className="bg-stone-50 border border-stone-200 p-8 rounded-3xl space-y-6">
            <h3 className="text-sm font-bold uppercase tracking-wider text-stone-500">
              Our Core Architecture Principles
            </h3>

            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
                  <Target className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-stone-900">Zero Fluff, Real Utility</h4>
                  <p className="text-[11px] text-stone-600 mt-0.5">
                    No gimmicks. A rock-solid state machine from table scan to kitchen ticket and counter settlement.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                  <Shield className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-stone-900">Multi-Tenant Tenant Isolation</h4>
                  <p className="text-[11px] text-stone-600 mt-0.5">
                    Data for each restaurant is strictly separated with Cloud Firestore security rules.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-stone-900">Indian Ground Reality</h4>
                  <p className="text-[11px] text-stone-600 mt-0.5">
                    Paise-level accounting, UPI &amp; Cash counter settlement, and Asia/Kolkata day boundaries.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Company card */}
        <div className="border border-stone-200 rounded-3xl p-8 bg-stone-900 text-white flex flex-col md:flex-row items-center justify-between gap-6">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-orange-400">
              Company Information
            </div>
            <h3 className="text-xl font-bold text-white mt-1">VSW Data Solutions</h3>
            <p className="text-xs text-stone-400 mt-1 max-w-lg">
              Headquartered in Bengaluru, Karnataka, India. Focused on enterprise-grade software architectures for hospitality, retail, and data management.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
            <button
              onClick={() => navigate('/contact')}
              className="bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs px-6 py-2.5 rounded-xl transition text-center"
            >
              Contact Us
            </button>
            <button
              onClick={() => navigate(`/menu/${DEMO_RESTAURANT_ID}/Table%202?t=${encodeURIComponent(DEMO_TABLES[1].qrToken)}`)}
              className="bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold text-xs px-6 py-2.5 rounded-xl border border-stone-700 transition text-center"
            >
              Try Demo Menu
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
