import React, { useState } from 'react';
import { useRouter } from '../../lib/router';
import {
  QrCode,
  ChefHat,
  Receipt,
  Smartphone,
  ShieldCheck,
  TrendingUp,
  Clock,
  Printer,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  Warehouse,
  Coins,
  Zap,
} from 'lucide-react';
import { DemoEnquiryModal } from '../../components/common/DemoEnquiryModal';
import { DEMO_RESTAURANT_ID, DEMO_TABLES } from '../../lib/demoData';

export const FeaturesPage: React.FC = () => {
  const { navigate } = useRouter();
  const [isDemoModalOpen, setIsDemoModalOpen] = useState(false);

  const featureSections = [
    {
      badge: 'Front of House',
      title: 'Digital Table QR Codes & Tamper-Proof Ordering',
      description:
        'Eliminate dirty, outdated paper menu cards. Each table receives an unguessable cryptographic token that guarantees orders are strictly mapped to that physical table.',
      icon: <QrCode className="w-6 h-6 text-orange-600" />,
      bullets: [
        'Instant printable table standee cards with high-density QR codes',
        'Unguessable URL tokens prevent cross-table order tampering',
        'Zero app installation — scans and loads on Chrome, Safari & Google Lens',
        'Diners can add special preparation requests (e.g., less spicy, extra sambar)',
      ],
      ctaText: 'Test Table 2 QR Menu',
      ctaAction: () => navigate(`/menu/${DEMO_RESTAURANT_ID}/Table%202?t=${encodeURIComponent(DEMO_TABLES[1].qrToken)}`),
    },
    {
      badge: 'Heart of Kitchen',
      title: 'Live Kitchen Display System (KDS)',
      description:
        'Ditch chaotic paper kitchen order tickets (KOTs) that get lost, grease-stained, or misplaced during peak rush hours.',
      icon: <ChefHat className="w-6 h-6 text-amber-600" />,
      bullets: [
        'Real-time Firestore synchronization without manual browser refresh',
        'Elapsed-time counter tracks order prep duration in minutes',
        'Large high-contrast display legible from 10 feet away across the kitchen',
        'Strict state machine: Pending → Accepted → Preparing → Ready → Served',
      ],
      ctaText: 'Open Live Kitchen View',
      ctaAction: () => navigate('/app'),
    },
    {
      badge: 'Billing & Operations',
      title: 'Counter-Settlement & Integer Paise Precision',
      description:
        'Built specifically for Indian dine-in workflows where guests settle bills at the counter via Cash, UPI QR standee, or Card.',
      icon: <Receipt className="w-6 h-6 text-emerald-600" />,
      bullets: [
        'No failed online payment abandonments at the dining table',
        'Authoritative order totals calculated strictly in integer paise (₹)',
        'Built-in Indian GST calculation (configurable 5% or 18%)',
        'Orders remain marked counter_unpaid until verified by the cashier',
      ],
      ctaText: 'Explore Pricing Plans',
      ctaAction: () => navigate('/pricing'),
    },
    {
      badge: 'Procurement & Kitchen',
      title: 'VSW Inventory 360 (BOM, PO, GRN & Food Costing)',
      description:
        'Petpooja-grade restaurant inventory management. Connect every dish recipe to raw ingredients, automatically deduct stock upon order confirmation, and stop kitchen leakage.',
      icon: <Warehouse className="w-6 h-6 text-purple-600" />,
      bullets: [
        'Recipe Bill of Materials (BOM) with preparation loss % and theoretical portion costing',
        'Automatic idempotent stock deduction on QR, POS, and KDS orders',
        'Purchase orders & Goods Receiving Notes (GRN 3-Way Match) with damaged quantity handling',
        'Auditable physical stock count variance sessions (Variance = Physical - Theoretical)',
      ],
      ctaText: 'View Inventory 360 Plans',
      ctaAction: () => navigate('/pricing'),
    },
    {
      badge: 'Customer Retention',
      title: 'Double-Entry Coin Loyalty & Rewards Engine',
      description:
        'Turn one-time diners into loyal weekly regulars. Reward customers with dining coins directly tied to their Indian mobile numbers without third-party aggregator dependencies.',
      icon: <Coins className="w-6 h-6 text-amber-500" />,
      bullets: [
        'Configurable reward percentage (e.g., 5% of eligible bill back in coins)',
        'Immutable double-entry ledger tracking EARN, REDEEM, and REFUND_REVERSAL',
        'Direct PhonePe UPI & Counter POS coin redemption during checkout',
        'Automated coin balance lookup via customer mobile number OTP/verification',
      ],
      ctaText: 'Unlock Rewards Engine',
      ctaAction: () => navigate('/pricing'),
    },
    {
      badge: 'Owner Intelligence',
      title: 'Realtime Reports & Analytics (Asia/Kolkata)',
      description:
        'Know exactly how your restaurant performed today. Metrics respect the local Indian business day boundary (midnight-to-midnight IST).',
      icon: <TrendingUp className="w-6 h-6 text-blue-600" />,
      bullets: [
        'Today’s operational order count and gross order value in INR (₹)',
        'Excluded cancelled and rejected orders from operational totals',
        'Top popular dishes ranked by customer order frequency',
        'Complete searchable audit log of all table orders with timestamps',
      ],
      ctaText: 'Book a Full Platform Demo',
      ctaAction: () => setIsDemoModalOpen(true),
    },
  ];

  return (
    <div className="bg-white text-stone-900 py-16 sm:py-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-16">
          <span className="text-xs font-bold uppercase tracking-wider text-orange-600 bg-orange-50 px-3 py-1 rounded-full border border-orange-200">
            Engineered for Indian Dining
          </span>
          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-stone-900 mt-4 tracking-tight">
            Comprehensive Restaurant Operating Features
          </h1>
          <p className="mt-4 text-sm sm:text-base text-stone-600 leading-relaxed">
            Every feature in VSW QR Restaurant OS was chosen to solve tangible daily bottlenecks in independent Indian restaurants, family dining halls, and fast-service cafés.
          </p>
        </div>

        {/* Feature Sections */}
        <div className="space-y-16">
          {featureSections.map((sec, idx) => {
            const isReversed = idx % 2 === 1;
            return (
              <div
                key={idx}
                className={`flex flex-col lg:flex-row items-center gap-10 p-8 sm:p-12 rounded-3xl border border-stone-200 bg-stone-50/50 ${
                  isReversed ? 'lg:flex-row-reverse' : ''
                }`}
              >
                <div className="w-full lg:w-1/2 space-y-4">
                  <div className="inline-block text-xs font-bold uppercase tracking-wider text-stone-500 bg-stone-200/70 px-2.5 py-0.5 rounded">
                    {sec.badge}
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight">
                    {sec.title}
                  </h2>
                  <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                    {sec.description}
                  </p>
                  <div className="space-y-2.5 pt-2">
                    {sec.bullets.map((b, bIdx) => (
                      <div key={bIdx} className="flex items-start gap-2 text-xs text-stone-700">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{b}</span>
                      </div>
                    ))}
                  </div>
                  <div className="pt-4">
                    <button
                      onClick={sec.ctaAction}
                      className="bg-stone-900 hover:bg-stone-800 text-white font-semibold text-xs px-5 py-2.5 rounded-xl transition inline-flex items-center gap-2 shadow-sm"
                    >
                      <span>{sec.ctaText}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="w-full lg:w-1/2 bg-white rounded-2xl border border-stone-200 p-6 shadow-sm">
                  <div className="flex items-center gap-3 border-b border-stone-100 pb-4">
                    <div className="w-10 h-10 rounded-xl bg-orange-50 border border-orange-100 flex items-center justify-center">
                      {sec.icon}
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-stone-900">Feature Verification</h4>
                      <p className="text-[11px] text-stone-500">Live testable in pilot instance</p>
                    </div>
                  </div>
                  <div className="mt-4 bg-stone-900 text-stone-100 p-4 rounded-xl text-xs font-mono space-y-1.5 overflow-x-auto">
                    <div className="text-stone-400">// VSW Architecture Check:</div>
                    <div className="text-emerald-400">✓ Security Rule: Multi-tenant restaurantId enforced</div>
                    <div className="text-emerald-400">✓ Currency: INR exact paise arithmetic</div>
                    <div className="text-emerald-400">✓ Sync Engine: Cloud Firestore onSnapshot</div>
                    <div className="text-emerald-400">✓ Timezone: Asia/Kolkata day boundaries</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* CTA banner */}
        <div className="mt-20 text-center bg-orange-600 text-white rounded-3xl p-10 shadow-lg">
          <h2 className="text-2xl sm:text-3xl font-extrabold">
            Ready to modernise your dining room?
          </h2>
          <p className="mt-2 text-xs sm:text-sm text-orange-100 max-w-xl mx-auto">
            Book an interactive live session to see VSW QR Restaurant OS running on real smartphones and kitchen screens.
          </p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-4">
            <button
              onClick={() => setIsDemoModalOpen(true)}
              className="bg-white text-orange-700 font-bold text-xs px-6 py-3 rounded-xl hover:bg-orange-50 transition shadow-sm"
            >
              Request a Pilot Demo
            </button>
            <button
              onClick={() => navigate('/pricing')}
              className="bg-orange-700 text-white font-semibold text-xs px-6 py-3 rounded-xl hover:bg-orange-800 transition border border-orange-500"
            >
              View Transparent Pricing
            </button>
          </div>
        </div>
      </div>

      <DemoEnquiryModal
        isOpen={isDemoModalOpen}
        onClose={() => setIsDemoModalOpen(false)}
      />
    </div>
  );
};
