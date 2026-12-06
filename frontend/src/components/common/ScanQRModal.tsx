import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { X, QrCode, Copy, Check, ExternalLink, Smartphone, Sparkles } from 'lucide-react';
import { DEMO_RESTAURANT_ID } from '../../lib/demoData';

interface ScanQRModalProps {
  isOpen: boolean;
  onClose: () => void;
  tableNumber?: string;
  token?: string;
}

export const ScanQRModal: React.FC<ScanQRModalProps> = ({
  isOpen,
  onClose,
  tableNumber = 'Table 2',
  token = 'vsw_t_anna_02_3m8x1',
}) => {
  const [selectedTable, setSelectedTable] = useState<{ number: string; token: string }>({
    number: tableNumber,
    token,
  });
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  // Derive target URL with hash and query param resilience for mobile QR scans
  const host = typeof window !== 'undefined' ? window.location.origin : '';
  const currentPath = `/menu/${DEMO_RESTAURANT_ID}/${encodeURIComponent(selectedTable.number)}?t=${selectedTable.token}`;
  // Using root path + query + hash ensures the edge reverse proxy serves index.html (200 OK) instead of 404
  const fullTargetUrl = `${host}/?table=${encodeURIComponent(selectedTable.number)}&t=${selectedTable.token}#${currentPath}`;

  useEffect(() => {
    if (!isOpen) return;
    QRCode.toDataURL(
      fullTargetUrl,
      {
        width: 320,
        margin: 2,
        color: {
          dark: '#1c1917', // stone-900
          light: '#ffffff',
        },
      },
      (err, url) => {
        if (!err && url) {
          setQrDataUrl(url);
        }
      }
    );
  }, [isOpen, fullTargetUrl]);

  if (!isOpen) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(fullTargetUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const tables = [
    { number: 'Table 1', token: 'vsw_t_anna_01_7k9a2', section: 'Main Hall' },
    { number: 'Table 2', token: 'vsw_t_anna_02_3m8x1', section: 'Main Hall' },
    { number: 'Table 3', token: 'vsw_t_anna_03_9p4w8', section: 'Family AC' },
    { number: 'Table 4', token: 'vsw_t_anna_04_2n5q6', section: 'Family AC' },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl relative my-8 border border-stone-100 text-stone-900 animate-in fade-in zoom-in duration-200">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-stone-400 hover:text-stone-700 p-2 rounded-xl hover:bg-stone-100 transition"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="text-center mb-4">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 border border-orange-200 text-orange-700 text-xs font-semibold mb-2">
            <QrCode className="w-3.5 h-3.5" />
            <span>Live Scan &amp; Order</span>
          </div>
          <h2 className="text-xl font-bold text-stone-900">
            Scan with Your Phone Camera
          </h2>
          <p className="text-xs text-stone-500 mt-1">
            Point your mobile camera to test ordering at <strong>Annapurna Family Restaurant</strong>
          </p>
        </div>

        {/* Table Selector Tabs */}
        <div className="flex items-center justify-center gap-1.5 mb-4 bg-stone-100 p-1 rounded-xl">
          {tables.map((t) => {
            const isSelected = selectedTable.number === t.number;
            return (
              <button
                key={t.number}
                type="button"
                onClick={() => setSelectedTable({ number: t.number, token: t.token })}
                className={`text-xs font-semibold py-1.5 px-3 rounded-lg transition ${
                  isSelected
                    ? 'bg-white text-orange-600 shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {t.number}
              </button>
            );
          })}
        </div>

        {/* QR Code Container */}
        <div className="bg-gradient-to-b from-orange-50/60 to-stone-50 p-4 rounded-2xl border border-orange-100 flex flex-col items-center justify-center">
          <div className="bg-white p-3 rounded-2xl shadow-md border border-stone-200 relative group">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Table QR Code"
                className="w-56 h-56 object-contain rounded-lg"
              />
            ) : (
              <div className="w-56 h-56 flex items-center justify-center text-xs text-stone-400">
                Generating QR...
              </div>
            )}
            
            {/* Center Brand Badge */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-10 h-10 rounded-xl bg-orange-600 text-white flex items-center justify-center font-black text-sm shadow-md border-2 border-white">
                VSW
              </div>
            </div>
          </div>

          <div className="mt-3 text-center">
            <span className="text-xs font-bold text-stone-800 block">
              {selectedTable.number} Standee
            </span>
            <span className="text-[11px] text-stone-500">
              No app install needed &bull; Opens instant mobile menu
            </span>
          </div>
        </div>

        {/* 3 Step Instruction */}
        <div className="grid grid-cols-3 gap-2 mt-4 text-center">
          <div className="bg-stone-50 p-2 rounded-xl border border-stone-100">
            <span className="text-[10px] font-bold text-orange-600 block uppercase">Step 1</span>
            <span className="text-[11px] text-stone-700 font-medium">Scan QR Code</span>
          </div>
          <div className="bg-stone-50 p-2 rounded-xl border border-stone-100">
            <span className="text-[10px] font-bold text-orange-600 block uppercase">Step 2</span>
            <span className="text-[11px] text-stone-700 font-medium">Add Dosa / Biryani</span>
          </div>
          <div className="bg-stone-50 p-2 rounded-xl border border-stone-100">
            <span className="text-[10px] font-bold text-orange-600 block uppercase">Step 3</span>
            <span className="text-[11px] text-stone-700 font-medium">PhonePe / Counter</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 mt-5">
          <button
            type="button"
            onClick={handleCopy}
            className="flex-1 py-2.5 px-3 rounded-xl border border-stone-300 text-stone-700 hover:bg-stone-50 text-xs font-semibold flex items-center justify-center gap-1.5 transition"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700">Link Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Menu Link</span>
              </>
            )}
          </button>

          <a
            href={fullTargetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 py-2.5 px-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition shadow-sm text-center"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Menu Direct</span>
          </a>
        </div>
      </div>
    </div>
  );
};
