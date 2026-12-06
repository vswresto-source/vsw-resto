import React, { useEffect, useState } from 'react';
import { CustomerWallet, RewardTransaction, RewardConfig } from '../../types';
import {
  getCustomerWallet,
  getCustomerTransactions,
  getRewardConfig,
  DEFAULT_REWARD_CONFIG,
} from '../../lib/rewards';
import { formatPaise } from '../../lib/currency';
import {
  X,
  Coins,
  Sparkles,
  TrendingUp,
  Receipt,
  Clock,
  ShieldCheck,
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  Phone,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';

interface CustomerWalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  restaurantId: string;
  restaurantName: string;
  initialPhone?: string;
}

export const CustomerWalletModal: React.FC<CustomerWalletModalProps> = ({
  isOpen,
  onClose,
  restaurantId,
  restaurantName,
  initialPhone = '',
}) => {
  const [phone, setPhone] = useState(initialPhone);
  const [wallet, setWallet] = useState<CustomerWallet | null>(null);
  const [transactions, setTransactions] = useState<RewardTransaction[]>([]);
  const [config, setConfig] = useState<RewardConfig>(DEFAULT_REWARD_CONFIG);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);

  useEffect(() => {
    if (isOpen) {
      getRewardConfig(restaurantId).then(setConfig);
      if (initialPhone && initialPhone.length >= 10) {
        setPhone(initialPhone);
        handleLookup(initialPhone);
      }
    }
  }, [isOpen, initialPhone, restaurantId]);

  if (!isOpen) return null;

  const handleLookup = async (lookupPhone?: string) => {
    const targetPhone = (lookupPhone || phone).replace(/\D/g, '').slice(-10);
    if (!targetPhone || targetPhone.length !== 10) return;

    setLoading(true);
    setSearched(true);
    try {
      const [walletData, txs] = await Promise.all([
        getCustomerWallet(restaurantId, targetPhone),
        getCustomerTransactions(restaurantId, targetPhone),
      ]);
      setWallet(walletData);
      setTransactions(txs);
    } catch (err) {
      console.error('Error fetching wallet:', err);
    } finally {
      setLoading(false);
    }
  };

  const coinRupeeValue = wallet
    ? formatPaise(wallet.availableCoins * (config.coinValuePaise || 100))
    : '₹0.00';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-stone-200 flex flex-col max-h-[90vh]">
        
        {/* Modal Header */}
        <div className="bg-gradient-to-r from-amber-500 via-orange-500 to-amber-600 p-5 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center shadow-inner">
              <Coins className="w-5 h-5 text-amber-100" />
            </div>
            <div>
              <h3 className="font-extrabold text-base tracking-tight leading-tight">
                {restaurantName} Coins
              </h3>
              <p className="text-[11px] text-amber-100 font-medium">
                Customer Dine-in Rewards Wallet
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/25 flex items-center justify-center transition active:scale-95"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {/* Phone lookup bar */}
          <div className="bg-stone-50 p-3 rounded-2xl border border-stone-200 space-y-2">
            <label className="text-[11px] font-bold text-stone-600 block">
              Enter 10-digit Mobile Number to Check Balance
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <span className="absolute left-3 top-2.5 text-xs font-bold text-stone-400">
                  +91
                </span>
                <input
                  type="tel"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="98765 43210"
                  className="w-full pl-11 pr-3 py-2 text-xs font-mono font-bold bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
              <button
                onClick={() => handleLookup()}
                disabled={loading || phone.length < 10}
                className="bg-orange-600 disabled:opacity-50 hover:bg-orange-700 active:scale-95 text-white text-xs font-bold px-4 py-2 rounded-xl transition shadow-xs flex items-center gap-1.5"
              >
                {loading ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : 'Check'}
              </button>
            </div>
          </div>

          {/* Wallet Balance Card */}
          {wallet ? (
            <div className="bg-gradient-to-br from-stone-900 to-stone-800 rounded-3xl p-5 text-white shadow-lg space-y-4 relative overflow-hidden">
              <div className="absolute top-0 right-0 -mr-6 -mt-6 w-24 h-24 bg-amber-500/10 rounded-full blur-xl pointer-events-none" />
              
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                    Available Balance
                  </span>
                  <div className="flex items-baseline gap-2 mt-1">
                    <span className="text-3xl font-black text-amber-400 tracking-tight font-mono">
                      {wallet.availableCoins}
                    </span>
                    <span className="text-xs font-bold text-stone-300">Coins</span>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider block">
                    Rupee Value
                  </span>
                  <span className="text-base font-black text-emerald-400 font-mono mt-1 block">
                    {coinRupeeValue}
                  </span>
                </div>
              </div>

              {/* Quick stats grid */}
              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-stone-700 text-xs">
                <div className="p-2 bg-stone-800/80 rounded-xl">
                  <span className="text-[10px] text-stone-400 block font-medium">
                    Lifetime Earned
                  </span>
                  <strong className="text-stone-200 font-mono text-xs">
                    {wallet.lifetimeCoinsEarned} coins
                  </strong>
                </div>
                <div className="p-2 bg-stone-800/80 rounded-xl">
                  <span className="text-[10px] text-stone-400 block font-medium">
                    Total Savings
                  </span>
                  <strong className="text-emerald-400 font-mono text-xs">
                    {formatPaise(wallet.lifetimeSavingsPaise)}
                  </strong>
                </div>
              </div>

              {/* Status footer */}
              <div className="flex items-center justify-between text-[10px] text-stone-400 pt-1">
                <span>Customer: +91 {wallet.customerPhone}</span>
                <span>Active Member</span>
              </div>
            </div>
          ) : searched && !loading ? (
            <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200 text-xs text-amber-900 space-y-1">
              <div className="flex items-center gap-1.5 font-bold">
                <Sparkles className="w-4 h-4 text-amber-600" />
                <span>New Loyalty Member</span>
              </div>
              <p className="text-[11px] text-amber-800 leading-relaxed">
                No coin balance found yet for this phone number. Place an order on any table to start earning <strong>{config.rewardRatePercent}%</strong> in reward coins!
              </p>
            </div>
          ) : null}

          {/* Reward Rules Quick Explainer */}
          <div className="bg-stone-50 rounded-2xl p-3.5 border border-stone-200 text-xs space-y-1.5">
            <div className="flex items-center gap-1.5 font-bold text-stone-800 text-[11px]">
              <HelpCircle className="w-3.5 h-3.5 text-orange-600" />
              <span>How VSW Rewards Work</span>
            </div>
            <ul className="text-[10px] text-stone-600 space-y-1 list-disc pl-4">
              <li>
                Earn <strong>{config.rewardRatePercent}%</strong> back in coins on bills of {formatPaise(config.minBillAmountPaise)} or more.
              </li>
              <li>
                <strong>1 Coin = {formatPaise(config.coinValuePaise)}</strong> instant discount.
              </li>
              <li>
                Coins from your current order are credited <em>after</em> payment is verified and can be used on your next visit!
              </li>
              <li>
                Redeem up to <strong>{config.maxRedeemPercent}%</strong> of your bill using previously earned coins.
              </li>
            </ul>
          </div>

          {/* Transaction History Ledger */}
          <div>
            <h4 className="text-xs font-extrabold text-stone-900 tracking-tight flex items-center justify-between mb-2">
              <span>Auditable Coin Ledger</span>
              <span className="text-[10px] text-stone-500 font-normal">
                {transactions.length} record{transactions.length === 1 ? '' : 's'}
              </span>
            </h4>

            {transactions.length === 0 ? (
              <div className="p-4 text-center text-xs text-stone-400 bg-stone-50 rounded-2xl border border-dashed border-stone-200">
                No coin transactions recorded yet.
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {transactions.map((tx) => {
                  const isCredit = tx.coins > 0;
                  return (
                    <div
                      key={tx.id}
                      className="p-3 bg-white rounded-2xl border border-stone-200 shadow-2xs text-xs flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2.5">
                        <div
                          className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                            isCredit
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-orange-100 text-orange-800'
                          }`}
                        >
                          {isCredit ? (
                            <ArrowDownLeft className="w-4 h-4" />
                          ) : (
                            <ArrowUpRight className="w-4 h-4" />
                          )}
                        </div>
                        <div>
                          <div className="font-bold text-stone-900 flex items-center gap-1.5 text-[11px]">
                            <span>
                              {tx.type === 'EARN'
                                ? 'Coins Earned'
                                : tx.type === 'REDEEM'
                                ? 'Coins Redeemed'
                                : 'Reversal Adjustment'}
                            </span>
                            {tx.orderId && (
                              <span className="font-mono text-[9px] bg-stone-100 text-stone-600 px-1 rounded">
                                {tx.orderId}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-stone-500 leading-tight">
                            {tx.note}
                          </div>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div
                          className={`font-mono font-black text-xs ${
                            isCredit ? 'text-emerald-600' : 'text-stone-900'
                          }`}
                        >
                          {isCredit ? `+${tx.coins}` : tx.coins}
                        </div>
                        <div className="text-[9px] text-stone-400 font-mono">
                          Bal: {tx.balanceAfter}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className="p-3 bg-stone-50 border-t border-stone-200 flex justify-end shrink-0">
          <button
            onClick={onClose}
            className="w-full bg-stone-900 hover:bg-stone-800 text-white font-bold text-xs py-2.5 rounded-xl transition active:scale-95 shadow-xs"
          >
            Close Wallet
          </button>
        </div>
      </div>
    </div>
  );
};
