import React, { useState } from 'react';
import { collection, addDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../firebase';
import { isValidIndianPhone } from '../../lib/currency';
import { X, CheckCircle, AlertCircle, Loader2 } from 'lucide-react';

interface DemoEnquiryModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedPlan?: string;
}

export const DemoEnquiryModal: React.FC<DemoEnquiryModalProps> = ({
  isOpen,
  onClose,
  preselectedPlan,
}) => {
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

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!restaurantName.trim()) {
      setErrorMessage('Please enter your restaurant name.');
      return;
    }
    if (!contactName.trim()) {
      setErrorMessage("Please enter the contact person's name.");
      return;
    }
    if (!isValidIndianPhone(phone)) {
      setErrorMessage('Please enter a valid 10-digit Indian phone number.');
      return;
    }
    if (!city.trim()) {
      setErrorMessage('Please enter your city.');
      return;
    }
    if (!consentGiven) {
      setErrorMessage('Please confirm your consent to be contacted for the demo.');
      return;
    }

    setLoading(true);

    try {
      const enquiryPayload = {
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
        planInterest: preselectedPlan || 'General Enquiry',
        createdAt: new Date().toISOString(),
      };

      await addDoc(collection(db, 'demoEnquiries'), enquiryPayload);
      setSubmitted(true);
    } catch (err) {
      console.error('Error submitting demo enquiry:', err);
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-xl w-full p-6 sm:p-8 shadow-2xl relative my-8 border border-stone-100">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 text-stone-400 hover:text-stone-700 p-1 rounded-lg"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {submitted ? (
          <div className="text-center py-8 space-y-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
              <CheckCircle className="w-8 h-8" />
            </div>
            <h3 className="text-xl font-bold text-stone-900">
              Demo Enquiry Received!
            </h3>
            <p className="text-sm text-stone-600 max-w-md mx-auto leading-relaxed">
              Thank you, <strong>{contactName}</strong>. Your enquiry for{' '}
              <strong>{restaurantName}</strong> ({city}) has been recorded. A VSW Data Solutions specialist will connect with you via phone ({phone}) during your preferred window ({preferredDemoTime}).
            </p>
            <div className="pt-4">
              <button
                onClick={onClose}
                className="bg-stone-900 text-white text-xs font-semibold px-6 py-2.5 rounded-xl hover:bg-stone-800 transition"
              >
                Close Window
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="mb-6">
              <div className="inline-block text-[11px] font-bold text-orange-700 bg-orange-100 px-2.5 py-0.5 rounded-full mb-2">
                {preselectedPlan ? `Plan: ${preselectedPlan.toUpperCase()}` : 'Book a Live Pilot Demo'}
              </div>
              <h2 className="text-xl font-bold text-stone-900">
                Experience VSW QR Restaurant OS
              </h2>
              <p className="text-xs text-stone-600 mt-1">
                Tell us about your restaurant setup. Our team will schedule an interactive demonstration tailored for Indian dining workflow.
              </p>
            </div>

            {errorMessage && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none"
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
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-stone-700 mb-1">
                    Business Phone <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit mobile (e.g. 9845012345)"
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none"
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
                    placeholder="e.g. Bengaluru, Mysuru, Hubballi"
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-stone-700 mb-1">
                    Number of Outlets
                  </label>
                  <select
                    value={outletsCount}
                    onChange={(e) => setOutletsCount(e.target.value)}
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none bg-white"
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
                    className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none bg-white"
                  >
                    <option value="Paper KOT / Captain pad">Paper KOT / Captain pad</option>
                    <option value="Verbal Captain Orders">Verbal orders to counter</option>
                    <option value="Handheld POS Machine">Handheld POS machines</option>
                    <option value="Legacy Desktop POS">Traditional Desktop POS only</option>
                    <option value="New Restaurant (Opening soon)">New Restaurant (Opening soon)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-stone-700 mb-1">
                  Main Operational Challenge
                </label>
                <textarea
                  rows={2}
                  value={operationalProblem}
                  onChange={(e) => setOperationalProblem(e.target.value)}
                  placeholder="e.g. Waiters get busy during lunch rush; orders get delayed or punched wrong in kitchen; want customers to order directly from table QR."
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-medium text-stone-700 mb-1">
                  Preferred Demo Window
                </label>
                <select
                  value={preferredDemoTime}
                  onChange={(e) => setPreferredDemoTime(e.target.value)}
                  className="w-full px-3 py-2 border border-stone-300 rounded-lg focus:ring-2 focus:ring-orange-500 focus:outline-none bg-white"
                >
                  <option value="Morning (10:30 AM - 12:30 PM)">Morning (10:30 AM - 12:30 PM)</option>
                  <option value="Afternoon (3 PM - 5 PM)">Afternoon (3 PM - 5 PM - Between lunch &amp; dinner)</option>
                  <option value="Late Evening (5 PM - 7 PM)">Late Evening (5 PM - 7 PM)</option>
                </select>
              </div>

              <div className="pt-1">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={consentGiven}
                    onChange={(e) => setConsentGiven(e.target.checked)}
                    className="mt-0.5 rounded border-stone-300 text-orange-600 focus:ring-orange-500"
                  />
                  <span className="text-[11px] text-stone-600 leading-tight">
                    I agree to be contacted by VSW Data Solutions regarding the VSW QR Restaurant OS pilot demonstration and introductory pricing.
                  </span>
                </label>
              </div>

              <div className="pt-3 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-stone-600 hover:text-stone-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white font-semibold px-5 py-2.5 rounded-xl shadow-sm flex items-center gap-2 transition"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>Submit Demo Request</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
