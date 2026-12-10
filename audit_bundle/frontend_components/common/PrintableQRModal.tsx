import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Table, Restaurant } from '../../types';
import { X, Printer, Download, ExternalLink, QrCode } from 'lucide-react';
import { useRouter } from '../../lib/router';

interface PrintableQRModalProps {
  isOpen: boolean;
  onClose: () => void;
  table: Table | null;
  restaurant: Restaurant;
}

export const PrintableQRModal: React.FC<PrintableQRModalProps> = ({
  isOpen,
  onClose,
  table,
  restaurant,
}) => {
  const { navigate } = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  // Build the public customer URL with unguessable token and resilient hash routing
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const menuPath = table
    ? `/menu/${restaurant.id}/${encodeURIComponent(table.tableNumber)}?t=${encodeURIComponent(table.qrToken)}`
    : '';
  const fullCustomerUrl = table
    ? `${origin}/?table=${encodeURIComponent(table.tableNumber)}&t=${encodeURIComponent(table.qrToken)}#${menuPath}`
    : '';

  useEffect(() => {
    if (!isOpen || !table || !fullCustomerUrl) return;
    let isActive = true;
    QRCode.toDataURL(
      fullCustomerUrl,
      {
        width: 320,
        margin: 2,
        color: {
          dark: '#1c1917', // stone-900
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
  }, [isOpen, table, fullCustomerUrl]);

  if (!isOpen || !table) return null;

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadImage = () => {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.download = `${restaurant.name.replace(/\s+/g, '_')}_${table.tableNumber.replace(/\s+/g, '_')}_QR.png`;
    link.href = qrDataUrl;
    link.click();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl relative my-8 border border-stone-100">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-stone-400 hover:text-stone-700 p-1 rounded-lg"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="mb-4">
          <div className="text-[11px] font-bold text-orange-700 bg-orange-100 px-2.5 py-0.5 rounded-full inline-block">
            Printable Table Standee
          </div>
          <h2 className="text-xl font-bold text-stone-900 mt-1">
            {table.tableNumber} QR Code Card
          </h2>
          <p className="text-xs text-stone-500">
            Unguessable token: <span className="font-mono text-stone-700">{table.qrToken}</span>
          </p>
        </div>

        {/* Printable Card Area */}
        <div
          id="printable-standee-card"
          className="bg-white border-2 border-stone-800 rounded-2xl p-6 text-center shadow-sm space-y-4 my-4"
        >
          <div>
            <div className="text-xs font-bold uppercase tracking-widest text-orange-600">
              VSW QR Restaurant OS
            </div>
            <h3 className="text-xl font-extrabold text-stone-900 mt-0.5">
              {restaurant.name}
            </h3>
            {restaurant.city && (
              <div className="text-[11px] text-stone-500">{restaurant.city}</div>
            )}
          </div>

          <div className="bg-stone-900 text-white font-black text-lg py-1 px-4 rounded-xl inline-block tracking-wider uppercase">
            {table.tableNumber}
          </div>

          {/* QR Code image */}
          <div className="flex justify-center p-2 bg-stone-50 rounded-xl border border-stone-200 w-fit mx-auto">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`${table.tableNumber} QR Code`}
                className="w-48 h-48 object-contain"
              />
            ) : (
              <div className="w-48 h-48 flex items-center justify-center text-xs text-stone-400">
                Generating QR...
              </div>
            )}
          </div>

          <div className="space-y-1 text-xs text-stone-700 font-medium">
            <p className="font-bold text-stone-900 text-sm">
              Scan with Phone Camera to Order
            </p>
            <p className="text-[11px] text-stone-500">
              1. Open camera or Google Lens &bull; 2. Tap to view menu &bull; 3. Settle bill at counter
            </p>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            onClick={() => {
              onClose();
              navigate(menuPath);
            }}
            className="text-xs font-semibold text-stone-700 hover:text-orange-600 flex items-center gap-1.5 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Menu in Browser</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={handleDownloadImage}
              className="px-3.5 py-2 text-xs font-semibold rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 transition flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PNG</span>
            </button>
            <button
              onClick={handlePrint}
              className="px-4 py-2 text-xs font-semibold rounded-xl bg-orange-600 hover:bg-orange-700 text-white transition flex items-center gap-1.5 shadow-sm"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Standee</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
