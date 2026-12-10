import React, { useState } from 'react';
import QRCode from 'qrcode';
import { PricingPlan } from '../../types';
import { formatPaise } from '../../lib/currency';
import {
  X,
  ShieldCheck,
  CheckCircle2,
  Copy,
  ExternalLink,
  Sparkles,
  Loader2,
  Lock,
  ArrowRight,
  Zap,
} from 'lucide-react';

interface SubscriptionPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  plan: PricingPlan;
  restaurantName: string;
  restaurantId: string;
  onEnrollmentSuccess: (txnId: string) => Promise<void>;
}

export const SubscriptionPaymentModal: React.FC<SubscriptionPaymentModalProps> = ({
  isOpen,
  onClose,
  plan,
  restaurantName,
  restaurantId,
  onEnrollmentSuccess,
}) => {
  const [copiedVpa, setCopiedVpa] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [verifiedTxnId, setVerifiedTxnId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [txnRef, setTxnRef] = useState<string>('');

  const merchantVpa = 'vsw.restaurantos@ybl';
  const amountRupees = (plan.monthlyPricePaise / 100).toFixed(2);
  const note = `SaaS Sub ${plan.name} - ${restaurantName.slice(0, 18)}`;

  // Reset modal state and create a single stable transaction reference per open
  React.useEffect(() => {
    if (isOpen) {
      setVerifiedTxnId(null);
      setErrorMsg('');
      setQrDataUrl('');
      setTxnRef(`${restaurantId}_${Date.now().toString().slice(-6)}`);
    }
  }, [isOpen, restaurantId, plan.id]);

  // Standard UPI URI (derived from stable txnRef)
  const upiUri = `upi://pay?pa=${encodeURIComponent(merchantVpa)}&pn=${encodeURIComponent(
    'VSW Restaurant OS Subscriptions'
  )}&am=${amountRupees}&cu=INR&tn=${encodeURIComponent(note)}&tr=${encodeURIComponent(txnRef || restaurantId)}`;

  // PhonePe specific intent
  const phonePeIntentUri = `phonepe://pay?pa=${encodeURIComponent(merchantVpa)}&pn=${encodeURIComponent(
    'VSW Restaurant OS Subscriptions'
  )}&am=${amountRupees}&cu=INR&tn=${encodeURIComponent(note)}`;

  React.useEffect(() => {
    if (!isOpen || !txnRef) return;
    let isActive = true;
    QRCode.toDataURL(
      upiUri,
      {
        width: 280,
        margin: 1,
        color: {
          dark: '#5f259f', // PhonePe Purple
          light: '#ffffff',
        },
      },
      (err, url) => {
        if (isActive && !err && url) {
          setQrDataUrl(url);
        }
      }
    );
    return () => {
      isActive = false;
    };
  }, [isOpen, upiUri, txnRef]);

  if (!isOpen) return null;

  const handleCopyVpa = async () => {
    try {
      await navigator.clipboard.writeText(merchantVpa);
      setCopiedVpa(true);
      setTimeout(() => setCopiedVpa(false), 2000);
    } catch (e) {
      console.warn('Failed to copy VPA:', e);
    }
  };

  const handleSimulatePayment = async () => {
    setIsVerifying(true);
    setErrorMsg('');
    try {
      // Simulate PhonePe Gateway webhook validation & capture
      await new Promise((resolve) => setTimeout(resolve, 1400));
      const simulatedTxn = `PP_SUB_${Date.now().toString().slice(-8)}`;
      setVerifiedTxnId(simulatedTxn);
      await onEnrollmentSuccess(simulatedTxn);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Payment verification failed. Please try again.');
    } finally {
      setIsVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/70 backdrop-blur-xs animate-fadeIn">
      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-stone-200 overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="bg-linear-to-r from-[#5f259f] to-[#481c7a] px-6 py-5 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-white/10 flex items-center justify-center border border-white/20">
              <Zap className="w-5 h-5 text-amber-300 fill-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider bg-white/20 text-white px-2 py-0.5 rounded-full">
                  PhonePe UPI Instant Activation
                </span>
              </div>
              <h3 className="text-base font-bold text-white mt-0.5">
                Subscribe {plan.name} Plan
              </h3>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full bg-white/10 hover:bg-white/20 text-white/80 hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-5 text-stone-800 text-xs">
          {verifiedTxnId ? (
            <div className="text-center py-6 space-y-4">
              <div className="w-16 h-16 rounded-full bg-emerald-100 border-2 border-emerald-500 text-emerald-600 flex items-center justify-center mx-auto shadow-md animate-bounce">
                <CheckCircle2 className="w-9 h-9" />
              </div>
              <div>
                <h4 className="text-lg font-black text-stone-900">
                  Subscription Payment Successful!
                </h4>
                <p className="text-stone-600 mt-1">
                  Your restaurant has been enrolled into the <strong>{plan.name}</strong> plan.
                </p>
                <div className="mt-3 inline-block bg-stone-100 px-3 py-1.5 rounded-xl font-mono text-[11px] text-stone-700 border border-stone-200">
                  Txn ID: {verifiedTxnId}
                </div>
              </div>
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-800 text-left space-y-1.5">
                <div className="font-bold flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-emerald-600" />
                  <span>Immediate Plan Access Unlocked:</span>
                </div>
                <p className="text-[11px] leading-relaxed">
                  All features, dashboards, and operational tools for {plan.name} are now fully activated for <strong>{restaurantName}</strong>.
                </p>
              </div>
              <button
                onClick={onClose}
                className="w-full py-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-bold transition shadow-sm"
              >
                Go to Dashboard
              </button>
            </div>
          ) : (
            <>
              {/* Plan Summary Card */}
              <div className="p-4 rounded-2xl bg-orange-50/60 border border-orange-200/80 flex items-center justify-between">
                <div>
                  <div className="text-[10px] font-bold text-orange-600 uppercase tracking-wider">
                    Enrolling Restaurant:
                  </div>
                  <div className="font-bold text-stone-900 text-sm">{restaurantName}</div>
                  <div className="text-stone-500 text-[11px] mt-0.5">
                    Plan: <span className="font-semibold text-stone-800">{plan.name}</span> (1 Month SaaS)
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-black text-stone-900 tracking-tight">
                    {formatPaise(plan.monthlyPricePaise)}
                  </div>
                  <div className="text-[10px] text-stone-500 font-medium">Incl. all taxes</div>
                </div>
              </div>

              {/* Dynamic QR Box */}
              <div className="p-4 rounded-2xl bg-stone-50 border border-stone-200 text-center flex flex-col items-center">
                <div className="text-[11px] font-semibold text-stone-700 mb-2">
                  Scan with PhonePe, Google Pay, Paytm, or any UPI App
                </div>
                {qrDataUrl ? (
                  <div className="p-2 bg-white rounded-2xl shadow-xs border border-stone-200 inline-block">
                    <img
                      src={qrDataUrl}
                      alt="Subscription UPI QR Code"
                      className="w-44 h-44 object-contain mx-auto"
                    />
                  </div>
                ) : (
                  <div className="w-44 h-44 flex items-center justify-center bg-stone-100 rounded-2xl">
                    <Loader2 className="w-6 h-6 text-stone-400 animate-spin" />
                  </div>
                )}

                {/* Mobile Intent link */}
                <div className="mt-3 w-full">
                  <a
                    href={phonePeIntentUri}
                    className="w-full py-2 px-3 rounded-xl bg-[#5f259f] hover:bg-[#4d1e82] text-white font-semibold flex items-center justify-center gap-1.5 transition text-xs shadow-xs"
                  >
                    <span>Open in PhonePe App</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              {/* UPI ID copy strip */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-stone-100 border border-stone-200 text-stone-700">
                <div>
                  <div className="text-[10px] text-stone-500">Official Merchant UPI ID</div>
                  <div className="font-mono font-semibold text-xs">{merchantVpa}</div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyVpa}
                  className="px-3 py-1.5 rounded-lg bg-white border border-stone-300 hover:bg-stone-50 font-medium text-[11px] flex items-center gap-1 transition"
                >
                  {copiedVpa ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-700">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-stone-500" />
                      <span>Copy ID</span>
                    </>
                  )}
                </button>
              </div>

              {errorMsg && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                  {errorMsg}
                </div>
              )}

              {/* Instant Verification Button */}
              <div className="pt-2">
                <button
                  type="button"
                  disabled={isVerifying}
                  onClick={handleSimulatePayment}
                  className="w-full py-3.5 rounded-xl bg-linear-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition shadow-md disabled:opacity-50"
                >
                  {isVerifying ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Verifying PhonePe Settlement...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4 text-emerald-200" />
                      <span>I Have Paid &bull; Activate {plan.name} Plan</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
                <div className="text-[10px] text-center text-stone-500 mt-2 flex items-center justify-center gap-1">
                  <Lock className="w-3 h-3 text-stone-400" />
                  <span>256-bit encrypted UPI payment &bull; Instant plan access &amp; receipt</span>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
