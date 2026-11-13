/**
 * Suspicious Link rule.
 *
 * Phase 1 is conservative. Only detects simple deterministic indicators:
 *   - obvious IP-address URLs
 *   - suspicious URL structure
 *   - misleading government-like domains
 *   - scheme-name-like domains used for phishing (pm-kisan-*, pmuy-*, etc.)
 */

import type { FraudSignalMatch } from '@/lib/fraud/types';

const SIGNAL = {
  code: 'SUSPICIOUS_LINK',
  name: 'Suspicious link',
  severity: 'medium' as const,
  weight: 20,
  category: 'link' as const,
  description:
    'The message contains a link that matches clearly suspicious characteristics.',
};

// Whitelist for official Indian government domains — these must NEVER be flagged as phishing
const OFFICIAL_GOV_DOMAIN = /(?:^|\.)(?:gov\.in|nic\.in)$/i;

function isOfficialGovDomain(domainOrUrl: string): boolean {
  try {
    const cleanUrl = domainOrUrl.startsWith('http') ? domainOrUrl : `http://${domainOrUrl}`;
    const hostname = new URL(cleanUrl).hostname.toLowerCase();
    return OFFICIAL_GOV_DOMAIN.test(hostname);
  } catch {
    return false;
  }
}

// Match URLs with IP addresses as domains (e.g., http://192.168.1.1/path)
const IP_URL_PATTERN = /https?:\/\/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(?::\d+)?(?:[^\s]*)?/i;

// Match URL shorteners commonly used to conceal phishing destinations
const SHORTENER_PATTERN = /\b(?:bit\.ly|tinyurl\.com|is\.gd|cutt\.ly|t\.co|wa\.me|rb\.gy)\/[^\s]+/i;

// Match URLs that look like they impersonate government or public utilities but are on commercial/unusual TLDs
// e.g., gov-login.com, gov-portal.xyz, aadhaar-verify.net, pmkisan-benefit.xyz
const SUSPICIOUS_DOMAIN_PATTERNS = [
  /\b(gov|aadhaar|pan|upi|bank|rupayer|gov-in)[a-z0-9\-]*\.(com|net|xyz|tk|ml|ga|cf|biz|info|top|site|club|online|work)\b/i,
  /https?:\/\/[a-z0-9\-]*(gov|aadhaar|pan|bank|rupayer)[a-z0-9\-]*\.(com|net|xyz|tk|ml|ga|biz|info|top|site|club|online|work)/i,
  // Scheme names combined with commercial/unusual TLDs
  /(?:pm[-\s]?kisan|pmuy|pm[-\s]?vishwakarma|ganga[-\s]?kalyan|ujjwala|lpg[-\s]?subsidy)[a-z0-9\-]*\.(com|net|xyz|tk|ml|ga|cf|biz|info|top|site|club|online|work|in)\b/i,
];

// Match banking/KYC phishing keywords inside unofficial domains/URLs
const BANKING_PHISHING_PATTERNS = [
  /k[-]?yc[a-z0-9\-]*/i,
  /verif[y]?[a-z0-9\-]*/i,
  /secure[a-z0-9\-]*/i,
  /update[a-z0-9\-]*/i,
  /login[a-z0-9\-]*/i,
  /account[a-z0-9\-]*/i,
  /parcel[a-z0-9\-]*/i,
  /clearance[a-z0-9\-]*/i,
  /customs[a-z0-9\-]*/i,
  /delivery[a-z0-9\-]*/i,
  /payment[a-z0-9\-]*/i,
];

// Match scheme-name-like domains used for phishing
const SCHEME_PHISHING_PATTERNS = [
  /pm[-\s]?kisan[a-z0-9\-]*/i,
  /pm[-\s]?uy[a-z0-9\-]*/i,
  /pm[-\s]?vishwakarma[a-z0-9\-]*/i,
  /ganga[-\s]?kalyan[a-z0-9\-]*/i,
  /aadhaar[a-z0-9\-]*/i,
];

