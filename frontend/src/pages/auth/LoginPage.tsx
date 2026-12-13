import React, { useState } from 'react';
import { useRouter } from '../../lib/router';
import { useAuth } from '../../context/AuthContext';
import {
  QrCode,
  Lock,
  Mail,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Building2,
  ArrowRight,
} from 'lucide-react';

export const LoginPage: React.FC = () => {
  const { navigate } = useRouter();
  const { signInWithGoogle, signInWithEmail, sendPasswordReset, needsOnboarding, loading: authLoading } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [resetNotice, setResetNotice] = useState('');
  const [resetSending, setResetSending] = useState(false);

  React.useEffect(() => {
    if (!authLoading && needsOnboarding) {
      navigate('/signup');
    }
  }, [needsOnboarding, authLoading, navigate]);

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setResetNotice('');
    if (!email || !password) {
      setErrorMessage('Please enter both email and password.');
      return;
    }

    setLoading(true);
    try {
      await signInWithEmail(email, password);
      if (!needsOnboarding) {
        navigate('/app');
      }
    } catch (err: any) {
      console.error(err);
      if (err.code === 'auth/invalid-credential' || err.code === 'auth/user-not-found') {
        setErrorMessage('Invalid email or password. Please verify your credentials or register a new business.');
      } else if (err.code === 'auth/too-many-requests' || err.status === 429) {
        setErrorMessage('Too many login attempts. Please wait briefly before trying again.');
      } else {
        setErrorMessage(err.message || 'Authentication failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setErrorMessage('');
    setResetNotice('');
    setLoading(true);
    try {
      await signInWithGoogle();
      if (!needsOnboarding) {
        navigate('/app');
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        console.warn('Google sign-in failed:', err);
      }
      setErrorMessage(err?.message || 'Google sign-in was cancelled or encountered an error.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordReset = async () => {
    setErrorMessage('');
    setResetNotice('');
    if (!email.trim()) {
      setErrorMessage('Enter your registered owner email address above to receive a password reset link.');
      return;
    }
    setResetSending(true);
    try {
      await sendPasswordReset(email);
      setResetNotice(`Password reset instructions sent to ${email.trim()}. Please check your inbox.`);
    } catch (err: any) {
      if (err?.code === 'auth/user-not-found') {
        setErrorMessage('No account was found for that email address.');
      } else {
        setErrorMessage(err?.message || 'Could not send password reset email.');
      }
    } finally {
      setResetSending(false);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 bg-stone-50">
      <div className="max-w-md w-full space-y-8 bg-white p-8 sm:p-10 rounded-3xl border border-stone-200 shadow-sm">
        {/* Header */}
        <div className="text-center">
          <div className="w-12 h-12 rounded-2xl bg-orange-600 text-white flex items-center justify-center mx-auto shadow-sm">
            <QrCode className="w-6 h-6" />
          </div>
          <h2 className="mt-4 text-2xl font-extrabold text-stone-900 tracking-tight">
            Restaurant &amp; Local Enterprise Portal
          </h2>
          <p className="mt-1.5 text-xs text-stone-500">
            Sign in to manage your local business outlet, QR menu, live orders, and reports.
          </p>
        </div>

        {/* New Enterprise Onboarding Callout */}
        <div className="bg-orange-50/70 border border-orange-200 rounded-2xl p-4 text-xs text-stone-800 space-y-2">
          <div className="flex items-center gap-2 font-bold text-stone-900">
            <Building2 className="w-4 h-4 text-orange-600" />
            <span>Setting up a New Local Business?</span>
          </div>
          <p className="text-[11px] text-stone-600 leading-relaxed">
            Onboard your hired enterprise or local outlet in one step with QR menus, GST billing, and live KDS.
          </p>
          <button
            type="button"
            onClick={() => navigate('/signup')}
            className="w-full bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs py-2.5 px-3 rounded-xl shadow-sm transition flex items-center justify-center gap-1.5"
          >
            <span>Register / Update Local Business</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {errorMessage && (
          <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {resetNotice && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{resetNotice}</span>
          </div>
        )}

        {/* Google Sign In */}
        <div>
          <button
            type="button"
            disabled={loading}
            onClick={handleGoogleLogin}
            className="w-full flex items-center justify-center gap-3 py-2.5 px-4 border border-stone-300 rounded-xl text-xs font-semibold text-stone-700 hover:bg-stone-50 transition shadow-sm"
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
            <span>Sign in with Google</span>
          </button>
        </div>

        <div className="relative flex items-center justify-center">
          <div className="border-t border-stone-200 w-full" />
          <span className="bg-white px-3 text-[11px] text-stone-400 uppercase tracking-wider">
            Or with email
          </span>
          <div className="border-t border-stone-200 w-full" />
        </div>

        {/* Email form */}
        <form onSubmit={handleEmailLogin} className="space-y-4 text-xs">
          <div>
            <label className="block font-medium text-stone-700 mb-1">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@restaurant.in"
                className="w-full pl-9 pr-3.5 py-2.5 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block font-medium text-stone-700">Password</label>
              <button
                type="button"
                disabled={resetSending}
                onClick={handlePasswordReset}
                className="text-[11px] font-semibold text-orange-600 hover:underline disabled:opacity-50"
              >
                {resetSending ? 'Sending...' : 'Forgot password?'}
              </button>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-9 pr-3.5 py-2.5 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white font-semibold text-xs py-3 rounded-xl transition shadow-sm flex items-center justify-center gap-2"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>Sign In</span>}
            </button>
          </div>
        </form>

        <div className="text-center text-xs text-stone-500">
          Need a new restaurant account?{' '}
          <button
            onClick={() => navigate('/signup')}
            className="text-orange-600 hover:underline font-semibold"
          >
            Register your restaurant
          </button>
        </div>

        {/* Separate Role Portal Links */}
        <div className="pt-4 border-t border-stone-100 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[11px] text-stone-500">
          <button
            type="button"
            onClick={() => navigate('/waiter-login')}
            className="hover:text-stone-900 font-medium transition"
          >
            Separate Waiter Login &rarr;
          </button>
          <span aria-hidden="true">&middot;</span>
          <button
            type="button"
            onClick={() => navigate('/kitchen')}
            className="hover:text-stone-900 font-medium transition"
          >
            Kitchen KDS &rarr;
          </button>
          <span aria-hidden="true">&middot;</span>
          <button
            type="button"
            onClick={() => navigate('/super-admin')}
            className="hover:text-stone-900 font-medium transition"
          >
            VSW Super 360 &rarr;
          </button>
        </div>
      </div>
    </div>
  );
};
