import React, { useState } from 'react';
import { useRouter } from '../../lib/router';
import {
  QrCode,
  UtensilsCrossed,
  ChefHat,
  Clock,
  TrendingUp,
  ShieldCheck,
  Check,
  ChevronDown,
  ArrowRight,
  Receipt,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { DemoEnquiryModal } from '../../components/common/DemoEnquiryModal';
import { ScanQRModal } from '../../components/common/ScanQRModal';
import { DEMO_RESTAURANT_ID, DEMO_TABLES } from '../../lib/demoData';

export const LandingPage: React.FC = () => {
  const { navigate } = useRouter();
  const [selectedPlanForModal, setSelectedPlanForModal] = useState<string | undefined>();
  const [isDemoModalOpen, setIsDemoModalOpen] = useState(false);
  const [isScanQRModalOpen, setIsScanQRModalOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);

  const handleOpenDemo = (plan?: string) => {
    setSelectedPlanForModal(plan);
    setIsDemoModalOpen(true);
  };

  const faqs = [
    {
      q: 'How does payment work if online payment gateways are not integrated?',
      a: 'VSW QR Restaurant OS uses a reliable counter-settlement workflow standard across Indian dine-in restaurants. Customers submit their orders from the table QR, food is prepared and served, and the customer settles the bill at the billing counter via Cash, UPI QR standee (PhonePe/GooglePay/Paytm), or Card machine before leaving. This eliminates failed online checkout abandonments and gateway commissions.',
    },
    {
      q: 'Do customers need to install an app or create an account to view the menu?',
      a: 'No app download or account creation is required! Customers simply open their smartphone camera or Google Lens, scan the table QR code, and the restaurant’s digital menu opens instantly in any mobile browser.',
    },
    {
      q: 'How do you prevent customers at Table 1 from ordering food for Table 4?',
      a: 'Every table QR code is generated with a cryptographically unguessable token. Ordering is strictly bound to that authenticated table token. In addition, customer order tracking uses secure session tokens so customers can only view their own table’s order status.',
    },
    {
      q: 'Can our staff still take orders manually if a customer prefers not to use a phone?',
      a: 'Yes. Restaurant captains and counter cashiers can access the Staff Dashboard to place, manage, and punch orders for any table on behalf of the customer.',
    },
    {
      q: 'What hardware is required in the restaurant?',
      a: 'Zero proprietary hardware is required. You can run the Staff Dashboard and Kitchen Display System (KDS) on any existing tablet, laptop, desktop PC, or smartphone connected to the restaurant Wi-Fi.',
    },
  ];

  return (
    <div className="bg-white text-stone-900">
      {/* 1. Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-20 sm:pt-20 sm:pb-28 border-b border-stone-200 bg-gradient-to-b from-orange-50/50 via-white to-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto">
            {/* Pill */}
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-100 text-orange-900 text-xs font-semibold mb-6">
              <span className="w-2 h-2 rounded-full bg-orange-600" />
              <span>VSW Data Solutions • Pilot Release for Indian Restaurants</span>
            </div>

            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-stone-900 leading-tight">
              Simplify Restaurant Ordering with{' '}
              <span className="text-orange-600">One QR Code</span>
            </h1>

            <p className="mt-6 text-base sm:text-lg text-stone-600 leading-relaxed">
              Empower customers to scan a table QR, browse your appetizing digital menu, and place orders directly to your kitchen. Eliminate ordering bottlenecks, reduce waiter trips, and accelerate table turnover without expensive hardware.
            </p>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
              <button
                onClick={() => handleOpenDemo()}
                className="w-full sm:w-auto bg-orange-600 hover:bg-orange-700 text-white font-semibold text-sm px-7 py-3.5 rounded-xl shadow-md transition flex items-center justify-center gap-2"
              >
                <span>Book a Demo</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => setIsScanQRModalOpen(true)}
                className="w-full sm:w-auto bg-stone-900 hover:bg-stone-800 text-white font-semibold text-sm px-6 py-3.5 rounded-xl transition flex items-center justify-center gap-2 shadow-sm ring-2 ring-stone-900/10"
              >
                <QrCode className="w-4 h-4 text-orange-400" />
                <span>Scan Table QR to Order</span>
              </button>
            </div>

            {/* Micro assurance */}
            <div className="mt-8 flex flex-wrap items-center justify-center gap-6 text-xs text-stone-500">
              <div className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>No app download required</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>Zero hardware investment</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Check className="w-4 h-4 text-emerald-600" />
                <span>Pay-at-counter Indian flow</span>
              </div>
            </div>
          </div>

          {/* Interactive Flow Preview Showcase */}
          <div className="mt-14 max-w-5xl mx-auto rounded-2xl border border-stone-200 bg-stone-900 text-white p-6 sm:p-8 shadow-xl">
            <div className="flex flex-col md:flex-row items-center justify-between gap-4 border-b border-stone-800 pb-5">
              <div>
                <span className="text-xs uppercase tracking-wider text-orange-400 font-semibold">
                  Live System Architecture
                </span>
                <h3 className="text-lg font-bold text-white mt-0.5">
                  Annapurna Family Restaurant (Live Demo Instance)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsScanQRModalOpen(true)}
                  className="bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition flex items-center gap-1.5 shadow-sm"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Scan Table QR</span>
                </button>
                <button
                  onClick={() => navigate(`/menu/${DEMO_RESTAURANT_ID}/Table%202?t=${encodeURIComponent(DEMO_TABLES[1].qrToken)}`)}
                  className="bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold px-3 py-1.5 rounded-lg transition"
                >
                  Open Table 2
                </button>
                <button
                  onClick={() => navigate('/app')}
                  className="bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold px-3 py-1.5 rounded-lg transition"
                >
                  Kitchen KDS
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
              <div className="bg-stone-800/70 p-4 rounded-xl border border-stone-700/60">
                <div className="w-8 h-8 rounded-lg bg-orange-500/20 text-orange-400 flex items-center justify-center font-bold text-xs mb-3">
                  01
                </div>
                <h4 className="text-sm font-semibold text-white">Table QR Scanned</h4>
                <p className="text-xs text-stone-400 mt-1">
                  Customer sits at Table 2, scans tamper-proof QR standee.
                </p>
              </div>
              <div className="bg-stone-800/70 p-4 rounded-xl border border-stone-700/60">
                <div className="w-8 h-8 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center font-bold text-xs mb-3">
                  02
                </div>
                <h4 className="text-sm font-semibold text-white">Cart &amp; Order Sent</h4>
                <p className="text-xs text-stone-400 mt-1">
                  Picks Masala Dosa &amp; Filter Coffee, confirms order in 2 taps.
                </p>
              </div>
              <div className="bg-stone-800/70 p-4 rounded-xl border border-stone-700/60">
                <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center font-bold text-xs mb-3">
                  03
                </div>
                <h4 className="text-sm font-semibold text-white">Kitchen Prepares</h4>
                <p className="text-xs text-stone-400 mt-1">
                  Instant ticket on KDS screen. Chef taps &ldquo;Preparing&rdquo; then &ldquo;Ready&rdquo;.
                </p>
              </div>
              <div className="bg-stone-800/70 p-4 rounded-xl border border-stone-700/60">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-xs mb-3">
                  04
                </div>
                <h4 className="text-sm font-semibold text-white">Served &amp; Settled</h4>
                <p className="text-xs text-stone-400 mt-1">
                  Captain serves hot food. Customer pays at counter on way out.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. How It Works (Scan → Order → Kitchen → Serve) */}
      <section className="py-16 sm:py-24 bg-stone-50 border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="text-xs uppercase tracking-wider font-bold text-orange-600">
              Simple 4-Step Workflow
            </span>
            <h2 className="text-3xl font-extrabold text-stone-900 mt-2">
              How VSW QR Restaurant OS Works
            </h2>
            <p className="text-sm text-stone-600 mt-2">
              Designed from the ground up to fit real Indian restaurant operations without disrupting how your staff already works.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm relative">
              <div className="w-12 h-12 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center mb-4">
                <QrCode className="w-6 h-6" />
              </div>
              <span className="text-xs font-bold text-stone-400 uppercase tracking-wider">Step 1</span>
              <h3 className="text-base font-bold text-stone-900 mt-1">Scan Table QR</h3>
              <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                Customers scan the printed QR code on their table with any camera. Each QR has a secure, unguessable token tied directly to that specific table.
              </p>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm relative">
              <div className="w-12 h-12 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center mb-4">
                <Smartphone className="w-6 h-6" />
              </div>
              <span className="text-xs font-bold text-stone-400 uppercase tracking-wider">Step 2</span>
              <h3 className="text-base font-bold text-stone-900 mt-1">Browse &amp; Order</h3>
              <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                Clear veg/non-veg indicators, item photos, preparation notes, and instant availability. Customers review cart and submit their order with one tap.
              </p>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm relative">
              <div className="w-12 h-12 rounded-xl bg-amber-100 text-amber-600 flex items-center justify-center mb-4">
                <ChefHat className="w-6 h-6" />
              </div>
              <span className="text-xs font-bold text-stone-400 uppercase tracking-wider">Step 3</span>
              <h3 className="text-base font-bold text-stone-900 mt-1">Kitchen Updates</h3>
              <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                Order lands immediately on the Kitchen Display System (KDS) or staff dashboard. Chefs update status from Pending to Preparing and Ready.
              </p>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm relative">
              <div className="w-12 h-12 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center mb-4">
                <Receipt className="w-6 h-6" />
              </div>
              <span className="text-xs font-bold text-stone-400 uppercase tracking-wider">Step 4</span>
              <h3 className="text-base font-bold text-stone-900 mt-1">Serve &amp; Settle</h3>
              <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                Staff serves food promptly. Customers track live progress and settle the bill at the billing counter when leaving.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Customer & Restaurant Owner Benefits */}
      <section className="py-16 sm:py-24 border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-start">
            {/* Customer Benefits */}
            <div className="bg-orange-50/60 p-8 rounded-2xl border border-orange-100">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-100 text-orange-800 text-xs font-bold mb-4">
                <UtensilsCrossed className="w-3.5 h-3.5" />
                <span>For Diners &amp; Guests</span>
              </div>
              <h3 className="text-2xl font-bold text-stone-900">
                Frictionless Table Dining
              </h3>
              <p className="text-xs text-stone-600 mt-2 mb-6">
                No more waving hands or waiting 15 minutes for a busy waiter just to view a physical menu card.
              </p>

              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center shrink-0 text-xs font-bold mt-0.5">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-stone-900">Immediate Menu Access</h4>
                    <p className="text-xs text-stone-600 mt-0.5">
                      Open full menu with high-resolution photos and dish descriptions immediately upon sitting down.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center shrink-0 text-xs font-bold mt-0.5">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-stone-900">Clear Veg / Non-Veg Badges</h4>
                    <p className="text-xs text-stone-600 mt-0.5">
                      Standard green veg dot and non-veg symbols, with instant toggle filters for pure vegetarian guests.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center shrink-0 text-xs font-bold mt-0.5">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-stone-900">Live Kitchen Status Tracking</h4>
                    <p className="text-xs text-stone-600 mt-0.5">
                      Watch order status change in real time from &ldquo;Order Received&rdquo; to &ldquo;Cooking&rdquo; and &ldquo;Ready to Serve&rdquo;.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-orange-600 text-white flex items-center justify-center shrink-0 text-xs font-bold mt-0.5">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-stone-900">Special Cooking Notes</h4>
                    <p className="text-xs text-stone-600 mt-0.5">
                      Add notes like &ldquo;Less spicy&rdquo; or &ldquo;No onion garlic&rdquo; directly into the order ticket.
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Restaurant Owner Benefits */}
            <div className="bg-stone-50 p-8 rounded-2xl border border-stone-200">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-stone-200 text-stone-800 text-xs font-bold mb-4">
                <TrendingUp className="w-3.5 h-3.5" />
                <span>For Restaurant Owners &amp; Operators</span>
              </div>
              <h3 className="text-2xl font-bold text-stone-900">
                Operational Efficiency &amp; Faster Turnaround
              </h3>
              <p className="text-xs text-stone-600 mt-2 mb-6">
                Cut service bottlenecks and run a smoother kitchen during peak lunch and dinner hours.
              </p>

              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-stone-900 text-white flex items-center justify-center shrink-0 text-xs font-bold mt-0.5">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-stone-900">Zero Paper Printing Costs</h4>
                    <p className="text-xs text-stone-600 mt-0.5">
                      Update prices in seconds. Mark an item out of stock with one click when kitchen supplies run low.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-stone-900 text-white flex items-center justify-center shrink-0 text-xs font-bold mt-0.5">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-stone-900">Faster Table Turnaround</h4>
                    <p className="text-xs text-stone-600 mt-0.5">
                      Orders reach the kitchen immediately without waiting for a waiter to be free to write a physical KOT.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-stone-900 text-white flex items-center justify-center shrink-0 text-xs font-bold mt-0.5">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-stone-900">End-of-Day Business Reports (IST)</h4>
                    <p className="text-xs text-stone-600 mt-0.5">
                      Track today&rsquo;s order count, total order value in ₹, and most popular menu items automatically calculated in Asia/Kolkata timezone.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <div className="w-6 h-6 rounded-full bg-stone-900 text-white flex items-center justify-center shrink-0 text-xs font-bold mt-0.5">
                    ✓
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-stone-900">Multi-Device Kitchen &amp; Counter Sync</h4>
                    <p className="text-xs text-stone-600 mt-0.5">
                      Chefs and cashiers stay perfectly in sync using realtime database updates.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Core Features Showcase */}
      <section className="py-16 sm:py-24 bg-white border-b border-stone-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <span className="text-xs uppercase tracking-wider font-bold text-orange-600">
              Built for Ground Reality
            </span>
            <h2 className="text-3xl font-extrabold text-stone-900 mt-2">
              Everything Your Dine-in Restaurant Needs
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="p-6 rounded-2xl border border-stone-200 hover:border-orange-300 transition">
              <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center mb-4">
                <QrCode className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-stone-900">Printable Table Standees</h3>
              <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                Generate high-resolution printable QR cards with table numbers and branding, ready to print and insert into acrylic table standees.
              </p>
            </div>

            <div className="p-6 rounded-2xl border border-stone-200 hover:border-orange-300 transition">
              <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center mb-4">
                <ChefHat className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-stone-900">Live Kitchen Display (KDS)</h3>
              <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                Clean, high-contrast kitchen ticket view for chefs with elapsed minute counters and 1-tap status progression.
              </p>
            </div>

            <div className="p-6 rounded-2xl border border-stone-200 hover:border-orange-300 transition">
              <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center mb-4">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-stone-900">Unguessable QR Security</h3>
              <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                Tables use randomized crypto tokens. Diners cannot arbitrarily change URLs or access other tables&rsquo; active orders.
              </p>
            </div>

            <div className="p-6 rounded-2xl border border-stone-200 hover:border-orange-300 transition">
              <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center mb-4">
                <Receipt className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-stone-900">Exact Integer Paise Math</h3>
              <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                Financial calculations strictly use non-negative integer paise. No floating-point roundoff issues in order subtotals or 5% GST calculations.
              </p>
            </div>

            <div className="p-6 rounded-2xl border border-stone-200 hover:border-orange-300 transition">
              <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center mb-4">
                <Clock className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-stone-900">IST Business Day Logic</h3>
              <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                Daily summaries align accurately with the Indian restaurant business day (Asia/Kolkata), not UTC or foreign server timezones.
              </p>
            </div>

            <div className="p-6 rounded-2xl border border-stone-200 hover:border-orange-300 transition">
              <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center mb-4">
                <Sparkles className="w-5 h-5" />
              </div>
              <h3 className="text-base font-bold text-stone-900">Sample Indian Demo Restaurant</h3>
              <p className="text-xs text-stone-600 mt-2 leading-relaxed">
                Pre-configured with Annapurna Family Restaurant sample data (Dosas, Idli, Paneer Butter Masala, Veg Biryani) for instant evaluation.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. FAQ Section */}
      <section className="py-16 sm:py-24 bg-white border-b border-stone-200">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center mb-12">
            <span className="text-xs uppercase tracking-wider font-bold text-orange-600">
              Clear Answers
            </span>
            <h2 className="text-3xl font-extrabold text-stone-900 mt-2">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="space-y-3">
            {faqs.map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={idx}
                  className="border border-stone-200 rounded-xl overflow-hidden transition"
                >
                  <button
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full p-4 sm:p-5 text-left flex items-center justify-between gap-4 font-semibold text-sm text-stone-900 hover:bg-stone-50"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-stone-500 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-4 sm:px-5 pb-5 text-xs text-stone-600 leading-relaxed border-t border-stone-100 pt-3 bg-stone-50/50">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 7. Bottom CTA & Demo Enquiry Trigger */}
      <section className="py-16 bg-stone-900 text-white text-center">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <h2 className="text-3xl font-extrabold text-white">
            Ready to Streamline Your Restaurant Ordering?
          </h2>
          <p className="mt-3 text-stone-400 text-xs sm:text-sm max-w-xl mx-auto leading-relaxed">
            Join independent restaurants testing VSW QR Restaurant OS in Bengaluru and across South India. Experience how quick and effortless table ordering can be.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4">
            <button
              onClick={() => handleOpenDemo()}
              className="w-full sm:w-auto bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs px-8 py-3 rounded-xl transition shadow-sm"
            >
              Book a Live Demo
            </button>
            <button
              onClick={() => navigate('/contact')}
              className="w-full sm:w-auto bg-stone-800 hover:bg-stone-700 text-stone-200 font-semibold text-xs px-8 py-3 rounded-xl border border-stone-700 transition"
            >
              Contact Sales Team
            </button>
          </div>
        </div>
      </section>

      {/* Enquiry Modal */}
      <DemoEnquiryModal
        isOpen={isDemoModalOpen}
        onClose={() => setIsDemoModalOpen(false)}
        preselectedPlan={selectedPlanForModal}
      />

      {/* Customer Table QR Scan Modal */}
      <ScanQRModal
        isOpen={isScanQRModalOpen}
        onClose={() => setIsScanQRModalOpen(false)}
      />
    </div>
  );
};
