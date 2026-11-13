/**
 * Personal UPI rule.
 *
 * Detects explicit UPI/payment identifiers where possible.
 * Does NOT label the entire message fraudulent solely because a UPI ID appears.
 * It is only a risk indicator (signal).
 */

import type { FraudSignalMatch } from '@/lib/fraud/types';

const SIGNAL = {
  code: 'PERSONAL_UPI',
  name: 'Personal UPI payment request',
  severity: 'medium' as const,
  weight: 20,
  category: 'payment' as const,
  description:
    'The message requests payment to a personal UPI identifier in a context where an official government or institutional payment channel would normally be expected.',
};

// Common email domains/TLDs that should NOT be flagged as UPI IDs unless explicitly in a UPI context
const EMAIL_DOMAIN_PATTERN = /@(gmail\.com|yahoo\.com|outlook\.com|hotmail\.com|icloud\.com|proton\.me|pm\.me|[\w.\-]+\.(?:gov\.in|nic\.in|org|edu|ac\.in|mil))$/i;

// Match known Indian UPI VPA handles (e.g., user@okhdfcbank, 9876543210@paytm, user@upi)
const KNOWN_UPI_HANDLES =
  /@(?:okaxis|okhdfcbank|okicici|oksbi|paytm|ybl|axl|ibl|apl|rapl|upi|barodampay|sbi|icici|hdfcbank|cnrb|pnb|allbank|fedpost|airtel|postbank|kotak|indus|federal|idbi|aubank|unionbank|idfcbank|boi)\b/i;

// 10-digit mobile number as UPI ID (e.g., 9876543210@upi, 9876543210@bank)
const MOBILE_UPI_PATTERN = /\b[6-9]\d{9}@[\w.\-]{2,}\b/i;

// Match explicit UPI context with handle: "upi: user@bank", "pay to user@bank"
const EXPLICIT_UPI_HANDLE = /(?:upi\s*[:=\s]+|vpa\s*[:=\s]+)\s*([\w.\-]{2,}@[\w.\-]+)/i;

// Common UPI payment request phrases (English & Kannada)
const UPI_REQUEST_PATTERNS = [
  /pay\s+(?:to\s+this\s+|to\s+my\s+|to\s+the\s+)?upi/i,
  /send\s+(?:money\s+|)\w*\s+(?:via|through|on)\s+upi/i,
  /pay\s+(?:via|through|on)\s+(?:this\s+|my\s+)?upi/i,
  /transfer\s+(?:via|through)\s+upi/i,
  /upi\s+(?:id|number|payment\s+address)/i,
  // Kannada UPI request phrases
  /(?:ಯುಪಿಐ|upi)\s*(?:ಮೂಲಕ|ಗೆ|ಯಲ್ಲಿ)[^.]*?(?:ಪಾವತಿಸಿ|ಹಣ\s*ವರ್ಗಾಯಿಸಿ|ಕಳುಹಿಸಿ|ಹಾಕಿ|ಪಾವತಿ)/i,
  /(?:ಯುಪಿಐ|upi)\s*(?:ಐಡಿ|ಸಂಖ್ಯೆ|ವಿಳಾಸ)/i,
];

function extractUpiIdentifier(text: string): string | null {
  // Check explicit UPI context first
  const explicitMatch = text.match(EXPLICIT_UPI_HANDLE);
  if (explicitMatch) return explicitMatch[0].trim();

  // Check 10-digit mobile UPI
  const mobileMatch = text.match(MOBILE_UPI_PATTERN);
  if (mobileMatch && !EMAIL_DOMAIN_PATTERN.test(mobileMatch[0])) {
    return mobileMatch[0].trim();
  }

  // Check known UPI handles
  const words = text.split(/\s+/);
  for (const word of words) {
    const cleaned = word.replace(/[^a-zA-Z0-9@.\-_]/g, '');
    if (cleaned.includes('@') && KNOWN_UPI_HANDLES.test(cleaned)) {
      if (!EMAIL_DOMAIN_PATTERN.test(cleaned)) {
        return cleaned;
      }
    }
  }

  // Check UPI request phrases
  for (const pattern of UPI_REQUEST_PATTERNS) {
    const match = text.match(pattern);
    if (match) {
      const start = Math.max(0, match.index! - 10);
      const end = Math.min(text.length, match.index! + match[0].length + 10);
      return text.slice(start, end).trim();
    }
  }

  return null;
}

export function detectPersonalUPI(
  normalizedText: string
): FraudSignalMatch | null {
  const matchedPhrase = extractUpiIdentifier(normalizedText);

  if (matchedPhrase) {
    return {
      code: SIGNAL.code,
      name: SIGNAL.name,
      severity: SIGNAL.severity,
      weight: SIGNAL.weight,
      explanation: SIGNAL.description,
      matchedText: matchedPhrase,
    };
  }

  return null;
}
