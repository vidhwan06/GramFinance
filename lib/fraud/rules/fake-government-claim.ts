/**
 * Fake Government Claim rule.
 *
 * Creates the signal in the registry and domain model so that Phase 2
 * can use GramFinance's scheme database for cross-referencing.
 *
 * Phase 1: The rule detects patterns suggesting a government-scheme claim
 * that conflicts with known structured information. Full scheme
 * cross-referencing is deferred to Phase 2.
 */

import type { FraudSignalMatch } from '@/lib/fraud/types';

const SIGNAL = {
  code: 'FAKE_GOVERNMENT_CLAIM',
  name: 'Potentially misleading government claim',
  severity: 'high' as const,
  weight: 35,
  category: 'government_claim' as const,
  description:
    'The message makes a government-scheme claim that conflicts with known structured information.',
};

// Patterns suggesting government-scheme claims that could be misleading
// Phase 1: conservative detection of claim language only
const GOVERNMENT_CLAIM_PATTERNS = [
  /guaranteed\s+(?:approval|sanction|loan|benefit)/i,
  /you\s+have\s+been\s+selected\s+for\s+(?:a\s+)?government\s+scheme/i,
  /you\s+are\s+eligible\s+for\s+(?:a\s+)?government\s+scheme/i,
  /apply\s+now\s+for\s+(?:a\s+)?government\s+scheme/i,
  /exclusive\s+(?:government\s+)?benefit/i,
  /government\s+scheme\s+(?:has\s+been\s+approved\s+for\s+|is\s+available\s+to\s+)you/i,
  /you\s+are\s+pre-qualified\s+for\s+(?:a\s+)?government\s+benefit/i,
  // "government benefit" claim variants - allow optional text between "a" and "government benefit"
  /you\s+have\s+been\s+selected\s+for\s+(?:a\s+[^.]*?)?government\s+benefit/i,
  /you\s+are\s+eligible\s+for\s+(?:a\s+[^.]*?)?government\s+benefit/i,
  /government\s+benefit\s+(?:has\s+been\s+approved\s+for\s+|is\s+available\s+to\s+)you/i,
  // "government assistance" / "government payment" / "financial assistance" claim variants
  // Support both "you have been selected" and "has been selected" / "was selected" patterns
  /(?:you\s+have|has|was)\s+been\s+selected\s+for\s+(?:a\s+[^.]*?)?government\s+assistance/i,
  /(?:you\s+are|is)\s+eligible\s+for\s+(?:a\s+[^.]*?)?government\s+assistance/i,
  /(?:you\s+have|has|was)\s+been\s+selected\s+for\s+(?:a\s+[^.]*?)?government\s+payment/i,
  /(?:you\s+are|is)\s+eligible\s+for\s+(?:a\s+[^.]*?)?government\s+payment/i,
  /(?:you\s+have|has|was)\s+been\s+selected\s+for\s+(?:a\s+[^.]*?)?financial\s+assistance/i,
  /(?:you\s+are|is)\s+eligible\s+for\s+(?:a\s+[^.]*?)?financial\s+assistance/i,
  // "selected for [scheme name] benefit" patterns (e.g., "selected for PM-KISAN benefit")
  /(?:you\s+have|has|was)\s+been\s+selected\s+for\s+(?:a\s+[^.]*?)?(?:pm-?kisan|pmuy|pm-?vishwakarma|ganga-?kalyan|aadhaar|ayushman|jan-?dhan|mudra|standup|startup)\s+benefit/i,
  /you\s+are\s+eligible\s+for\s+(?:a\s+[^.]*?)?(?:pm-?kisan|pmuy|pm-?vishwakarma|ganga-?kalyan|aadhaar|ayushman|jan-?dhan|mudra|standup|startup)\s+benefit/i,
  // "congratulations" + government/scheme benefit claim
  /congratulations[^.]*?(?:government|scheme|benefit|pm-?kisan|pmuy|pm-?vishwakarma|ganga-?kalyan|aadhaar|ayushman|jan-?dhan|mudra)/i,
  // Fraudulent pre-approved loan offers
  /(?:pre-?approved|instant|guaranteed)\s+loan\s+[^.]*?(?:without\s+documents|no\s+cibil|instant\s+disbursal|0%\s+interest)/i,
  /loan\s+(?:has\s+been\s+)?approved\s+without\s+(?:any\s+)?documents/i,
  // Fake LPG / Gas cylinder / Ujjwala subsidy claims
  /(?:lpg|gas|cylinder|ujjwala|pmuy)\s+subsidy\s+[^.]*?(?:approved|credited|released|on\s+hold|pending|free)/i,
  /free\s+(?:gas\s+cylinder|lpg\s+cylinder|ujjwala\s+connection)/i,
  // Scheme installment credited / released / on hold
  /(?:pm-?kisan|pmuy|subsidy|benefit|installment|kist)\s+[^.]*?(?:has\s+been|is)\s+(?:credited|sanctioned|released|approved|on\s+hold)/i,
  // Kannada fake government claim patterns
  /ಅಭಿನಂದನೆಗಳು[^.]*?(?:ಬಹುಮಾನ|ಯೋಜನೆ|ಸಾಲ|ಸಬ್ಸಿಡಿ|ಆಯ್ಕೆ|ಗೆದ್ದಿದ್ದೀರಿ)/i,
  /(?:ಸರ್ಕಾರಿ\s*ಯೋಜನೆ|ಪಿಎಂ\s*ಕಿಸಾನ್|ಉಜ್ವಲ|ಸಬ್ಸಿಡಿ|ಕಂತು)[^.]*?(?:ಆಯ್ಕೆಯಾಗಿದ್ದೀರಿ|ಮಂಜೂರಾಗಿದೆ|ಬಿಡುಗಡೆಯಾಗಿದೆ|ಅರ್ಹರಾಗಿದ್ದೀರಿ|ತಡೆಹಿಡಿಯಲಾಗಿದೆ)/i,
  /ದಾಖಲೆಗಳಿಲ್ಲದೆ\s*(?:ತ್ವರಿತ\s*)?ಸಾಲ/i,
  /ಖಾತರಿಗೆ\s*(?:ಸಾಲ|ಅನುಮೋದನೆ|ಲಾಭ)/i,
  /(?:ಉಚಿತ\s*ಗ್ಯಾಸ್\s*ಸಿಲಿಂಡರ್|ಉಜ್ವಲ\s*ಯೋಜನೆ\s*ಸಬ್ಸಿಡಿ)/i,
];

