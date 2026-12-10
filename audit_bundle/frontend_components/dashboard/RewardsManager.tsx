import React, { useEffect, useState } from 'react';
import { RewardConfig, RewardTransaction, CustomerWallet, Order } from '../../types';
import {
  DEFAULT_REWARD_CONFIG,
  getRewardConfig,
  saveRewardConfig,
  DEMO_WALLETS,
  DEMO_TRANSACTIONS,
} from '../../lib/rewards';
import { formatPaise, formatISTDateTime, rupeesToPaise, paiseToRupees } from '../../lib/currency';
import { db } from '../../firebase';
import { collection, query, where, getDocs, onSnapshot } from 'firebase/firestore';
import {
  Coins,
  Sparkles,
  TrendingUp,
  Sliders,
  Save,
  CheckCircle2,
  RefreshCw,
  Search,
  ArrowDownLeft,
  ArrowUpRight,
  ShieldCheck,
  Users,
  Percent,
  Receipt,
  HelpCircle,
} from 'lucide-react';

interface RewardsManagerProps {
  restaurantId: string;
  orders: Order[];
  onShowNotice: (msg: string) => void;
}

export const RewardsManager: React.FC<RewardsManagerProps> = ({
  restaurantId,
  orders,
  onShowNotice,
}) => {
  const [config, setConfig] = useState<RewardConfig>(DEFAULT_REWARD_CONFIG);
  const [transactions, setTransactions] = useState<RewardTransaction[]>([]);
  const [wallets, setWallets] = useState<CustomerWallet[]>([]);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  // Form field state
  const [isEnabled, setIsEnabled] = useState(true);
  const [rewardRatePercent, setRewardRatePercent] = useState('5');
  const [coinValueRupees, setCoinValueRupees] = useState('1.00');
  const [minBillRupees, setMinBillRupees] = useState('100');
  const [maxCoinsPerOrder, setMaxCoinsPerOrder] = useState('250');
  const [maxRedeemPercent, setMaxRedeemPercent] = useState('30');
  const [minCoinsToRedeem, setMinCoinsToRedeem] = useState('10');
  const [coinExpiryDays, setCoinExpiryDays] = useState('90');

  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'config' | 'ledger' | 'wallets'>('overview');
  const [searchPhone, setSearchPhone] = useState('');

  // Load config & data
  useEffect(() => {
    let isMounted = true;
    async function loadRewardData() {
      setLoading(true);
      try {
        const cfg = await getRewardConfig(restaurantId);
        if (isMounted) {
          setConfig(cfg);
          setIsEnabled(cfg.isEnabled);
          setRewardRatePercent(String(cfg.rewardRatePercent));
          setCoinValueRupees((cfg.coinValuePaise / 100).toFixed(2));
          setMinBillRupees(String(cfg.minBillAmountPaise / 100));
          setMaxCoinsPerOrder(String(cfg.maxCoinsPerOrder));
          setMaxRedeemPercent(String(cfg.maxRedeemPercent));
          setMinCoinsToRedeem(String(cfg.minCoinsToRedeem));
          setCoinExpiryDays(String(cfg.coinExpiryDays));
        }

        // Fetch transactions from Firestore
        const txList: RewardTransaction[] = [];
        try {
          const q = query(
            collection(db, 'rewardTransactions'),
            where('restaurantId', '==', restaurantId)
          );
          const snap = await getDocs(q);
          snap.forEach((d) => txList.push({ id: d.id, ...d.data() } as RewardTransaction));
        } catch (err) {
          console.warn('Firestore rewardTransactions read notice:', err);
        }

        // Fetch wallets from Firestore
        const walletList: CustomerWallet[] = [];
        try {
          const wQ = query(
            collection(db, 'customerWallets'),
            where('restaurantId', '==', restaurantId)
          );
          const wSnap = await getDocs(wQ);
          wSnap.forEach((d) => walletList.push({ id: d.id, ...d.data() } as CustomerWallet));
        } catch (err) {
          console.warn('Firestore customerWallets read notice:', err);
        }

        // Include seed demo data if demo restaurant
        if (restaurantId === 'annapurna_demo') {
          DEMO_TRANSACTIONS.forEach((tx) => {
            if (!txList.some((t) => t.id === tx.id)) txList.push(tx);
          });
          Object.values(DEMO_WALLETS).forEach((w) => {
            if (!walletList.some((wallet) => wallet.customerPhone === w.customerPhone)) {
              walletList.push(w);
            }
          });
        }

        // Also parse any coin activity from live orders array
        orders.forEach((ord) => {
          if (ord.customerPhone && (ord.coinsRedeemed || (ord.coinsCredited && ord.coinsEarned))) {
            const clean = ord.customerPhone.replace(/\D/g, '').slice(-10);
            if (!walletList.some((w) => w.customerPhone === clean)) {
              walletList.push({
                id: `${restaurantId}_${clean}`,
                restaurantId,
                customerPhone: clean,
                customerName: ord.customerName,
                availableCoins: ord.coinsEarned || 0,
                lifetimeCoinsEarned: ord.coinsEarned || 0,
                lifetimeCoinsRedeemed: ord.coinsRedeemed || 0,
                lifetimeSavingsPaise: ord.coinDiscountPaise || 0,
                lastActiveAt: ord.updatedAt || ord.createdAt,
                createdAt: ord.createdAt,
                updatedAt: ord.updatedAt || ord.createdAt,
              });
            }
          }
        });

        txList.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        walletList.sort((a, b) => b.availableCoins - a.availableCoins);

        if (isMounted) {
          setTransactions(txList);
          setWallets(walletList);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadRewardData();
    return () => {
      isMounted = false;
    };
  }, [restaurantId, orders]);

  // Handle configuration save
  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updatedConfig: RewardConfig = {
        restaurantId,
        isEnabled,
        rewardRatePercent: Math.max(1, Math.min(100, Number(rewardRatePercent) || 5)),
        coinValuePaise: Math.max(10, rupeesToPaise(coinValueRupees) || 100),
        minBillAmountPaise: Math.max(0, rupeesToPaise(minBillRupees) || 10000),
        maxCoinsPerOrder: Math.max(10, Number(maxCoinsPerOrder) || 250),
        maxRedeemPercent: Math.max(5, Math.min(100, Number(maxRedeemPercent) || 30)),
        minCoinsToRedeem: Math.max(1, Number(minCoinsToRedeem) || 10),
        coinExpiryDays: Math.max(0, Number(coinExpiryDays) || 90),
        updatedAt: new Date().toISOString(),
      };

      await saveRewardConfig(restaurantId, updatedConfig);
      setConfig(updatedConfig);
      onShowNotice('Reward & Coins configuration saved successfully.');
    } catch (err: any) {
      console.error('Error saving reward config:', err);
      onShowNotice('Failed to update reward rules.');
    } finally {
      setSaving(false);
    }
  };

  // Analytics Aggregates
  const totalCoinsIssued = wallets.reduce((acc, curr) => acc + (curr.lifetimeCoinsEarned || 0), 0);
  const totalCoinsRedeemed = wallets.reduce((acc, curr) => acc + (curr.lifetimeCoinsRedeemed || 0), 0);
  const totalRupeeSavingsPaise = wallets.reduce((acc, curr) => acc + (curr.lifetimeSavingsPaise || 0), 0);
  const activeWalletsCount = wallets.length;
  const repeatRedeemersCount = wallets.filter((w) => w.lifetimeCoinsRedeemed > 0).length;
  const repeatRate = activeWalletsCount > 0 ? Math.round((repeatRedeemersCount / activeWalletsCount) * 100) : 0;

  // Filtered ledger and wallets
  const filteredTxs = transactions.filter((tx) =>
    searchPhone.trim() ? tx.customerPhone.includes(searchPhone.trim()) : true
  );

  const filteredWallets = wallets.filter((w) =>
    searchPhone.trim() ? w.customerPhone.includes(searchPhone.trim()) : true
  );

  return (
    <div className="space-y-6">
      {/* Top Banner & Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-extrabold text-stone-900 tracking-tight">
              Rewards &amp; Coins Loyalty Hub
            </h1>
            <span
              className={`text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full ${
                config.isEnabled
                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                  : 'bg-stone-200 text-stone-700'
              }`}
            >
              {config.isEnabled ? 'Program Active' : 'Program Paused'}
            </span>
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            Indian restaurant repeat customer retention engine. Coins earned on verified payment, redeemable on subsequent dining visits.
          </p>
        </div>

        {/* Sub-tabs */}
        <div className="flex items-center bg-stone-100 p-1 rounded-2xl border border-stone-200 text-xs font-bold shrink-0">
          <button
            onClick={() => setActiveSubTab('overview')}
            className={`px-3 py-1.5 rounded-xl transition ${
              activeSubTab === 'overview'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Overview
          </button>
          <button
            onClick={() => setActiveSubTab('config')}
            className={`px-3 py-1.5 rounded-xl transition ${
              activeSubTab === 'config'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Reward Rules
          </button>
          <button
            onClick={() => setActiveSubTab('ledger')}
            className={`px-3 py-1.5 rounded-xl transition ${
              activeSubTab === 'ledger'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Transaction Ledger
          </button>
          <button
            onClick={() => setActiveSubTab('wallets')}
            className={`px-3 py-1.5 rounded-xl transition ${
              activeSubTab === 'wallets'
                ? 'bg-white text-stone-900 shadow-xs'
                : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            Customer Wallets
          </button>
        </div>
      </div>

      {/* SUBTAB 1: OVERVIEW & ANALYTICS */}
      {activeSubTab === 'overview' && (
        <div className="space-y-6">
          {/* 5 Core Loyalty KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
            <div className="bg-white p-4 rounded-3xl border border-stone-200 shadow-xs space-y-1">
              <span className="text-[10px] uppercase tracking-wider font-extrabold text-stone-400 block">
                Total Coins Issued
              </span>
              <div className="text-2xl font-black text-amber-500 font-mono">
                {totalCoinsIssued.toLocaleString('en-IN')}
              </div>
              <span className="text-[10px] text-stone-500 font-medium block">
                Issued to guests post-payment
              </span>
            </div>

            <div className="bg-white p-4 rounded-3xl border border-stone-200 shadow-xs space-y-1">
              <span className="text-[10px] uppercase tracking-wider font-extrabold text-stone-400 block">
                Coins Redeemed
              </span>
              <div className="text-2xl font-black text-orange-600 font-mono">
                {totalCoinsRedeemed.toLocaleString('en-IN')}
              </div>
              <span className="text-[10px] text-stone-500 font-medium block">
                Deducted on table orders
              </span>
            </div>

            <div className="bg-white p-4 rounded-3xl border border-stone-200 shadow-xs space-y-1">
              <span className="text-[10px] uppercase tracking-wider font-extrabold text-stone-400 block">
                Customer Savings
              </span>
              <div className="text-2xl font-black text-emerald-600 font-mono">
                {formatPaise(totalRupeeSavingsPaise)}
              </div>
              <span className="text-[10px] text-stone-500 font-medium block">
                Discount granted to diners
              </span>
            </div>

            <div className="bg-white p-4 rounded-3xl border border-stone-200 shadow-xs space-y-1">
              <span className="text-[10px] uppercase tracking-wider font-extrabold text-stone-400 block">
                Active Member Wallets
              </span>
              <div className="text-2xl font-black text-stone-900 font-mono">
                {activeWalletsCount}
              </div>
              <span className="text-[10px] text-stone-500 font-medium block">
                Enrolled phone numbers
              </span>
            </div>

            <div className="bg-white p-4 rounded-3xl border border-stone-200 shadow-xs space-y-1">
              <span className="text-[10px] uppercase tracking-wider font-extrabold text-stone-400 block">
                Repeat Diner Rate
              </span>
              <div className="text-2xl font-black text-[#5f259f] font-mono">
                {repeatRate}%
              </div>
              <span className="text-[10px] text-stone-500 font-medium block">
                Members redeeming coins
              </span>
            </div>
          </div>

          {/* Business Rule Guarantee Banner */}
          <div className="bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-amber-500/15 border border-amber-300 rounded-3xl p-5 text-xs text-amber-950 space-y-2">
            <div className="flex items-center gap-2 font-bold text-amber-900 text-sm">
              <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0" />
              <span>VSW Authoritative Loyalty &amp; Critical Rule Guarantee</span>
            </div>
            <p className="text-[11px] text-stone-700 leading-relaxed max-w-4xl">
              <strong>Critical Business Invariant Enforced:</strong> Reward coins earned from the current order are credited strictly <em>after</em> cash collection or PhonePe settlement verification. Customers cannot use newly earned coins on that same order. Only previously credited coins from past visits may be redeemed at checkout.
            </p>
          </div>

          {/* Quick Preview of Recent Transactions & Wallets */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Recent Ledger Entries */}
            <div className="bg-white p-5 rounded-3xl border border-stone-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-stone-900 text-sm flex items-center gap-2">
                  <Receipt className="w-4 h-4 text-orange-600" />
                  <span>Recent Ledger Activity</span>
                </h3>
                <button
                  onClick={() => setActiveSubTab('ledger')}
                  className="text-xs text-orange-600 font-bold hover:underline"
                >
                  View All &rarr;
                </button>
              </div>

              {transactions.length === 0 ? (
                <div className="p-6 text-center text-xs text-stone-400 bg-stone-50 rounded-2xl">
                  No reward transactions recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-stone-100 text-xs">
                  {transactions.slice(0, 5).map((tx) => {
                    const isCredit = tx.coins > 0;
                    return (
                      <div key={tx.id} className="py-2.5 flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <div
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                              isCredit
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-orange-100 text-orange-800'
                            }`}
                          >
                            {isCredit ? (
                              <ArrowDownLeft className="w-3.5 h-3.5" />
                            ) : (
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-stone-900 flex items-center gap-1.5 text-[11px]">
                              <span>+91 {tx.customerPhone}</span>
                              <span className="text-[9px] px-1 py-0.2 rounded bg-stone-100 font-mono text-stone-600">
                                {tx.type}
                              </span>
                            </div>
                            <div className="text-[10px] text-stone-500">
                              {formatISTDateTime(tx.createdAt)}
                            </div>
                          </div>
                        </div>

                        <div className="text-right">
                          <span
                            className={`font-mono font-black text-xs ${
                              isCredit ? 'text-emerald-600' : 'text-stone-900'
                            }`}
                          >
                            {isCredit ? `+${tx.coins}` : tx.coins} coins
                          </span>
                          <span className="text-[9px] text-stone-400 block font-mono">
                            Bal: {tx.balanceAfter}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Top Customer Wallets */}
            <div className="bg-white p-5 rounded-3xl border border-stone-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-extrabold text-stone-900 text-sm flex items-center gap-2">
                  <Users className="w-4 h-4 text-amber-600" />
                  <span>Top Customer Wallets</span>
                </h3>
                <button
                  onClick={() => setActiveSubTab('wallets')}
                  className="text-xs text-orange-600 font-bold hover:underline"
                >
                  View All &rarr;
                </button>
              </div>

              {wallets.length === 0 ? (
                <div className="p-6 text-center text-xs text-stone-400 bg-stone-50 rounded-2xl">
                  No registered customer wallets yet.
                </div>
              ) : (
                <div className="divide-y divide-stone-100 text-xs">
                  {wallets.slice(0, 5).map((w) => (
                    <div key={w.id} className="py-2.5 flex items-center justify-between">
                      <div>
                        <div className="font-bold text-stone-900 flex items-center gap-1.5 text-[11px]">
                          <span>{w.customerName || 'Loyal Diner'}</span>
                          <span className="font-mono text-stone-500 text-[10px]">
                            +91 {w.customerPhone}
                          </span>
                        </div>
                        <div className="text-[10px] text-stone-400">
                          Lifetime Saved: {formatPaise(w.lifetimeSavingsPaise)}
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="font-mono font-black text-xs text-amber-600 block">
                          {w.availableCoins} coins
                        </span>
                        <span className="text-[10px] text-emerald-600 font-semibold font-mono">
                          {formatPaise(w.availableCoins * (config.coinValuePaise || 100))}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: OWNER REWARD CONFIGURATION */}
      {activeSubTab === 'config' && (
        <form onSubmit={handleSaveConfig} className="bg-white p-6 sm:p-8 rounded-3xl border border-stone-200 shadow-xs space-y-6 max-w-3xl">
          <div>
            <h2 className="text-lg font-black text-stone-900 tracking-tight">
              Configurable Reward Parameters
            </h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Customize earn percentages, coin valuation, and maximum redemption thresholds for your restaurant.
            </p>
          </div>

          {/* Program Toggle */}
          <div className="p-4 rounded-2xl border border-stone-200 bg-stone-50 flex items-center justify-between">
            <div>
              <span className="font-bold text-stone-900 text-xs block">
                Enable Dine-in Rewards Program
              </span>
              <span className="text-[11px] text-stone-500">
                Allow customers to earn and redeem coins across all table QR orders.
              </span>
            </div>
            <label className="relative inline-flex items-center cursor-pointer">
              <input
                type="checkbox"
                checked={isEnabled}
                onChange={(e) => setIsEnabled(e.target.checked)}
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-stone-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-stone-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-orange-600"></div>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            {/* Reward Rate % */}
            <div>
              <label className="block font-bold text-stone-700 mb-1">
                Reward Earn Rate (%)
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={rewardRatePercent}
                  onChange={(e) => setRewardRatePercent(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono font-bold"
                />
                <span className="absolute right-3 top-2 text-stone-400 font-bold">%</span>
              </div>
              <span className="text-[10px] text-stone-500 mt-0.5 block">
                e.g. 5% means a ₹500 order earns 25 reward coins.
              </span>
            </div>

            {/* Coin Value in Rupees */}
            <div>
              <label className="block font-bold text-stone-700 mb-1">
                Coin Value (₹ per 1 Coin)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-stone-400 font-bold">₹</span>
                <input
                  type="number"
                  step="0.10"
                  min="0.10"
                  max="10.00"
                  value={coinValueRupees}
                  onChange={(e) => setCoinValueRupees(e.target.value)}
                  className="w-full pl-7 pr-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono font-bold"
                />
              </div>
              <span className="text-[10px] text-stone-500 mt-0.5 block">
                Default: ₹1.00 (100 paise) per coin.
              </span>
            </div>

            {/* Minimum Bill to Earn Coins */}
            <div>
              <label className="block font-bold text-stone-700 mb-1">
                Minimum Bill Amount to Earn Coins (₹)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2 text-stone-400 font-bold">₹</span>
                <input
                  type="number"
                  min="0"
                  value={minBillRupees}
                  onChange={(e) => setMinBillRupees(e.target.value)}
                  className="w-full pl-7 pr-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono font-bold"
                />
              </div>
              <span className="text-[10px] text-stone-500 mt-0.5 block">
                Orders below this subtotal do not earn loyalty coins.
              </span>
            </div>

            {/* Maximum Coins Earnable Per Single Order */}
            <div>
              <label className="block font-bold text-stone-700 mb-1">
                Max Coins Earnable Per Single Order
              </label>
              <input
                type="number"
                min="10"
                max="5000"
                value={maxCoinsPerOrder}
                onChange={(e) => setMaxCoinsPerOrder(e.target.value)}
                className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono font-bold"
              />
              <span className="text-[10px] text-stone-500 mt-0.5 block">
                Caps maximum coins awarded on banquet or very large bills.
              </span>
            </div>

            {/* Maximum Bill % Payable with Coins */}
            <div>
              <label className="block font-bold text-stone-700 mb-1">
                Max Redemption Cap (% of Bill Subtotal)
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="5"
                  max="100"
                  value={maxRedeemPercent}
                  onChange={(e) => setMaxRedeemPercent(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono font-bold"
                />
                <span className="absolute right-3 top-2 text-stone-400 font-bold">%</span>
              </div>
              <span className="text-[10px] text-stone-500 mt-0.5 block">
                e.g. 30% ensures the customer still settles 70% in cash/UPI.
              </span>
            </div>

            {/* Minimum Coins Needed to Redeem */}
            <div>
              <label className="block font-bold text-stone-700 mb-1">
                Minimum Coin Balance to Unlock Redemption
              </label>
              <input
                type="number"
                min="1"
                max="500"
                value={minCoinsToRedeem}
                onChange={(e) => setMinCoinsToRedeem(e.target.value)}
                className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono font-bold"
              />
              <span className="text-[10px] text-stone-500 mt-0.5 block">
                Prevents trivial micro-redemptions (e.g. at least 10 coins).
              </span>
            </div>

            {/* Coin Expiry Days */}
            <div className="sm:col-span-2">
              <label className="block font-bold text-stone-700 mb-1">
                Coin Expiry Window (Days)
              </label>
              <div className="relative max-w-xs">
                <input
                  type="number"
                  min="0"
                  max="365"
                  value={coinExpiryDays}
                  onChange={(e) => setCoinExpiryDays(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono font-bold"
                />
                <span className="absolute right-3 top-2 text-stone-400 font-bold">days</span>
              </div>
              <span className="text-[10px] text-stone-500 mt-0.5 block">
                Set to 0 if loyalty coins should never expire.
              </span>
            </div>
          </div>

          <div className="pt-4 border-t border-stone-200 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="bg-orange-600 hover:bg-orange-700 active:scale-95 text-white font-bold text-xs px-6 py-2.5 rounded-xl shadow-xs transition flex items-center gap-2"
            >
              {saving ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Save Reward Rules</span>
            </button>
          </div>
        </form>
      )}

      {/* SUBTAB 3: AUDITABLE TRANSACTION LEDGER */}
      {activeSubTab === 'ledger' && (
        <div className="bg-white rounded-3xl border border-stone-200 shadow-xs overflow-hidden space-y-4 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-stone-900 tracking-tight">
                Auditable Transaction Ledger
              </h2>
              <p className="text-xs text-stone-500">
                Immutable record of every coin issuance, redemption, and refund adjustment.
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchPhone}
                onChange={(e) => setSearchPhone(e.target.value)}
                placeholder="Filter by phone..."
                className="w-full pl-9 pr-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 border-y border-stone-100 text-stone-500 font-bold">
                <tr>
                  <th className="p-3">Time (IST)</th>
                  <th className="p-3">Customer Phone</th>
                  <th className="p-3">Type</th>
                  <th className="p-3">Order Ref</th>
                  <th className="p-3">Coins</th>
                  <th className="p-3">INR Value</th>
                  <th className="p-3">Balance After</th>
                  <th className="p-3">Verified By</th>
                  <th className="p-3">Audit Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredTxs.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="p-6 text-center text-stone-400 text-xs">
                      No ledger transactions match your search.
                    </td>
                  </tr>
                ) : (
                  filteredTxs.map((tx) => {
                    const isCredit = tx.coins > 0;
                    return (
                      <tr key={tx.id} className="hover:bg-stone-50/50">
                        <td className="p-3 text-stone-500 whitespace-nowrap">
                          {formatISTDateTime(tx.createdAt)}
                        </td>
                        <td className="p-3 font-mono font-bold text-stone-900">
                          +91 {tx.customerPhone}
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                              tx.type === 'EARN'
                                ? 'bg-emerald-100 text-emerald-900'
                                : tx.type === 'REDEEM'
                                ? 'bg-orange-100 text-orange-900'
                                : 'bg-purple-100 text-purple-900'
                            }`}
                          >
                            {tx.type}
                          </span>
                        </td>
                        <td className="p-3 font-mono text-stone-600">
                          {tx.orderId || '—'}
                        </td>
                        <td className="p-3 font-mono font-bold">
                          <span className={isCredit ? 'text-emerald-600' : 'text-stone-900'}>
                            {isCredit ? `+${tx.coins}` : tx.coins}
                          </span>
                        </td>
                        <td className="p-3 font-mono text-stone-700">
                          {formatPaise(tx.equivalentPaise)}
                        </td>
                        <td className="p-3 font-mono font-bold text-stone-900">
                          {tx.balanceAfter}
                        </td>
                        <td className="p-3">
                          <span className="text-[10px] bg-stone-100 text-stone-600 px-1.5 py-0.5 rounded font-mono">
                            {tx.verifiedBy || 'system'}
                          </span>
                        </td>
                        <td className="p-3 text-stone-500 text-[11px] max-w-xs truncate">
                          {tx.note}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 4: CUSTOMER WALLETS DIRECTORY */}
      {activeSubTab === 'wallets' && (
        <div className="bg-white rounded-3xl border border-stone-200 shadow-xs overflow-hidden space-y-4 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-stone-900 tracking-tight">
                Customer Wallet Directory
              </h2>
              <p className="text-xs text-stone-500">
                All registered customer balances, lifetime earnings, and redeemed savings.
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-stone-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={searchPhone}
                onChange={(e) => setSearchPhone(e.target.value)}
                placeholder="Filter by phone..."
                className="w-full pl-9 pr-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-stone-50 border-y border-stone-100 text-stone-500 font-bold">
                <tr>
                  <th className="p-3">Customer Phone</th>
                  <th className="p-3">Name</th>
                  <th className="p-3">Available Coins</th>
                  <th className="p-3">Rupee Worth</th>
                  <th className="p-3">Lifetime Earned</th>
                  <th className="p-3">Lifetime Redeemed</th>
                  <th className="p-3">Total Saved (₹)</th>
                  <th className="p-3">Last Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {filteredWallets.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-stone-400 text-xs">
                      No customer wallets found.
                    </td>
                  </tr>
                ) : (
                  filteredWallets.map((w) => (
                    <tr key={w.id} className="hover:bg-stone-50/50">
                      <td className="p-3 font-mono font-bold text-stone-900">
                        +91 {w.customerPhone}
                      </td>
                      <td className="p-3 font-semibold text-stone-800">
                        {w.customerName || 'Loyal Guest'}
                      </td>
                      <td className="p-3 font-mono font-black text-amber-600 text-sm">
                        {w.availableCoins}
                      </td>
                      <td className="p-3 font-mono font-bold text-emerald-600">
                        {formatPaise(w.availableCoins * (config.coinValuePaise || 100))}
                      </td>
                      <td className="p-3 font-mono text-stone-600">
                        {w.lifetimeCoinsEarned}
                      </td>
                      <td className="p-3 font-mono text-stone-600">
                        {w.lifetimeCoinsRedeemed}
                      </td>
                      <td className="p-3 font-mono font-bold text-stone-900">
                        {formatPaise(w.lifetimeSavingsPaise)}
                      </td>
                      <td className="p-3 text-stone-400 text-[11px]">
                        {formatISTDateTime(w.lastActiveAt)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
