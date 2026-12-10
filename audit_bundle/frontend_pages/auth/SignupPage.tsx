import React, { useEffect, useState } from 'react';
import { useRouter } from '../../lib/router';
import { useAuth } from '../../context/AuthContext';
import { isValidIndianPhone, isValidIndianPinCode } from '../../lib/currency';
import { completeRestaurantRegistration, fetchOwnedRestaurants } from '../../lib/registration';
import { PROPOSED_PRICING_PLANS } from '../../lib/pricingPlans';
import {
  QrCode,
  AlertCircle,
  Loader2,
  CheckCircle2,
  Building2,
  UserCheck,
  Receipt,
  Sparkles,
  Store,
} from 'lucide-react';

export const SignupPage: React.FC = () => {
  const { navigate } = useRouter();
  const {
    user,
    signUpWithEmail,
    signInWithGoogle,
    registerTenantMembership,
    setActiveRestaurantId,
  } = useAuth();

  // Owner credentials
  const [ownerName, setOwnerName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');
  const [password, setPassword] = useState('');

  // Restaurant profile
  const [restaurantName, setRestaurantName] = useState('');
  const [tagline, setTagline] = useState('');
  const [outletType, setOutletType] = useState<'local_enterprise' | 'dine_in' | 'qsr' | 'cafe' | 'cloud_kitchen' | 'bakery'>('local_enterprise');
  const [cuisineType, setCuisineType] = useState('Local Business / Multi-Cuisine');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('Karnataka');
  const [pinCode, setPinCode] = useState('');

  // Billing, Tax & Operations
  const [gstPercentage, setGstPercentage] = useState('5');
  const [gstin, setGstin] = useState('');
  const [fssaiLicense, setFssaiLicense] = useState('');
  const [phonePeUpiVpa, setPhonePeUpiVpa] = useState('');
  const [paymentPolicy, setPaymentPolicy] = useState<'hybrid' | 'prepaid' | 'postpaid'>('hybrid');
  const [tableCount, setTableCount] = useState('6');
  const [selectedPlanId, setSelectedPlanId] = useState<'starter' | 'growth' | 'pro'>('pro');
  const [seedStarterMenu, setSeedStarterMenu] = useState(true);

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [googleModeNotice, setGoogleModeNotice] = useState('');

  const isExistingFirebaseUser = Boolean(user);

  useEffect(() => {
    if (user) {
      if (user.email && !email) setEmail(user.email);
      if (user.displayName && !ownerName) setOwnerName(user.displayName);
    }
  }, [user]);

  const handleGoogleSignup = async () => {
    setErrorMessage('');
    setGoogleModeNotice('');
    setLoading(true);
    try {
      const fbUser = await signInWithGoogle();
      // Check if user already registered a restaurant previously
      const owned = await fetchOwnedRestaurants(fbUser.uid);
      if (owned.length > 0 && !restaurantName.trim()) {
        setActiveRestaurantId(owned[0].id);
        navigate('/app');
        return;
      }
      if (fbUser.email) setEmail(fbUser.email);
      if (fbUser.displayName) setOwnerName(fbUser.displayName);
      setGoogleModeNotice(
        `Signed in as ${fbUser.email}. Complete your restaurant outlet details below to launch your dashboard.`
      );
    } catch (err: any) {
      const code = err?.code || '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        console.warn('Google Signup notice:', err);
      }
      setErrorMessage(err?.message || 'Google signup was cancelled or failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!ownerName.trim()) {
      setErrorMessage('Please enter the owner or manager full name.');
      return;
    }
    if (!email.trim()) {
      setErrorMessage('Please enter an owner email address.');
      return;
    }
    if (!isExistingFirebaseUser && password.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }
    if (!restaurantName.trim()) {
      setErrorMessage('Please enter your restaurant brand name.');
      return;
    }
    if (!isValidIndianPhone(phone)) {
      setErrorMessage('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (!address.trim()) {
      setErrorMessage('Please enter your restaurant street address.');
      return;
    }
    if (!city.trim()) {
      setErrorMessage('Please enter your city.');
      return;
    }
    if (!isValidIndianPinCode(pinCode)) {
      setErrorMessage('Please enter a valid 6-digit Indian PIN code (e.g. 560001).');
      return;
    }

    setLoading(true);

    try {
      // 1. Authenticate (create Firebase Auth user unless already signed in via Google / existing session)
      const activeUser = user || (await signUpWithEmail(email.trim(), password, ownerName.trim()));

      // 2. Provision restaurant across Cloud Firestore, localStorage cache & Python FastAPI backend
      const result = await completeRestaurantRegistration(activeUser, {
        restaurantName: restaurantName.trim(),
        tagline: tagline.trim() || undefined,
        ownerName: ownerName.trim(),
        ownerEmail: email.trim(),
        phone: phone.trim(),
        address: address.trim(),
        city: city.trim(),
        state,
        pinCode: pinCode.trim(),
        gstPercentage: parseFloat(gstPercentage) || 5,
        gstin: gstin.trim() || undefined,
        fssaiLicense: fssaiLicense.trim() || undefined,
        cuisineType: cuisineType.trim(),
        outletType,
        phonePeUpiVpa: phonePeUpiVpa.trim() || undefined,
        paymentPolicy,
        planId: selectedPlanId,
        tableCount: parseInt(tableCount, 10) || 4,
        seedStarterMenu,
      });

      // 3. Switch active tenant immediately and navigate to dashboard
      registerTenantMembership(result.restaurant.id, result.restaurant.name);
      navigate('/app');
    } catch (err: any) {
      console.error('Restaurant registration error:', err);
      if (err.code === 'auth/email-already-in-use') {
        setErrorMessage(
          'This email is already registered. Please sign in first — once signed in, you can register another outlet.'
        );
      } else {
        setErrorMessage(err.message || 'Restaurant registration failed. Please review your details and try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center py-10 px-4 sm:px-6 lg:px-8 bg-stone-50">
      <div className="max-w-3xl w-full space-y-6 bg-white p-6 sm:p-10 rounded-3xl border border-stone-200 shadow-sm">
        <div className="text-center">
          <div className="w-12 h-12 rounded-2xl bg-orange-600 text-white flex items-center justify-center mx-auto shadow-sm">
            <QrCode className="w-6 h-6" />
          </div>
          <h2 className="mt-4 text-2xl sm:text-3xl font-extrabold text-stone-900 tracking-tight">
            Register Your Local Business / Restaurant
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-stone-500">
            Provision your hired enterprise outlet, QR table standees, KDS workspace, and Inventory 360 in one step.
          </p>
        </div>

        {errorMessage && (
          <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {googleModeNotice && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{googleModeNotice}</span>
          </div>
        )}

        {/* 1-Click Google Sign Up (when not already signed in) */}
        {!isExistingFirebaseUser ? (
          <>
            <div>
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignup}
                className="w-full flex items-center justify-center gap-3 py-3 px-4 border border-stone-300 rounded-xl text-xs font-semibold text-stone-700 hover:bg-stone-50 transition shadow-sm bg-white"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <span>Continue with Google Account</span>
              </button>
            </div>

            <div className="relative flex items-center justify-center">
              <div className="border-t border-stone-200 w-full" />
              <span className="bg-white px-3 text-[11px] text-stone-400 uppercase tracking-wider whitespace-nowrap">
                Or fill restaurant registration form
              </span>
              <div className="border-t border-stone-200 w-full" />
            </div>
          </>
        ) : (
          <div className="p-3.5 rounded-2xl bg-orange-50 border border-orange-200 text-xs text-orange-950 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <UserCheck className="w-4 h-4 text-orange-600 shrink-0" />
              <div>
                <span className="font-bold">Authenticated as {user?.email}</span>
                <p className="text-[11px] text-orange-800">
                  Registering a new restaurant outlet under your verified owner account.
                </p>
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handleSignup} className="space-y-6 text-xs">
          {/* Section 1: Owner Account Details */}
          <div className="p-5 rounded-2xl bg-stone-50/70 border border-stone-200 space-y-4">
            <div className="flex items-center gap-2 font-bold text-stone-900 text-sm">
              <UserCheck className="w-4 h-4 text-orange-600" />
              <span>1. Owner &amp; Account Credentials</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-stone-700 mb-1">
                  Owner / Manager Full Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="e.g. Rajesh Shetty"
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-stone-700 mb-1">
                  Mobile Number <span className="text-red-500">*</span>
                </label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile (e.g. 9845012345)"
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-stone-700 mb-1">
                  Owner Email <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  disabled={isExistingFirebaseUser && Boolean(user?.email)}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@restaurant.in"
                  className="w-full px-3.5 py-2.5 bg-white disabled:bg-stone-100 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              {!isExistingFirebaseUser && (
                <div>
                  <label className="block font-medium text-stone-700 mb-1">
                    Account Password <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Section 2: Restaurant Outlet Details */}
          <div className="p-5 rounded-2xl bg-stone-50/70 border border-stone-200 space-y-4">
            <div className="flex items-center gap-2 font-bold text-stone-900 text-sm">
              <Building2 className="w-4 h-4 text-orange-600" />
              <span>2. Restaurant &amp; Location Profile</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-stone-700 mb-1">
                  Restaurant Brand Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={restaurantName}
                  onChange={(e) => setRestaurantName(e.target.value)}
                  placeholder="e.g. Malgudi Café &amp; Tiffins"
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-stone-700 mb-1">
                  Tagline (Shown on Customer QR Menu)
                </label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  placeholder="e.g. Authentic South Indian Filter Coffee &amp; Dosa"
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-medium text-stone-700 mb-1">Outlet Format</label>
                <select
                  value={outletType}
                  onChange={(e) => setOutletType(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                >
                  <option value="local_enterprise">Local Business / Enterprise Outlet</option>
                  <option value="dine_in">Dine-In / Family Restaurant</option>
                  <option value="qsr">QSR / Fast Casual Counter</option>
                  <option value="cafe">Café / Bistro / Tea Bar</option>
                  <option value="bakery">Bakery &amp; Sweet Shop</option>
                  <option value="cloud_kitchen">Cloud Kitchen</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-stone-700 mb-1">Primary Cuisine</label>
                <input
                  type="text"
                  value={cuisineType}
                  onChange={(e) => setCuisineType(e.target.value)}
                  placeholder="e.g. South Indian, North Indian, Chinese"
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-stone-700 mb-1">
                Street Address <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="e.g. #42, 100 Feet Road, Indiranagar"
                className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block font-medium text-stone-700 mb-1">
                  City <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Bengaluru"
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-stone-700 mb-1">State</label>
                <select
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                >
                  <option value="Karnataka">Karnataka</option>
                  <option value="Tamil Nadu">Tamil Nadu</option>
                  <option value="Maharashtra">Maharashtra</option>
                  <option value="Telangana">Telangana</option>
                  <option value="Andhra Pradesh">Andhra Pradesh</option>
                  <option value="Kerala">Kerala</option>
                  <option value="Delhi">Delhi NCR</option>
                  <option value="Gujarat">Gujarat</option>
                  <option value="Rajasthan">Rajasthan</option>
                  <option value="West Bengal">West Bengal</option>
                  <option value="Other">Other State</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-stone-700 mb-1">
                  PIN Code <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  placeholder="6 digits (e.g. 560038)"
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Tax, PhonePe & Initial Setup */}
          <div className="p-5 rounded-2xl bg-stone-50/70 border border-stone-200 space-y-4">
            <div className="flex items-center gap-2 font-bold text-stone-900 text-sm">
              <Receipt className="w-4 h-4 text-orange-600" />
              <span>3. Billing, GST, QR Tables &amp; Trial Plan</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block font-medium text-stone-700 mb-1">GST Rate (%)</label>
                <select
                  value={gstPercentage}
                  onChange={(e) => setGstPercentage(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                >
                  <option value="0">0% (Exempt / Composition)</option>
                  <option value="5">5% (Standard Restaurant GST)</option>
                  <option value="12">12% GST</option>
                  <option value="18">18% GST</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-stone-700 mb-1">Payment Mode</label>
                <select
                  value={paymentPolicy}
                  onChange={(e) => setPaymentPolicy(e.target.value as any)}
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                >
                  <option value="hybrid">Hybrid (Pay Now or Counter)</option>
                  <option value="prepaid">Prepaid (QSR Pay First)</option>
                  <option value="postpaid">Postpaid (Fine-Dine Pay Later)</option>
                </select>
              </div>

              <div>
                <label className="block font-medium text-stone-700 mb-1">Initial QR Tables</label>
                <input
                  type="number"
                  min={1}
                  max={25}
                  value={tableCount}
                  onChange={(e) => setTableCount(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block font-medium text-stone-700 mb-1">PhonePe UPI ID (Optional)</label>
                <input
                  type="text"
                  value={phonePeUpiVpa}
                  onChange={(e) => setPhonePeUpiVpa(e.target.value)}
                  placeholder="yourname@ybl"
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-stone-700 mb-1">GSTIN (Optional)</label>
                <input
                  type="text"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="29ABCDE1234F1Z5"
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono"
                />
              </div>

              <div>
                <label className="block font-medium text-stone-700 mb-1">FSSAI License (Optional)</label>
                <input
                  type="text"
                  value={fssaiLicense}
                  onChange={(e) => setFssaiLicense(e.target.value)}
                  placeholder="14-digit FSSAI No."
                  className="w-full px-3.5 py-2.5 bg-white border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none font-mono"
                />
              </div>
            </div>

            {/* Trial Tier Selector */}
            <div>
              <label className="block font-medium text-stone-700 mb-2">
                Select Initial Plan (14-Day Free Trial Activated Immediately)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {PROPOSED_PRICING_PLANS.map((plan) => {
                  const isSelected = selectedPlanId === plan.id;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => setSelectedPlanId(plan.id as 'starter' | 'growth' | 'pro')}
                      className={`p-3 rounded-xl border text-left transition ${
                        isSelected
                          ? 'bg-orange-50 border-orange-500 ring-2 ring-orange-500/30'
                          : 'bg-white border-stone-200 hover:border-stone-300'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-stone-900">{plan.name}</span>
                        {plan.id === 'pro' && (
                          <Sparkles className="w-3.5 h-3.5 text-orange-600" />
                        )}
                      </div>
                      <div className="text-[11px] font-extrabold text-orange-600 mt-0.5">
                        {plan.displayPrice}/mo after trial
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center gap-2 text-stone-700 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={seedStarterMenu}
                onChange={(e) => setSeedStarterMenu(e.target.checked)}
                className="rounded border-stone-300 text-orange-600 focus:ring-orange-500"
              />
              <span>Pre-create starter menu categories (Starters, Main Course, Breads &amp; Rice, Beverages)</span>
            </label>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white font-bold text-sm py-3.5 rounded-xl transition shadow-md flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Provisioning Restaurant, QR Tables &amp; Backend...</span>
                </>
              ) : (
                <>
                  <Store className="w-4 h-4" />
                  <span>Register Restaurant &amp; Launch Dashboard</span>
                </>
              )}
            </button>
          </div>
        </form>

        <div className="text-center text-xs text-stone-500">
          Already registered an outlet?{' '}
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="text-orange-600 hover:underline font-semibold"
          >
            Sign in to Owner Portal
          </button>
        </div>
      </div>
    </div>
  );
};
