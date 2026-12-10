import React, { useState } from 'react';
import { collection, addDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import { isValidIndianPhone, formatIndianPhone } from '../../lib/currency';
import {
  Building2,
  Phone,
  Mail,
  MapPin,
  Clock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowRight,
} from 'lucide-react';

export const ContactPage: React.FC = () => {
  const [restaurantName, setRestaurantName] = useState('');
  const [contactName, setContactName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [outletsCount, setOutletsCount] = useState('1');
  const [currentMethod, setCurrentMethod] = useState('Paper KOT / Captain pad');
  const [operationalProblem, setOperationalProblem] = useState('');
  const [preferredDemoTime, setPreferredDemoTime] = useState('Afternoon (3 PM - 5 PM)');
  const [consentGiven, setConsentGiven] = useState(false);

  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!restaurantName.trim()) {
      setErrorMessage('Please enter your restaurant or café name.');
      return;
    }
    if (!contactName.trim()) {
      setErrorMessage("Please enter the contact person's name.");
      return;
    }
    if (!isValidIndianPhone(phone)) {
      setErrorMessage('Please enter a valid 10-digit Indian phone number (e.g. 9845012345).');
      return;
    }
    if (!city.trim()) {
      setErrorMessage('Please enter your city/town.');
      return;
    }
    if (!consentGiven) {
      setErrorMessage('Please check the consent box to authorize our team to contact you.');
      return;
    }

    setLoading(true);

    try {
      const payload = {
        restaurantName: restaurantName.trim(),
        contactName: contactName.trim(),
        phone: phone.trim(),
        city: city.trim(),
        outletsCount,
        currentMethod,
        operationalProblem: operationalProblem.trim() || 'General inquiry for digital QR ordering',
        preferredDemoTime,
        consentGiven: true,
        status: 'new',
        createdAt: new Date().toISOString(),
      };

      await addDoc(collection(db, 'demoEnquiries'), payload);
      setSubmitted(true);
    } catch (err) {
      console.error('Error submitting enquiry:', err);
      try {
        handleFirestoreError(err, OperationType.CREATE, 'demoEnquiries');
      } catch (e: any) {
        setErrorMessage(
          'Failed to record enquiry to cloud database. Please verify internet connectivity.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-stone-50 text-stone-900 py-16 sm:py-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          {/* Left Column: Contact info & value */}
          <div className="lg:col-span-5 space-y-8">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-orange-600 bg-orange-100 px-3 py-1 rounded-full">
                Get In Touch
              </span>
              <h1 className="text-3xl sm:text-4xl font-extrabold text-stone-900 mt-4 tracking-tight">
                Request a Live Demo &amp; Pilot Onboarding
              </h1>
              <p className="mt-3 text-xs sm:text-sm text-stone-600 leading-relaxed">
                Connect directly with the VSW Data Solutions product engineering and onboarding team in Bengaluru. We can demonstrate table QR ordering live on your existing devices.
              </p>
            </div>

            <div className="bg-white p-6 rounded-2xl border border-stone-200 shadow-sm space-y-4 text-xs">
              <h3 className="font-bold text-stone-900 uppercase tracking-wider text-[11px]">
                VSW Data Solutions Office
              </h3>
              <div className="flex items-start gap-3 text-stone-600">
                <MapPin className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
                <span>VSW Data Solutions, Bengaluru, Karnataka, 560011, India</span>
              </div>
              <div className="flex items-center gap-3 text-stone-600">
                <Clock className="w-4 h-4 text-orange-600 shrink-0" />
                <span>Mon – Sat: 9:30 AM – 7:00 PM IST</span>
              </div>
              <div className="flex items-center gap-3 text-stone-600">
                <Mail className="w-4 h-4 text-orange-600 shrink-0" />
                <span>contact@vswdatasolutions.in</span>
              </div>
            </div>

            <div className="bg-stone-900 text-stone-200 p-6 rounded-2xl space-y-3 text-xs">
              <div className="font-bold text-white text-sm">
                What happens during the demo?
              </div>
              <p className="text-stone-400 leading-relaxed text-[11px]">
                1. We show how a customer orders from a table QR code in under 30 seconds.
              </p>
              <p className="text-stone-400 leading-relaxed text-[11px]">
                2. You observe how kitchen order tickets appear on your tablet or smartphone in real time.
              </p>
              <p className="text-stone-400 leading-relaxed text-[11px]">
                3. We configure your sample menu and provide printable sample QR standees.
              </p>
            </div>
          </div>

          {/* Right Column: Complete Form */}
          <div className="lg:col-span-7 bg-white p-8 sm:p-10 rounded-3xl border border-stone-200 shadow-sm">
            {submitted ? (
              <div className="py-12 text-center space-y-5">
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-10 h-10" />
                </div>
                <h3 className="text-2xl font-bold text-stone-900">
                  Demo Enquiry Successfully Submitted!
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
                  Thank you, <strong>{contactName}</strong>. Your enquiry for{' '}
                  <strong>{restaurantName}</strong> ({city}) has been recorded in our database. Our team will contact you at <strong>{phone}</strong> during {preferredDemoTime}.
                </p>
                <div className="pt-4">
                  <button
                    onClick={() => {
                      setSubmitted(false);
                      setRestaurantName('');
                      setContactName('');
                      setPhone('');
                      setCity('');
                      setOperationalProblem('');
                      setConsentGiven(false);
                    }}
                    className="bg-stone-900 hover:bg-stone-800 text-white font-semibold text-xs px-6 py-2.5 rounded-xl transition"
                  >
                    Submit Another Enquiry
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <h2 className="text-xl font-bold text-stone-900 mb-1">
                  Tell Us About Your Restaurant
                </h2>
                <p className="text-xs text-stone-500 mb-6">
                  Fill in your details below to schedule an operational demonstration.
                </p>

                {errorMessage && (
                  <div className="mb-5 p-3.5 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-medium text-stone-700 mb-1">
                        Restaurant Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={restaurantName}
                        onChange={(e) => setRestaurantName(e.target.value)}
                        placeholder="e.g. Annapurna Family Restaurant"
                        className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-stone-700 mb-1">
                        Contact Person Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={contactName}
                        onChange={(e) => setContactName(e.target.value)}
                        placeholder="e.g. Ramesh Hegde"
                        className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-medium text-stone-700 mb-1">
                        Business Phone Number <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="10-digit mobile (e.g. 9845012345)"
                        className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-stone-700 mb-1">
                        City / Location <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="e.g. Bengaluru, Hubballi, Belagavi"
                        className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-medium text-stone-700 mb-1">
                        Number of Outlets
                      </label>
                      <select
                        value={outletsCount}
                        onChange={(e) => setOutletsCount(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none bg-white"
                      >
                        <option value="1">1 Single Outlet</option>
                        <option value="2-3">2 - 3 Outlets</option>
                        <option value="4-10">4 - 10 Outlets</option>
                        <option value="10+">10+ Multi-unit Chain</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-medium text-stone-700 mb-1">
                        Current Ordering Method
                      </label>
                      <select
                        value={currentMethod}
                        onChange={(e) => setCurrentMethod(e.target.value)}
                        className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none bg-white"
                      >
                        <option value="Paper KOT / Captain pad">Paper KOT / Captain pad</option>
                        <option value="Verbal orders to counter">Verbal orders to counter</option>
                        <option value="Handheld POS Machine">Handheld POS machines</option>
                        <option value="Legacy Desktop POS">Traditional Desktop POS only</option>
                        <option value="New Restaurant (Opening soon)">New Restaurant (Opening soon)</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-medium text-stone-700 mb-1">
                      Main Operational Problem
                    </label>
                    <textarea
                      rows={3}
                      value={operationalProblem}
                      onChange={(e) => setOperationalProblem(e.target.value)}
                      placeholder="Describe what causes order delays, billing confusion, or waiter shortages during your peak hours..."
                      className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-stone-700 mb-1">
                      Preferred Demo Time
                    </label>
                    <select
                      value={preferredDemoTime}
                      onChange={(e) => setPreferredDemoTime(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-stone-300 rounded-xl focus:ring-2 focus:ring-orange-500 focus:outline-none bg-white"
                    >
                      <option value="Morning (10:30 AM - 12:30 PM)">Morning (10:30 AM - 12:30 PM)</option>
                      <option value="Afternoon (3:00 PM - 5:00 PM)">Afternoon (3:00 PM - 5:00 PM)</option>
                      <option value="Late Evening (5:00 PM - 7:00 PM)">Late Evening (5:00 PM - 7:00 PM)</option>
                    </select>
                  </div>

                  <div className="pt-2">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={consentGiven}
                        onChange={(e) => setConsentGiven(e.target.checked)}
                        className="mt-0.5 rounded border-stone-300 text-orange-600 focus:ring-orange-500"
                      />
                      <span className="text-[11px] text-stone-600 leading-tight">
                        I confirm that I am an authorized representative of this restaurant and agree to be contacted by VSW Data Solutions regarding the VSW QR Restaurant OS pilot demonstration and pricing.
                      </span>
                    </label>
                  </div>

                  <div className="pt-4">
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white font-semibold text-xs py-3.5 rounded-xl transition shadow-sm flex items-center justify-center gap-2"
                    >
                      {loading ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Submitting to Database...</span>
                        </>
                      ) : (
                        <>
                          <span>Submit Demo Request</span>
                          <ArrowRight className="w-4 h-4" />
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
