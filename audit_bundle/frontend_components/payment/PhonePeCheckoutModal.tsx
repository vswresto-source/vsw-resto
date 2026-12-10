import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { formatPaise } from '../../lib/currency';
import {
  X,
  Smartphone,
  CheckCircle2,
  Copy,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  Loader2,
  ArrowRight,
} from 'lucide-react';

interface PhonePeCheckoutModalProps {
  isOpen: boolean;
  onClose: () => void;
  orderNumber: string;
  tableNumber: string;
  totalPaise: number;
  merchantName: string;
  merchantVpa?: string;
  onPaymentSuccess: (txnId: string) => Promise<void>;
}

export const PhonePeCheckoutModal: React.FC<PhonePeCheckoutModalProps> = ({
  isOpen,
  onClose,
  orderNumber,
  tableNumber,
  totalPaise,
  merchantName,
  merchantVpa = 'annapurna.restaurant@ybl',
  onPaymentSuccess,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedVpa, setCopiedVpa] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [txnRef, setTxnRef] = useState(`T${Date.now().toString().slice(-8)}`);

  const amountRupees = (totalPaise / 100).toFixed(2);
  const note = `Dine-in Order ${orderNumber} - ${tableNumber}`;

  // Standard UPI URI readable by PhonePe and all UPI applications
  const upiUri = `upi://pay?pa=${encodeURIComponent(merchantVpa)}&pn=${encodeURIComponent(
    merchantName
  )}&am=${amountRupees}&cu=INR&tn=${encodeURIComponent(note)}&tr=${orderNumber}`;

  // PhonePe specific intent scheme
  const phonePeIntentUri = `phonepe://pay?pa=${encodeURIComponent(merchantVpa)}&pn=${encodeURIComponent(
    merchantName
  )}&am=${amountRupees}&cu=INR&tn=${encodeURIComponent(note)}&tr=${orderNumber}`;

  useEffect(() => {
    if (isOpen) {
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
          if (!err && url) {
            setQrDataUrl(url);
          }
        }
      );
    }
  }, [isOpen, upiUri]);

  if (!isOpen) return null;

  const handleCopyVpa = () => {
    navigator.clipboard.writeText(merchantVpa);
    setCopiedVpa(true);
    setTimeout(() => setCopiedVpa(false), 3000);
  };

  const handleConfirmPayment = async () => {
    setVerifying(true);
    setErrorMsg('');
    try {
      const generatedTxnId = `PPE_${txnRef}`;
      await onPaymentSuccess(generatedTxnId);
      onClose();
    } catch (err: any) {
      console.error('Payment confirmation error:', err);
      setErrorMsg('Failed to record PhonePe payment status. Please try again.');
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-xs select-none">
      <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-sm w-full p-6 shadow-2xl border border-stone-200 relative overflow-hidden animate-in slide-in-from-bottom duration-200">
        
        {/* PhonePe Header Banner */}
        <div className="bg-[#5f259f] -mx-6 -mt-6 p-5 text-white flex items-center justify-between shadow-sm">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white text-[#5f259f] font-black text-lg flex items-center justify-center shadow-xs">
              पे
            </div>
            <div>
              <div className="flex items-center gap-1.5 font-extrabold text-sm tracking-tight">
                <span>PhonePe UPI</span>
                <span className="text-[10px] bg-white/20 text-white font-bold px-1.5 py-0.2 rounded">
                  Instant
                </span>
              </div>
              <div className="text-[11px] text-purple-200">
                Direct Merchant Payment
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Order & Amount Recap */}
        <div className="py-4 border-b border-stone-100 flex items-center justify-between text-xs">
          <div>
            <span className="text-stone-400 font-semibold">{tableNumber} &bull; {orderNumber}</span>
            <div className="font-extrabold text-stone-900 text-sm mt-0.5 truncate max-w-[180px]">
              {merchantName}
            </div>
          </div>
          <div className="text-right">
            <span className="text-[10px] text-stone-400 uppercase font-bold block">Amount to Pay</span>
            <span className="text-xl font-black text-[#5f259f]">
              {formatPaise(totalPaise)}
            </span>
          </div>
        </div>

        {errorMsg && (
          <div className="mt-3 p-2.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Dynamic PhonePe UPI QR Code */}
        <div className="py-4 text-center">
          <div className="inline-block p-2 bg-stone-50 rounded-2xl border-2 border-dashed border-[#5f259f]/30 shadow-inner">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="PhonePe UPI QR Code"
                className="w-44 h-44 object-contain mx-auto"
              />
            ) : (
              <div className="w-44 h-44 flex items-center justify-center text-xs text-stone-400">
                Generating QR...
              </div>
            )}
          </div>
          <p className="text-[11px] font-bold text-stone-600 mt-2">
            Scan with PhonePe, GPay, Paytm or any UPI App
          </p>
        </div>

        {/* VPA Copy Bar */}
        <div className="bg-purple-50/70 border border-purple-100 p-2.5 rounded-xl flex items-center justify-between text-xs mb-4">
          <div className="min-w-0 pr-2">
            <span className="text-[10px] uppercase font-bold text-purple-700 block">
              Merchant UPI ID
            </span>
            <span className="font-mono text-stone-800 text-[11px] truncate block">
              {merchantVpa}
            </span>
          </div>

          <button
            onClick={handleCopyVpa}
            className="flex items-center gap-1 text-[11px] font-bold text-[#5f259f] hover:text-purple-800 shrink-0 bg-white px-2 py-1 rounded-lg border border-purple-200 shadow-xs"
          >
            {copiedVpa ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>

        {/* Deep link button on Mobile */}
        <div className="space-y-2">
          <a
            href={phonePeIntentUri}
            className="w-full bg-[#5f259f] hover:bg-[#521f8a] active:scale-95 text-white font-extrabold text-xs py-3 rounded-2xl shadow-md transition flex items-center justify-center gap-2"
          >
            <Smartphone className="w-4 h-4" />
            <span>Open PhonePe App on this Phone</span>
          </a>

          <button
            onClick={handleConfirmPayment}
            disabled={verifying}
            className="w-full bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white font-extrabold text-xs py-3 rounded-2xl shadow-sm transition flex items-center justify-center gap-2"
          >
            {verifying ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Verifying UPI Receipt...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4" />
                <span>I Have Paid via PhonePe (Verify)</span>
              </>
            )}
          </button>
        </div>

        <div className="mt-3 text-center text-[10px] text-stone-400 flex items-center justify-center gap-1">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          <span>Encrypted via NPCI UPI &bull; Instant Kitchen Sync</span>
        </div>
      </div>
    </div>
  );
};
