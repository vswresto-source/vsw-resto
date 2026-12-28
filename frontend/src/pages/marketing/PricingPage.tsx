import React, { useState, useEffect } from 'react';
import { useRouter } from '../../lib/router';
import { PROPOSED_PRICING_PLANS, PRICING_DISCLAIMER } from '../../lib/pricingPlans';
import { DemoEnquiryModal } from '../../components/common/DemoEnquiryModal';
import { SubscriptionPaymentModal } from '../../components/payment/SubscriptionPaymentModal';
import { getSubscription, enrollSubscription } from '../../lib/subscriptions';
import { PricingPlan, SubscriptionInfo } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { DEMO_RESTAURANT_ID, DEMO_RESTAURANT } from '../../lib/demoData';
import {
  Check,
  Info,
  ShieldCheck,
  ArrowRight,
  HelpCircle,
  Zap,
  Sparkles,
  Lock,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';

export const PricingPage: React.FC = () => {
  const { navigate } = useRouter();
  const { user, activeRestaurantId: authRestaurantId } = useAuth();
  const [selectedPlanForModal, setSelectedPlanForModal] = useState<string | undefined>();
  const [isDemoModalOpen, setIsDemoModalOpen] = useState(false);

  // Subscription payment flow state
  const [selectedPlanForPayment, setSelectedPlanForPayment] = useState<PricingPlan | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [currentSubscription, setCurrentSubscription] = useState<SubscriptionInfo | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState<string>('Annapurna Bhavan Pure Veg');

  const activeRestaurantId = authRestaurantId || DEMO_RESTAURANT_ID;

  useEffect(() => {
    let isMounted = true;
    const cached = localStorage.getItem(`vsw_restaurant_${activeRestaurantId}`);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        if (parsed?.name && isMounted) setRestaurantName(parsed.name);
      } catch {}
    } else if (activeRestaurantId === DEMO_RESTAURANT_ID) {
      setRestaurantName(DEMO_RESTAURANT.name);
    } else {
      setRestaurantName(activeRestaurantId);
    }

    getSubscription(activeRestaurantId).then((sub) => {
      if (isMounted) setCurrentSubscription(sub);
    });
    return () => {
      isMounted = false;
    };
  }, [activeRestaurantId]);

  const handleRequestDemo = (planId: string) => {
    setSelectedPlanForModal(planId);
    setIsDemoModalOpen(true);
  };

  const handleStartSubscription = (plan: PricingPlan) => {
    setSelectedPlanForPayment(plan);
    setIsPaymentModalOpen(true);
  };

  const handleEnrollmentSuccess = async (txnId: string) => {
    if (!selectedPlanForPayment) return;
    const planKey = selectedPlanForPayment.id as 'starter' | 'growth' | 'pro';
    const updatedSub = await enrollSubscription(
      activeRestaurantId,
      planKey,
      selectedPlanForPayment.name,
      selectedPlanForPayment.monthlyPricePaise,
      txnId,
      selectedPlanForPayment.features
    );
    setCurrentSubscription(updatedSub);
    setSuccessNotice(
      `Congratulations! You have enrolled in the ${selectedPlanForPayment.name} plan. All plan tools are immediately accessible!`
    );
    setTimeout(() => setSuccessNotice(null), 8000);
  };

  return (
    <div className="bg-white text-stone-900 py-16 sm:py-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Success Banner */}
        {successNotice && (
          <div className="mb-8 max-w-4xl mx-auto p-4 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-900 flex items-center justify-between shadow-md animate-fadeIn">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
              <div>
                <strong className="block font-bold">Subscription Activated!</strong>
                <p className="text-xs text-emerald-800">{successNotice}</p>
              </div>
            </div>
            <button
              onClick={() => navigate('/app')}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs transition shrink-0"
            >
              Open Restaurant App &rarr;
            </button>
          </div>
        )}

        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-14">
          <div className="flex items-center justify-center gap-2 mb-3">
            <span className="text-xs font-bold uppercase tracking-wider text-orange-600 bg-orange-50 px-3 py-1 rounded-full border border-orange-200">
              Subscription Pricing (INR)
            </span>
            <span className="text-xs font-bold uppercase tracking-wider text-purple-700 bg-purple-50 px-3 py-1 rounded-full border border-purple-200 flex items-center gap-1">
              <Zap className="w-3.5 h-3.5 text-purple-600 fill-purple-600" />
              PhonePe Instant Activation
            </span>
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-stone-900 tracking-tight">
            Transparent Flat Monthly Pricing
          </h1>
          <p className="mt-4 text-sm sm:text-base text-stone-600 leading-relaxed">
            No commissions on food sales. Pick your operational tier, pay seamlessly via PhonePe UPI, and get <strong>instant access</strong> to your chosen tools.
          </p>

          {/* Active Subscription Indicator */}
          {currentSubscription && (
            <div className="mt-6 inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-stone-100 border border-stone-200 text-xs text-stone-700">
              <Sparkles className="w-4 h-4 text-orange-600" />
              <span>Current Active Plan for {restaurantName}:</span>
              <span className="font-bold text-stone-900 bg-white px-2.5 py-0.5 rounded-lg border border-stone-200 uppercase tracking-wide">
                {currentSubscription.planName}
              </span>
              <button
                onClick={() => navigate('/app')}
                className="text-orange-600 hover:text-orange-700 font-semibold underline ml-1"
              >
                Go to Dashboard
              </button>
            </div>
          )}
        </div>

        {/* Pricing Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8 max-w-6xl mx-auto items-stretch">
          {PROPOSED_PRICING_PLANS.map((plan) => {
            const isCurrent =
              currentSubscription?.planId?.toLowerCase() === plan.id.toLowerCase() ||
              (plan.id === 'pro' && currentSubscription?.planId?.toLowerCase().includes('pro')) ||
              (plan.id === 'growth' && currentSubscription?.planId?.toLowerCase().includes('growth'));

            return (
              <div
                key={plan.id}
                className={`rounded-3xl p-8 border flex flex-col justify-between transition relative ${
                  plan.isPopular
                    ? 'border-orange-500 bg-white shadow-xl ring-2 ring-orange-500'
                    : isCurrent
                    ? 'border-emerald-500 bg-emerald-50/20 shadow-md ring-1 ring-emerald-400'
                    : 'border-stone-200 bg-stone-50/50 shadow-sm'
                }`}
              >
                {/* Popular or Current Badge */}
                {plan.isPopular && !isCurrent && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-orange-600 text-white text-[11px] font-bold px-3.5 py-1 rounded-full uppercase tracking-wider shadow-sm flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    <span>{plan.badge || 'Recommended'}</span>
                  </div>
                )}
                {isCurrent && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 bg-emerald-600 text-white text-[11px] font-bold px-3.5 py-1 rounded-full uppercase tracking-wider shadow-sm flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Your Current Plan</span>
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-xl font-bold text-stone-900">{plan.name}</h3>
                    {plan.badge && !plan.isPopular && !isCurrent && (
                      <span className="text-[10px] font-semibold text-stone-600 bg-stone-200/80 px-2 py-0.5 rounded">
                        {plan.badge}
                      </span>
                    )}
                  </div>

                  <div className="mt-5 flex items-baseline gap-1.5">
                    <span className="text-4xl font-extrabold text-stone-900 tracking-tight">
                      {plan.displayPrice}
                    </span>
                    <span className="text-xs font-medium text-stone-500">/ month</span>
                  </div>

                  <p className="text-xs text-stone-600 mt-3 leading-relaxed">
                    {plan.description}
                  </p>

                  {/* Plan Hierarchy Level Summary */}
                  <div className="mt-4 p-3 rounded-xl bg-stone-100/70 border border-stone-200/80 text-[11px] text-stone-700">
                    <strong className="text-stone-900 font-semibold block mb-0.5">
                      Included Workflows:
                    </strong>
                    {plan.id === 'starter' && (
                      <span>QR Dine-in, Live Cart, Counter POS &amp; PhonePe UPI</span>
                    )}
                    {plan.id === 'growth' && (
                      <span>Kitchen KDS Display, Waiters Floor Service &amp; Reports</span>
                    )}
                    {plan.id === 'pro' && (
                      <span>Full Inventory 360, Recipe BOM, Wastage &amp; Coin Rewards</span>
                    )}
                  </div>

                  {/* Features list */}
                  <div className="mt-6 pt-6 border-t border-stone-200 space-y-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-stone-500">
                      Included Features:
                    </div>
                    {plan.features.map((feature, fIdx) => (
                      <div key={fIdx} className="flex items-start gap-2.5 text-xs text-stone-700">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <span className="leading-tight">{feature}</span>
                      </div>
                    ))}

                    {plan.limitations && plan.limitations.length > 0 && (
                      <div className="pt-2 space-y-1.5">
                        {plan.limitations.map((limit, lIdx) => (
                          <div key={lIdx} className="flex items-start gap-2 text-[11px] text-stone-400">
                            <span className="text-stone-300">•</span>
                            <span>{limit}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-8 pt-6 border-t border-stone-200 space-y-2">
                  {/* Primary Action Button: Pay with PhonePe & Enroll */}
                  <button
                    onClick={() => handleStartSubscription(plan)}
                    className={`w-full py-3.5 rounded-xl text-xs font-bold transition shadow-md flex items-center justify-center gap-2 ${
                      isCurrent
                        ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                        : plan.isPopular
                        ? 'bg-linear-to-r from-orange-600 to-amber-600 hover:from-orange-700 hover:to-amber-700 text-white'
                        : 'bg-stone-900 hover:bg-stone-800 text-white'
                    }`}
                  >
                    <Zap className="w-4 h-4 text-amber-300 fill-amber-300" />
                    <span>
                      {isCurrent
                        ? 'Renew Subscription via PhonePe'
                        : `Pay ${plan.displayPrice} & Activate Plan`}
                    </span>
                  </button>

                  {/* Secondary Demo Request */}
                  <button
                    onClick={() => handleRequestDemo(plan.id)}
                    className="w-full py-2 rounded-xl text-[11px] font-semibold text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition"
                  >
                    Request Assisted Onboarding / Invoice
                  </button>

                  <div className="text-[10px] text-center text-stone-500 pt-1 flex items-center justify-center gap-1">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Instant access &bull; No setup fees &bull; Cancel anytime</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Clear Disclosure Notice */}
        <div className="mt-12 max-w-4xl mx-auto bg-stone-100/80 border border-stone-200 rounded-2xl p-5 sm:p-6 text-stone-700 text-xs flex items-start gap-3">
          <Info className="w-5 h-5 text-stone-600 shrink-0 mt-0.5" />
          <div className="leading-relaxed space-y-1">
            <strong className="text-stone-900 block font-semibold">
              Instant Access Guarantee:
            </strong>
            <p>
              When you enroll in any subscription tier, your payment via PhonePe UPI is instantly verified. Your restaurant dashboard updates immediately, unlocking the corresponding features (KDS, Waiters, Inventory 360, and Loyalty) without waiting for manual activation.
            </p>
            <p className="text-stone-500 text-[11px] pt-1">{PRICING_DISCLAIMER}</p>
          </div>
        </div>

        {/* Feature Comparison Table */}
        <div className="mt-16 max-w-5xl mx-auto border border-stone-200 rounded-3xl overflow-hidden bg-white shadow-sm">
          <div className="p-6 bg-stone-50 border-b border-stone-200">
            <h3 className="text-lg font-bold text-stone-900">
              Module Access by Subscription Plan
            </h3>
            <p className="text-xs text-stone-600 mt-1">
              Clear breakdown of which tabs and modules restaurant owners can access after payment.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-stone-200 bg-stone-100/60 font-semibold text-stone-700">
                  <th className="py-3 px-4">Dashboard Module</th>
                  <th className="py-3 px-4 text-center">Starter (₹999)</th>
                  <th className="py-3 px-4 text-center">Growth (₹1,999)</th>
                  <th className="py-3 px-4 text-center">Pro &amp; Inventory 360 (₹2,999)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200 text-stone-700">
                <tr>
                  <td className="py-3 px-4 font-medium text-stone-900">
                    Live Orders &amp; Counter POS
                  </td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-medium text-stone-900">
                    Digital Menu &amp; Categories
                  </td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                </tr>
                <tr>
                  <td className="py-3 px-4 font-medium text-stone-900">
                    Tables &amp; QR Standee Generator
                  </td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                </tr>
                <tr className="bg-orange-50/30">
                  <td className="py-3 px-4 font-medium text-stone-900">
                    Kitchen Display System (KDS)
                  </td>
                  <td className="py-3 px-4 text-center text-stone-400">Locked</td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                </tr>
                <tr className="bg-orange-50/30">
                  <td className="py-3 px-4 font-medium text-stone-900">
                    Waiters &amp; Table Service Dispatch
                  </td>
                  <td className="py-3 px-4 text-center text-stone-400">Locked</td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                </tr>
                <tr className="bg-orange-50/30">
                  <td className="py-3 px-4 font-medium text-stone-900">
                    Order History &amp; Analytical Reports
                  </td>
                  <td className="py-3 px-4 text-center text-stone-400">Locked</td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                </tr>
                <tr className="bg-purple-50/30">
                  <td className="py-3 px-4 font-medium text-stone-900">
                    Inventory 360 (BOM, PO, GRN, Stock Counts)
                  </td>
                  <td className="py-3 px-4 text-center text-stone-400">Locked</td>
                  <td className="py-3 px-4 text-center text-stone-400">Locked</td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                </tr>
                <tr className="bg-purple-50/30">
                  <td className="py-3 px-4 font-medium text-stone-900">
                    Rewards &amp; Customer Coin Loyalty
                  </td>
                  <td className="py-3 px-4 text-center text-stone-400">Locked</td>
                  <td className="py-3 px-4 text-center text-stone-400">Locked</td>
                  <td className="py-3 px-4 text-center text-emerald-600 font-bold">✓ Full Access</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* FAQ Strip */}
        <div className="mt-16 max-w-4xl mx-auto border-t border-stone-200 pt-12">
          <h3 className="text-lg font-bold text-stone-900 mb-6 text-center">
            Frequently Asked Questions by Restaurant Owners
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs text-stone-600">
            <div className="bg-white p-5 rounded-2xl border border-stone-200 space-y-1">
              <strong className="text-stone-900 block font-semibold">
                How soon do I get access after paying via PhonePe?
              </strong>
              Immediately. As soon as your UPI transaction completes, the system validates the payment and updates your restaurant&apos;s subscription profile. All unlocked modules open right away without needing a page reload.
            </div>
            <div className="bg-white p-5 rounded-2xl border border-stone-200 space-y-1">
              <strong className="text-stone-900 block font-semibold">
                Can I upgrade from Starter to Growth or Pro later?
              </strong>
              Yes. You can upgrade at any time from this pricing page or inside your Restaurant App Settings tab. Upgrades take effect instantly.
            </div>
            <div className="bg-white p-5 rounded-2xl border border-stone-200 space-y-1">
              <strong className="text-stone-900 block font-semibold">
                Are there hidden per-order transaction fees?
              </strong>
              None. Unlike aggregators that charge 20% to 30% per order, VSW Restaurant OS operates on a zero-commission flat SaaS subscription model.
            </div>
            <div className="bg-white p-5 rounded-2xl border border-stone-200 space-y-1">
              <strong className="text-stone-900 block font-semibold">
                What payment methods are supported?
              </strong>
              All UPI applications including PhonePe, Google Pay, Paytm, BHIM, as well as net banking and cards via official merchant accounts.
            </div>
          </div>
        </div>
      </div>

      {/* Demo Enquiry Modal */}
      <DemoEnquiryModal
        isOpen={isDemoModalOpen}
        onClose={() => setIsDemoModalOpen(false)}
        preselectedPlan={selectedPlanForModal}
      />

      {/* PhonePe Subscription Payment Modal */}
      {selectedPlanForPayment && (
        <SubscriptionPaymentModal
          isOpen={isPaymentModalOpen}
          onClose={() => setIsPaymentModalOpen(false)}
          plan={selectedPlanForPayment}
          restaurantName={restaurantName}
          restaurantId={activeRestaurantId}
          onEnrollmentSuccess={handleEnrollmentSuccess}
        />
      )}
    </div>
  );
};
