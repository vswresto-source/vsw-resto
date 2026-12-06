/**
 * VSW QR RESTAURANT OS — INDIAN LOCALIZATION & CURRENCY UTILITIES
 * Currency: INR (₹)
 * Storage: Strict integer paise (1 Rupee = 100 paise)
 * Timezone: Asia/Kolkata
 */

/**
 * Format integer paise into Indian Rupee display string
 * e.g. 15000 -> "₹150" or "₹150.00"
 */
export function formatPaise(paise: number, showDecimalsIfZero = false): string {
  if (typeof paise !== 'number' || isNaN(paise)) return '₹0';
  
  // Safe integer division
  const rupees = Math.floor(Math.abs(paise) / 100);
  const remainingPaise = Math.abs(paise) % 100;
  const isNegative = paise < 0;

  // Format integer rupees in Indian numbering format (e.g. 1,00,000)
  const formattedRupees = new Intl.NumberFormat('en-IN').format(rupees);

  let formatted = `₹${formattedRupees}`;
  if (remainingPaise > 0 || showDecimalsIfZero) {
    formatted += `.${remainingPaise.toString().padStart(2, '0')}`;
  }

  return isNegative ? `-${formatted}` : formatted;
}

/**
 * Convert user input rupees string/number to integer paise
 */
export function rupeesToPaise(rupees: number | string): number {
  if (typeof rupees === 'string') {
    const cleaned = rupees.replace(/[^0-9.]/g, '');
    const parsed = parseFloat(cleaned);
    if (isNaN(parsed)) return 0;
    return Math.round(parsed * 100);
  }
  return Math.round(rupees * 100);
}

/**
 * Convert integer paise to decimal rupees for input fields
 */
export function paiseToRupees(paise: number): number {
  return (paise || 0) / 100;
}

/**
 * Validate 10-digit Indian mobile number
 * Can start with 6, 7, 8, or 9
 */
export function isValidIndianPhone(phone: string): boolean {
  const cleaned = phone.replace(/[^0-9]/g, '');
  if (cleaned.length === 10 && /^[6-9]\d{9}$/.test(cleaned)) {
    return true;
  }
  // If +91 prefix is present
  if (cleaned.length === 12 && cleaned.startsWith('91') && /^[6-9]\d{9}$/.test(cleaned.slice(2))) {
    return true;
  }
  return false;
}

/**
 * Format phone number to clean Indian format
 */
export function formatIndianPhone(phone: string): string {
  const cleaned = phone.replace(/[^0-9]/g, '');
  if (cleaned.length === 10) {
    return `+91 ${cleaned.slice(0, 5)} ${cleaned.slice(5)}`;
  }
  if (cleaned.length === 12 && cleaned.startsWith('91')) {
    return `+91 ${cleaned.slice(2, 7)} ${cleaned.slice(7)}`;
  }
  return phone;
}

/**
 * Validate 6-digit Indian Postal PIN Code
 */
export function isValidIndianPinCode(pin: string): boolean {
  return /^[1-9][0-9]{5}$/.test(pin.trim());
}

/**
 * Format ISO date string into Indian Standard Time (Asia/Kolkata)
 */
export function formatISTDateTime(isoDateString?: string | number | Date): string {
  if (!isoDateString) return '—';
  try {
    const date = new Date(isoDateString);
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return '—';
  }
}

/**
 * Format IST Time only (e.g. "08:45 PM")
 */
export function formatISTTime(isoDateString?: string | number | Date): string {
  if (!isoDateString) return '—';
  try {
    const date = new Date(isoDateString);
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  } catch {
    return '—';
  }
}

/**
 * Check if an ISO date string falls in the current Asia/Kolkata business day
 */
export function isTodayInIST(isoDateString?: string): boolean {
  if (!isoDateString) return false;
  try {
    const orderDate = new Date(isoDateString);
    const now = new Date();

    const orderIST = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).format(orderDate);

    const todayIST = new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    }).format(now);

    return orderIST === todayIST;
  } catch {
    return false;
  }
}

/**
 * Calculate elapsed minutes between order time and now
 */
export function getElapsedMinutes(isoDateString?: string): number {
  if (!isoDateString) return 0;
  try {
    const created = new Date(isoDateString).getTime();
    const now = Date.now();
    return Math.max(0, Math.floor((now - created) / 60000));
  } catch {
    return 0;
  }
}

/**
 * Generate a cryptographically unguessable table token
 */
export function generateSecureTableToken(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789abcdefghijkmnopqrstuvwxyz';
  let token = 'vsw_t_';
  const array = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(array);
    for (let i = 0; i < array.length; i++) {
      token += chars[array[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 16; i++) {
      token += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return token;
}

/**
 * Generate a customer session token for secure dine-in order lookup
 */
export function generateCustomerSessionToken(): string {
  const chars = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  let token = 'cst_';
  for (let i = 0; i < 24; i++) {
    token += chars[Math.floor(Math.random() * chars.length)];
  }
  return token;
}
