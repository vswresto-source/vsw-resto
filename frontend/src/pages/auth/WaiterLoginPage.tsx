import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  BellRing,
  KeyRound,
  Loader2,
  ShieldCheck,
  Store,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from '../../lib/router';
import { DEMO_RESTAURANT, DEMO_RESTAURANT_ID, DEMO_WAITERS } from '../../lib/demoData';
import { fetchPublicRestaurant, waiterPinLoginBackend } from '../../lib/api';
import { Restaurant, Waiter } from '../../types';
import { getCachedLocalRestaurants, isRestaurantDeleted } from '../../lib/tenantManager';

const ALLOW_DEV_DEMO_AUTH = Boolean(
  import.meta.env?.DEV && import.meta.env?.VITE_ALLOW_DEMO_AUTH === 'true'
);

export const WaiterLoginPage: React.FC = () => {
  const { navigate, search } = useRouter();
  const { waiterSession, signInAsWaiter, signInWithGoogle, signOutWaiter } = useAuth();

  // Discover known local businesses/restaurants from localStorage
  const availableRestaurants = useMemo<Restaurant[]>(() => {
    const realList = getCachedLocalRestaurants(false);
    if (realList.length > 0) return realList;
    if (ALLOW_DEV_DEMO_AUTH && !isRestaurantDeleted(DEMO_RESTAURANT_ID)) {
      return [DEMO_RESTAURANT];
    }
    return [];
  }, []);

  const urlParams = useMemo(() => new URLSearchParams(search), [search]);
  const initialRestaurantId =
    urlParams.get('restaurantId') ||
    availableRestaurants[0]?.id ||
    (ALLOW_DEV_DEMO_AUTH && !isRestaurantDeleted(DEMO_RESTAURANT_ID) ? DEMO_RESTAURANT_ID : '');

  const [restaurantId, setRestaurantId] = useState(initialRestaurantId);
  const [resolvedOutletName, setResolvedOutletName] = useState<string>('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  // Quick-pick demo cards strictly gated to DEV demo mode + demo outlet
  const demoQuickWaiters = useMemo<Waiter[]>(() => {
    if (!ALLOW_DEV_DEMO_AUTH || restaurantId !== DEMO_RESTAURANT_ID) return [];
    if (isRestaurantDeleted(DEMO_RESTAURANT_ID)) return [];
    return DEMO_WAITERS;
  }, [restaurantId]);

  useEffect(() => {
    const paramRestId = urlParams.get('restaurantId');
    if (paramRestId) {
      setRestaurantId(paramRestId);
    }
  }, [urlParams]);

  useEffect(() => {
    if (!restaurantId) {
      setResolvedOutletName('');
      return;
    }
    let active = true;
    fetchPublicRestaurant(restaurantId)
      .then((info) => {
        if (active && info?.name) {
          setResolvedOutletName(info.city ? `${info.name} (${info.city})` : info.name);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [restaurantId]);

  const submitWaiterCredentials = async (code: string, pin: string) => {
    setErrorMessage('');
    const cleanRestId = restaurantId.trim();
    const cleanCode = code.trim().toUpperCase();
    const cleanPin = pin.trim();

    if (!cleanRestId) {
      setErrorMessage('Please enter or select your Restaurant Outlet ID.');
      return;
    }
    if (!cleanCode) {
      setErrorMessage('Please enter your Waiter Employee Code (e.g. EMP-101).');
      return;
    }
    if (!cleanPin) {
      setErrorMessage('Please enter your staff PIN.');
      return;
    }

    setLoading(true);
    try {
      const result = await waiterPinLoginBackend({
        restaurant_id: cleanRestId,
        employee_code: cleanCode,
        pin_code: cleanPin,
      });

      signInAsWaiter({
        waiterId: result.waiter.id,
        restaurantId: cleanRestId,
        name: result.waiter.name,
        employeeCode: result.waiter.employeeCode || cleanCode,
        assignedSections: result.waiter.assignedSections || [],
        branchId: result.waiter.branchId || null,
        token: result.access_token,
        sessionId: result.session_id,
        signedInAt: new Date().toISOString(),
      });

      navigate(
        `/waiter?restaurantId=${encodeURIComponent(cleanRestId)}&waiterId=${encodeURIComponent(result.waiter.id)}`
      );
    } catch (err: any) {
      setErrorMessage(
        err?.message || 'Invalid employee code or staff PIN for this outlet.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handlePinLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitWaiterCredentials(employeeCode, pinCode);
  };

  const handleGoogleWaiterLogin = async () => {
    setErrorMessage('');
    setLoading(true);
    try {
      const fbUser = await signInWithGoogle();
      signInAsWaiter({
        waiterId: fbUser.uid,
        restaurantId,
        name: fbUser.displayName || fbUser.email?.split('@')[0] || 'Floor Waiter',
        employeeCode: 'STAFF',
        assignedSections: ['All Sections'],
        signedInAt: new Date().toISOString(),
      });
      navigate(`/waiter?restaurantId=${encodeURIComponent(restaurantId)}`);
    } catch (err: any) {
      setErrorMessage(err?.message || 'Google waiter sign-in cancelled.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-50 text-stone-900 flex flex-col justify-center py-10 px-4 sm:px-6">
      <div className="max-w-md w-full mx-auto bg-white rounded-3xl border border-stone-200 p-7 sm:p-9 space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-stone-900 text-white flex items-center justify-center mx-auto">
            <BellRing className="w-6 h-6 text-emerald-400" />
          </div>
          <h1 className="text-2xl font-bold text-stone-900 tracking-tight">
            Floor Waiter Sign In
          </h1>
          <p className="text-xs text-stone-500">
            Role-restricted staff portal for kitchen order-ready alerts and table delivery.
          </p>
        </div>

        {/* Already signed in as Waiter banner */}
        {waiterSession && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-emerald-900">
                Active Shift: {waiterSession.name} ({waiterSession.employeeCode})
              </span>
              <span className="text-emerald-700 font-medium">Waiter Role</span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  navigate(
                    `/waiter?restaurantId=${encodeURIComponent(waiterSession.restaurantId)}&waiterId=${encodeURIComponent(waiterSession.waiterId)}`
                  )
                }
                className="flex-1 min-h-[42px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5"
              >
                <span>Resume Order Ready Alerts</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={signOutWaiter}
                className="min-h-[42px] px-3 rounded-xl border border-emerald-300 bg-white text-emerald-900 text-xs font-semibold hover:bg-emerald-100 transition"
              >
                Switch
              </button>
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Quick Demo Staff Cards — strictly gated to DEV + VITE_ALLOW_DEMO_AUTH */}
        {demoQuickWaiters.length > 0 && (
          <div className="bg-stone-50 rounded-2xl border border-stone-200 p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-stone-800">Dev Demo Quick Shift</span>
              <span className="text-stone-500 font-mono">PIN: 1234</span>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {demoQuickWaiters.slice(0, 3).map((w) => (
                <button
                  key={w.id}
                  type="button"
                  disabled={loading}
                  onClick={() => submitWaiterCredentials(w.employeeCode, '1234')}
                  className="min-h-[44px] w-full px-3 py-2 rounded-xl bg-white border border-stone-200 hover:border-orange-500 text-left transition flex items-center justify-between disabled:opacity-50"
                >
                  <div>
                    <div className="text-xs font-semibold text-stone-900">{w.name}</div>
                    <div className="text-[11px] text-stone-500">
                      {w.employeeCode} · {(w.assignedSections || ['Main Hall']).join(', ')}
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-stone-400" />
                </button>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handlePinLogin} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-stone-700 mb-1">
              Restaurant Outlet
            </label>
            {availableRestaurants.length > 0 || !restaurantId ? (
              <div className="relative">
                <Store className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                {availableRestaurants.length > 0 ? (
                  <select
                    value={restaurantId}
                    onChange={(e) => setRestaurantId(e.target.value)}
                    className="w-full min-h-[44px] pl-9 pr-3 border border-stone-300 rounded-xl bg-white focus:ring-2 focus:ring-orange-500 focus:outline-none font-medium"
                  >
                    {availableRestaurants.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} {r.city ? `(${r.city})` : ''}
                      </option>
                    ))}
                    {restaurantId &&
                      !availableRestaurants.some((r) => r.id === restaurantId) && (
                        <option value={restaurantId}>
                          {resolvedOutletName || restaurantId}
                        </option>
                      )}
                  </select>
                ) : (
                  <input
                    type="text"
                    required
                    value={restaurantId}
                    onChange={(e) => setRestaurantId(e.target.value)}
                    placeholder="Enter Restaurant Outlet ID (from Owner Panel)"
                    className="w-full min-h-[44px] pl-9 pr-3 border border-stone-300 rounded-xl bg-white focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono"
                  />
                )}
              </div>
            ) : (
              <div className="relative">
                <Store className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                <input
                  type="text"
                  required
                  value={restaurantId}
                  onChange={(e) => setRestaurantId(e.target.value)}
                  placeholder="Outlet ID"
                  className="w-full min-h-[44px] pl-9 pr-3 border border-stone-300 rounded-xl bg-white focus:ring-2 focus:ring-orange-500 focus:outline-none font-medium"
                />
                {resolvedOutletName && (
                  <span className="block text-[11px] text-emerald-700 mt-1 font-medium">
                    Outlet: {resolvedOutletName}
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block font-medium text-stone-700 mb-1">
                Employee Code
              </label>
              <div className="relative">
                <UserCheck className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                <input
                  type="text"
                  required
                  value={employeeCode}
                  onChange={(e) => setEmployeeCode(e.target.value.toUpperCase())}
                  placeholder="EMP-101"
                  className="w-full min-h-[44px] pl-9 pr-3 border border-stone-300 rounded-xl font-mono uppercase focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-stone-700 mb-1">
                Staff PIN
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={12}
                  required
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  placeholder="••••"
                  className="w-full min-h-[44px] pl-9 pr-3 border border-stone-300 rounded-xl font-mono focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white font-semibold text-xs rounded-xl transition flex items-center justify-center gap-2"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                <span>Sign In to Waiter Alerts</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <div className="relative flex items-center justify-center">
          <div className="border-t border-stone-200 w-full" />
          <span className="bg-white px-3 text-[11px] text-stone-400 uppercase tracking-wider">
            Or Google Staff ID
          </span>
          <div className="border-t border-stone-200 w-full" />
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleGoogleWaiterLogin}
          className="w-full min-h-[44px] border border-stone-300 rounded-xl text-xs font-semibold text-stone-700 hover:bg-stone-50 transition flex items-center justify-center gap-2"
        >
          <span>Continue with Google (Waiter Role)</span>
        </button>

        <div className="pt-2 border-t border-stone-100 flex items-center justify-center gap-1.5 text-[11px] text-stone-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
          <span>RBAC Isolated · Only Waiter Order-Ready &amp; Table Pickup Access</span>
        </div>
      </div>
    </div>
  );
};