function extractCandidateUrls(text: string): string[] {
  const matches: string[] = [];
  // Standard http/https URLs
  const httpMatches = text.match(/https?:\/\/[^\s<>"',]+/gi);
  if (httpMatches) matches.push(...httpMatches);

  // Bare domains with paths or popular TLDs
  const bareMatches = text.match(/\b[a-zA-Z0-9\-]+(?:\.[a-zA-Z0-9\-]+)*\.(?:com|net|org|xyz|top|tk|ml|ga|cf|biz|info|site|online|club|work)(?:\/[^\s<>"',]*)?/gi);
  if (bareMatches) matches.push(...bareMatches);

  // Shortener matches
  const shortMatches = text.match(/\b(?:bit\.ly|tinyurl\.com|is\.gd|cutt\.ly|t\.co|wa\.me|rb\.gy)\/[^\s<>"',]+/gi);
  if (shortMatches) matches.push(...shortMatches);

  return Array.from(new Set(matches));
}

export function detectSuspiciousLink(normalizedText: string): FraudSignalMatch | null {
  const urls = extractCandidateUrls(normalizedText);

  // First check IP URL pattern
  const ipMatch = normalizedText.match(IP_URL_PATTERN);
  if (ipMatch) {
    return {
      code: SIGNAL.code,
      name: SIGNAL.name,
      severity: SIGNAL.severity,
      weight: SIGNAL.weight,
      explanation: SIGNAL.description,
      matchedText: ipMatch[0].trim(),
    };
  }

  // Filter out any candidate that belongs to an official government domain (.gov.in, .nic.in)
  const nonGovUrls = urls.filter((url) => !isOfficialGovDomain(url));

  // Check URL shorteners
  for (const url of nonGovUrls) {
    if (SHORTENER_PATTERN.test(url)) {
      return {
        code: SIGNAL.code,
        name: SIGNAL.name,
        severity: SIGNAL.severity,
        weight: SIGNAL.weight,
        explanation: SIGNAL.description,
        matchedText: url,
      };
    }
  }

  // Check suspicious domains
  for (const url of nonGovUrls) {
    for (const pattern of SUSPICIOUS_DOMAIN_PATTERNS) {
      if (pattern.test(url)) {
        return {
          code: SIGNAL.code,
          name: SIGNAL.name,
          severity: SIGNAL.severity,
          weight: SIGNAL.weight,
          explanation: SIGNAL.description,
          matchedText: url,
        };
      }
    }
  }

  // Check scheme phishing patterns in unofficial URLs
  for (const url of nonGovUrls) {
    for (const pattern of SCHEME_PHISHING_PATTERNS) {
      if (pattern.test(url)) {
        return {
          code: SIGNAL.code,
          name: SIGNAL.name,
          severity: SIGNAL.severity,
          weight: SIGNAL.weight,
          explanation: SIGNAL.description,
          matchedText: url,
        };
      }
    }
  }

  // Check banking/KYC phishing patterns in unofficial URLs
  for (const url of nonGovUrls) {
    for (const pattern of BANKING_PHISHING_PATTERNS) {
      if (pattern.test(url)) {
        return {
          code: SIGNAL.code,
          name: SIGNAL.name,
          severity: SIGNAL.severity,
          weight: SIGNAL.weight,
          explanation: SIGNAL.description,
          matchedText: url,
        };
      }
    }
  }

  // Check standalone suspicious domain patterns in text that might not look like full URLs
  for (const pattern of SUSPICIOUS_DOMAIN_PATTERNS) {
    const match = normalizedText.match(pattern);
    if (match && !isOfficialGovDomain(match[0])) {
      return {
        code: SIGNAL.code,
        name: SIGNAL.name,
        severity: SIGNAL.severity,
        weight: SIGNAL.weight,
        explanation: SIGNAL.description,
        matchedText: match[0].trim(),
      };
    }
  }

  return null;
}
