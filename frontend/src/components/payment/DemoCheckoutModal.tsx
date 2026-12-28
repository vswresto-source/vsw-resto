import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, Sparkles, X } from 'lucide-react';
import { formatPaise } from '../../lib/currency';

interface DemoCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderNumber: string;
  tableNumber: string;
  totalPaise: number;
  merchantName: string;
  onBookOrder: () => Promise<void>;
}

export const DemoCheckoutModal: React.FC<DemoCheckoutModalProps> = ({
  isOpen,
  onClose,
  orderNumber,
  tableNumber,
  totalPaise,
  merchantName,
  onBookOrder,
}) => {
  const [isAnimating, setIsAnimating] = useState(false);
  const [isBooking, setIsBooking] = useState(false);
  const [bookingError, setBookingError] = useState('');

  if (!isOpen) return null;

  const handleDemoCheckout = async () => {
    if (isAnimating || isBooking) return;

    setBookingError('');
    setIsAnimating(true);
    await new Promise<void>((resolve) => window.setTimeout(resolve, 1200));
    setIsAnimating(false);
    setIsBooking(true);
    try {
      await onBookOrder();
    } catch (error) {
      console.error('Demo order booking failed:', error);
      setBookingError('Unable to book the order. Please try again.');
    } finally {
      setIsBooking(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="demo-checkout-title"
        className="relative w-full max-w-sm overflow-hidden rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          disabled={isAnimating || isBooking}
          aria-label="Close demo checkout"
          className="absolute right-4 top-4 rounded-lg p-2 text-stone-500 transition hover:bg-stone-100 disabled:opacity-50"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-purple-100 text-[#5f259f]">
          {isAnimating || isBooking ? (
            <Loader2 className="h-7 w-7 animate-spin" />
          ) : (
            <Sparkles className="h-7 w-7" />
          )}
        </div>

        <h2
          id="demo-checkout-title"
          className="mt-4 text-center text-xl font-black text-stone-900"
        >
          {isAnimating ? 'Running checkout animation...' : 'Demo checkout'}
        </h2>
        <p className="mt-1 text-center text-sm text-stone-500">
          {merchantName} - {tableNumber}
        </p>

        <div className="mt-5 flex items-center justify-between rounded-xl bg-stone-50 p-3 text-sm">
          <span className="font-semibold text-stone-600">{orderNumber}</span>
          <span className="font-black text-[#5f259f]">{formatPaise(totalPaise)}</span>
        </div>

        <div
          role="note"
          className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-900"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            Demo only - no payment is processed. Continuing books your order as
            pending/unpaid; staff must verify a real payment separately.
          </span>
        </div>

        {(isAnimating || isBooking) && (
          <div
            className="mt-5 h-2 overflow-hidden rounded-full bg-purple-100"
            aria-label="Demo checkout animation in progress"
          >
            <div className="h-full w-2/3 animate-pulse rounded-full bg-[#5f259f]" />
          </div>
        )}

        {!isAnimating && !isBooking && (
          <div className="mt-5 flex items-center gap-2 text-xs font-semibold text-stone-500">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Order will be booked unpaid
          </div>
        )}

        {bookingError && (
          <p role="alert" className="mt-3 text-xs font-semibold text-red-700">
            {bookingError}
          </p>
        )}

        <button
          type="button"
          onClick={handleDemoCheckout}
          disabled={isAnimating || isBooking}
          className="mt-5 w-full rounded-xl bg-[#5f259f] py-3 text-sm font-extrabold text-white shadow-sm transition hover:bg-[#521f8a] disabled:cursor-wait disabled:opacity-70"
        >
          {isAnimating
            ? 'Running demo…'
            : isBooking
              ? 'Booking order…'
              : 'Run demo checkout & book order'}
        </button>

        <button
          type="button"
          onClick={onClose}
          disabled={isAnimating || isBooking}
          className="mt-2 w-full rounded-xl py-2 text-xs font-bold text-stone-500 transition hover:bg-stone-50 disabled:opacity-50"
        >
          Cancel
        </button>
      </div>
    </div>
  );
};
