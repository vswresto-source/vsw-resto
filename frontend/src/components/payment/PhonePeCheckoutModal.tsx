
import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { formatPaise } from '../../lib/currency';
import {
  X,
  Smartphone,
  CheckCircle2,
  Copy,
  ShieldCheck,
  AlertCircle,
  Loader2,
  RefreshCw,
} from 'lucide-react';

interface PhonePeCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderNumber: string;
  tableNumber: string;
  totalPaise: number;
  merchantName: string;

  // Must come from the selected restaurant's configuration.
  merchantVpa: string;

  // Must check payment status using a trusted backend.
  onCheckPaymentStatus: () => Promise<{
    status: 'SUCCESS' | 'PENDING' | 'FAILED';
    transactionId?: string;
  }>;
}

type PaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED';

export const PhonePeCheckoutModal: React.FC<
  PhonePeCheckoutModalProps
> = ({
  isOpen,
  onClose,
  orderNumber,
  tableNumber,
  totalPaise,
  merchantName,
  merchantVpa,
  onCheckPaymentStatus,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedVpa, setCopiedVpa] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [paymentStatus, setPaymentStatus] =
    useState<PaymentStatus>('PENDING');
  const [transactionId, setTransactionId] = useState('');

  const amountRupees = (totalPaise / 100).toFixed(2);
  const note = `Dine-in Order ${orderNumber} - ${tableNumber}`;

  const upiUri = `upi://pay?pa=${encodeURIComponent(
    merchantVpa
  )}&pn=${encodeURIComponent(
    merchantName
  )}&am=${amountRupees}&cu=INR&tn=${encodeURIComponent(
    note
  )}&tr=${encodeURIComponent(orderNumber)}`;

  const phonePeIntentUri = `phonepe://pay?pa=${encodeURIComponent(
    merchantVpa
  )}&pn=${encodeURIComponent(
    merchantName
  )}&am=${amountRupees}&cu=INR&tn=${encodeURIComponent(
    note
  )}&tr=${encodeURIComponent(orderNumber)}`;

  useEffect(() => {
    if (!isOpen || !merchantVpa || totalPaise <= 0) {
      setQrDataUrl('');
      return;
    }

    let cancelled = false;

    QRCode.toDataURL(upiUri, {
      width: 280,
      margin: 1,
      color: {
        dark: '#5f259f',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
        }
      })
      .catch((error) => {
        console.error('QR generation failed:', error);

        if (!cancelled) {
          setErrorMsg('Unable to generate payment QR code.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, upiUri, merchantVpa, totalPaise]);

  useEffect(() => {
    if (isOpen) {
      setPaymentStatus('PENDING');
      setTransactionId('');
      setErrorMsg('');
    }
  }, [isOpen, orderNumber]);

  if (!isOpen) return null;

  const handleCopyVpa = async () => {
    try {
      await navigator.clipboard.writeText(merchantVpa);
      setCopiedVpa(true);

      window.setTimeout(() => {
        setCopiedVpa(false);
      }, 2500);
    } catch {
      setErrorMsg('Unable to copy UPI ID. Please copy it manually.');
    }
  };

  const handleCheckPayment = async () => {
    if (verifying || paymentStatus === 'SUCCESS') return;

    setVerifying(true);
    setErrorMsg('');

    try {
      const result = await onCheckPaymentStatus();

      if (result.status === 'SUCCESS') {
        setPaymentStatus('SUCCESS');
        setTransactionId(result.transactionId || '');
      } else if (result.status === 'FAILED') {
        setPaymentStatus('FAILED');
        setErrorMsg(
          'Payment was not successful. Please try again or contact the restaurant.'
        );
      } else {
        setPaymentStatus('PENDING');
        setErrorMsg(
          'Payment is still awaiting confirmation. Please check again shortly.'
        );
      }
    } catch (error) {
      console.error('Payment status check failed:', error);

      setErrorMsg(
        'Unable to verify payment right now. Please try again.'
      );
    } finally {
      setVerifying(false);
    }
  };

  const isValidPaymentRequest =
    Boolean(merchantVpa) &&
    Boolean(merchantName) &&
    totalPaise > 0;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-sm select-none">
      <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 relative overflow-hidden animate-in slide-in-from-bottom duration-200">

        {/* Header */}
        <div className="bg-[#5f259f] -mx-6 -mt-6 p-5 text-white flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white text-[#5f259f] font-black text-lg flex items-center justify-center shadow-sm">
              पे
            </div>

            <div>
              <div className="flex items-center gap-1.5 font-extrabold text-sm">
                <span>UPI Payment</span>
                <span className="text-[10px] bg-white/20 px-1.5 py-0.5 rounded">
                  Secure
                </span>
              </div>

              <div className="text-[11px] text-purple-200">
                Direct Merchant Payment
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            disabled={verifying}
            aria-label="Close payment window"
            className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Order Summary */}
        <div className="py-4 border-b border-stone-100 flex items-center justify-between text-xs">
          <div>
            <span className="text-stone-400 font-semibold">
              {tableNumber} • {orderNumber}
            </span>

            <div className="font-extrabold text-stone-900 text-sm mt-0.5 truncate max-w-[180px]">
              {merchantName}
            </div>
          </div>

          <div className="text-right">
            <span className="text-[10px] text-stone-400 uppercase font-bold block">
              Amount to Pay
            </span>

            <span className="text-xl font-black text-[#5f259f]">
              {formatPaise(totalPaise)}
            </span>
          </div>
        </div>

        {/* Invalid Configuration */}
        {!isValidPaymentRequest && (
          <div className="mt-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs">
            Restaurant payment details are incomplete. Please contact the restaurant.
          </div>
        )}

        {/* Error Message */}
        {errorMsg && (
          <div
            role="alert"
            className="mt-3 p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Verified Payment */}
        {paymentStatus === 'SUCCESS' ? (
          <div className="py-10 text-center">
            <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="w-9 h-9 text-emerald-600" />
            </div>

            <h3 className="text-lg font-black text-emerald-700">
              Payment Verified
            </h3>

            <p className="text-xs text-stone-500 mt-2">
              Your payment has been confirmed by the server.
            </p>

            {transactionId && (
              <p className="text-[10px] text-stone-400 mt-3 break-all">
                Transaction ID: {transactionId}
              </p>
            )}

            <button
              onClick={onClose}
              className="mt-6 w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs py-3 rounded-xl"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            {/* QR Code */}
            <div className="py-4 text-center">
              <div className="inline-block p-2 bg-stone-50 rounded-2xl border-2 border-dashed border-[#5f259f]/30 shadow-inner">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Restaurant UPI payment QR code"
                    className="w-44 h-44 object-contain mx-auto"
                  />
                ) : (
                  <div className="w-44 h-44 flex items-center justify-center text-xs text-stone-400">
                    Generating QR...
                  </div>
                )}
              </div>

              <p className="text-[11px] font-bold text-stone-600 mt-2">
                Scan using PhonePe, Google Pay or another UPI app
              </p>
            </div>

            {/* Merchant UPI ID */}
            <div className="bg-purple-50/70 border border-purple-100 p-2.5 rounded-xl flex items-center justify-between text-xs mb-4">
              <div className="min-w-0 pr-2">
                <span className="text-[10px] uppercase font-bold text-purple-700 block">
                  Merchant UPI ID
                </span>

                <span className="font-mono text-stone-800 text-[11px] truncate block">
                  {merchantVpa || 'Not configured'}
                </span>
              </div>

              <button
                onClick={handleCopyVpa}
                disabled={!merchantVpa}
                className="flex items-center gap-1 text-[11px] font-bold text-[#5f259f] shrink-0 bg-white px-2 py-1 rounded-lg border border-purple-200 shadow-sm disabled:opacity-50"
              >
                {copiedVpa ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>

            {/* Open PhonePe */}
            <div className="space-y-2">
              <a
                href={
                  isValidPaymentRequest
                    ? phonePeIntentUri
                    : undefined
                }
                aria-disabled={!isValidPaymentRequest}
                className={`w-full bg-[#5f259f] hover:bg-[#521f8a] text-white font-extrabold text-xs py-3 rounded-2xl shadow-md transition flex items-center justify-center gap-2 ${
                  !isValidPaymentRequest
                    ? 'opacity-50 pointer-events-none'
                    : ''
                }`}
              >
                <Smartphone className="w-4 h-4" />
                <span>Open UPI App</span>
              </a>

              {/* Check Payment Status */}
              <button
                onClick={handleCheckPayment}
                disabled={
                  verifying ||
                  !isValidPaymentRequest
                }
                className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-extrabold text-xs py-3 rounded-2xl shadow-sm transition flex items-center justify-center gap-2"
              >
                {verifying ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Checking Payment...</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    <span>Check Payment Status</span>
                  </>
                )}
              </button>
            </div>

            {/* Payment Status */}
            <div className="mt-4 p-3 rounded-xl bg-stone-50 border border-stone-100 text-center">
              <div className="flex items-center justify-center gap-2 text-xs font-bold text-amber-600">
                <Loader2 className="w-3.5 h-3.5" />
                Awaiting payment confirmation
              </div>

              <p className="text-[10px] text-stone-400 mt-1">
                Your order will only be marked paid after trusted server verification.
              </p>
            </div>
          </>
        )}

        {/* Security Notice */}
        <div className="mt-3 text-center text-[10px] text-stone-400 flex items-center justify-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          <span>Payment status confirmed by the restaurant server</span>
        </div>
      </div>
    </div>
  );
};