// Negative indicators - legitimate communications that should NOT be flagged
// as fake government claims. Mirrors the guard pattern used by OTP_REQUEST
// and ACCOUNT_ACCESS_REQUEST.
const NEGATIVE_PATTERNS = [
  // Legitimate bank / scheme notifications (credit, not a demand).
  // Scoped to common bank-notification phrasing so a bare "credited"
  // in a suspicious message (e.g. "...credited, click to claim") is not suppressed.
  /\byour\s+account\s+ending\s+\d+\s+has\s+been\s+credited\b/i,
  /\bhas\s+been\s+credited\s+to\s+your\s+account\b/i,
  /\bhas\s+been\s+debited\b/i,
  /\bcheck\s+your\s+balance\b/i,
  /\bupdated\s+balance\b/i,
  // Official references - pointing to a real government source is not a fake claim
  /\bofficial\s+government\s+portal/i,
  /\bogovernment\s+website/i,
  /\bofficial\s+website\b/i,
  /\bverify\s+at\s+https?:\/\/[^\s]*(?:gov\.in|nic\.in)/i,
  // Purely informational eligibility statements (no payment demand, no urgency)
  /\bunder\s+(?:the\s+)?government\s+scheme/i,
  /\bunder\s+(?:the\s+)?scheme/i,
  /\bcheck\s+your\s+eligibility\b/i,
  /\bknow\s+your\s+eligibility\b/i,
  // Kannada legitimate notifications
  /\bಜಮೆಯಾಗಿದೆ/i, // has been credited
  /\bಖಾತೆಯ\/ಕೊನೆಯ\s*4\s*ಅಂಕಿ/i,
];

/**
 * Extract the specific matched phrase for a signal.
 * Returns the shortest matching substring that triggered the detection.
 */
function extractMatchedPhrase(text: string, patterns: RegExp[]): string {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      const start = Math.max(0, match.index! - 20);
      const end = Math.min(text.length, match.index! + match[0].length + 20);
      return text.slice(start, end).trim();
    }
  }
  return text;
}

export function detectFakeGovernmentClaim(
  normalizedText: string
): FraudSignalMatch | null {
  // Check for negative/warning context first - legitimate notifications
  // and educational messages must not be flagged as fake claims.
  const hasNegativeContext = NEGATIVE_PATTERNS.some((pattern) =>
    pattern.test(normalizedText)
  );
  if (hasNegativeContext) return null;

  for (const pattern of GOVERNMENT_CLAIM_PATTERNS) {
    if (pattern.test(normalizedText)) {
      return {
        code: SIGNAL.code,
        name: SIGNAL.name,
        severity: SIGNAL.severity,
        weight: SIGNAL.weight,
        explanation: SIGNAL.description,
        matchedText: extractMatchedPhrase(normalizedText, GOVERNMENT_CLAIM_PATTERNS),
      };
    }
  }

  return null;
}
