import React, { useEffect, useState } from 'react';
import { CustomerWallet, RewardConfig } from '../../types';
import {
  getCustomerWallet,
  calculateMaxRedeemableCoins,
  validateRedemption,
} from '../../lib/rewards';
import { formatPaise } from '../../lib/currency';
import { Coins, Sparkles, AlertCircle, CheckCircle2, ChevronRight, Info } from 'lucide-react';

interface RewardCheckoutCardProps {
  restaurantId: string;
  customerPhone: string;
  subtotalPaise: number;
  config: RewardConfig;
  selectedCoinsToRedeem: number;
  onCoinsChange: (coins: number) => void;
  onOpenWalletModal: () => void;
}

export const RewardCheckoutCard: React.FC<RewardCheckoutCardProps> = ({
  restaurantId,
  customerPhone,
  subtotalPaise,
  config,
  selectedCoinsToRedeem,
  onCoinsChange,
  onOpenWalletModal,
}) => {
  const [wallet, setWallet] = useState<CustomerWallet | null>(null);
  const [loading, setLoading] = useState(false);

  const cleanPhone = customerPhone.replace(/\D/g, '').slice(-10);

  useEffect(() => {
    let isMounted = true;
    if (cleanPhone.length === 10) {
      setLoading(true);
      getCustomerWallet(restaurantId, cleanPhone)
        .then((w) => {
          if (isMounted) {
            setWallet(w);
            if ((!w || w.availableCoins < config.minCoinsToRedeem) && selectedCoinsToRedeem !== 0) {
              onCoinsChange(0);
            }
          }
        })
        .finally(() => {
          if (isMounted) setLoading(false);
        });
    } else {
      setWallet(null);
      if (selectedCoinsToRedeem !== 0) {
        onCoinsChange(0);
      }
    }
    return () => {
      isMounted = false;
    };
  }, [cleanPhone, restaurantId, config.minCoinsToRedeem]);

  if (!config.isEnabled) return null;

  const walletCoins = wallet?.availableCoins || 0;
  const { maxCoins, maxDiscountPaise } = calculateMaxRedeemableCoins(
    subtotalPaise,
    walletCoins,
    config
  );

  const discountPaise = selectedCoinsToRedeem * (config.coinValuePaise || 100);

  return (
    <div className="bg-gradient-to-br from-amber-500/10 via-orange-500/5 to-amber-500/15 border-2 border-amber-300/80 rounded-3xl p-4 text-xs space-y-3 shadow-xs">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs">
            <Coins className="w-4 h-4" />
          </div>
          <div>
            <span className="font-black text-stone-900 text-xs block">
              VSW Rewards &amp; Coins
            </span>
            <span className="text-[10px] text-amber-900 font-medium">
              Dine-in Loyalty Program
            </span>
          </div>
        </div>

        {cleanPhone.length === 10 && (
          <button
            type="button"
            onClick={onOpenWalletModal}
            className="text-[10px] font-extrabold text-orange-700 bg-orange-100 hover:bg-orange-200 px-2.5 py-1 rounded-full transition active:scale-95 flex items-center gap-0.5"
          >
            <span>Passbook</span>
            <ChevronRight className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* Case 1: Phone not yet entered */}
      {cleanPhone.length < 10 ? (
        <div className="bg-white/80 p-3 rounded-2xl border border-amber-200/80 text-[11px] text-stone-600 flex items-start gap-2">
          <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            Enter your mobile number above to earn{' '}
            <strong className="text-amber-900">{config.rewardRatePercent}%</strong> in coins on this order, or to redeem previously earned coins!
          </div>
        </div>
      ) : loading ? (
        <div className="py-2 text-center text-stone-500 text-[11px] animate-pulse">
          Checking your reward wallet...
        </div>
      ) : walletCoins < config.minCoinsToRedeem ? (
        /* Case 2: User has 0 or fewer than min coins */
        <div className="bg-white/80 p-3 rounded-2xl border border-amber-200/80 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-stone-800">Available Balance</span>
            <span className="font-mono font-bold text-amber-700">{walletCoins} Coins</span>
          </div>
          <p className="text-[10px] text-stone-500 leading-relaxed">
            Minimum <strong>{config.minCoinsToRedeem} coins</strong> required for redemption. You will earn new coins on this order after payment!
          </p>
        </div>
      ) : (
        /* Case 3: User has redeemable coins */
        <div className="bg-white p-3.5 rounded-2xl border border-amber-200 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[10px] text-stone-400 uppercase tracking-wider block font-bold">
                Available to Redeem
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-base font-black text-amber-600 font-mono">
                  {walletCoins}
                </span>
                <span className="text-[10px] text-stone-500 font-semibold">
                  Coins ({formatPaise(walletCoins * config.coinValuePaise)})
                </span>
              </div>
            </div>
            <div className="text-right">
              <span className="text-[10px] text-stone-400 uppercase tracking-wider block font-bold">
                Max Allowed
              </span>
              <span className="text-xs font-black text-stone-800 font-mono">
                {maxCoins} Coins ({formatPaise(maxDiscountPaise)})
              </span>
            </div>
          </div>

          {/* Quick Selection Buttons */}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onCoinsChange(0)}
              className={`flex-1 py-1.5 rounded-xl font-bold text-[11px] transition ${
                selectedCoinsToRedeem === 0
                  ? 'bg-stone-900 text-white shadow-xs'
                  : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`}
            >
              Don't Redeem
            </button>
            {maxCoins >= 10 && (
              <button
                type="button"
                onClick={() => onCoinsChange(Math.floor(maxCoins / 2))}
                className={`flex-1 py-1.5 rounded-xl font-bold text-[11px] transition ${
                  selectedCoinsToRedeem === Math.floor(maxCoins / 2) && selectedCoinsToRedeem > 0
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                }`}
              >
                Use 50%
              </button>
            )}
            <button
              type="button"
              onClick={() => onCoinsChange(maxCoins)}
              className={`flex-1 py-1.5 rounded-xl font-bold text-[11px] transition ${
                selectedCoinsToRedeem === maxCoins && maxCoins > 0
                  ? 'bg-orange-600 text-white shadow-xs'
                  : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`}
            >
              Use Max ({maxCoins})
            </button>
          </div>

          {/* Applied Savings Banner */}
          {selectedCoinsToRedeem > 0 && (
            <div className="bg-emerald-50 border border-emerald-200 p-2 rounded-xl flex items-center justify-between text-emerald-900 text-[11px]">
              <span className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                Redeeming {selectedCoinsToRedeem} coins
              </span>
              <strong className="font-mono text-emerald-700">
                - {formatPaise(discountPaise)}
              </strong>
            </div>
          )}
        </div>
      )}

      {/* Critical Business Rule Clarification Note */}
      <div className="text-[10px] text-amber-950/80 bg-amber-100/60 p-2.5 rounded-xl flex items-start gap-1.5 leading-snug">
        <Sparkles className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
        <span>
          <strong>Fair Rewards Policy:</strong> Coins earned on this order are credited <em>after</em> payment verification and will be ready to spend on your next visit!
        </span>
      </div>
    </div>
  );
};
